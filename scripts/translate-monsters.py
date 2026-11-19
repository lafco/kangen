#!/usr/bin/env python3
"""Traduz o bestiário em lote, monstro por monstro, pelo próprio servidor.

O trabalho de tradução não é duplicado aqui: o script só orquestra. Cada
monstro passa por `POST /api/v1/monsters/{id}/translate` (que monta o prompt,
converte pés em metros e confere o alinhamento dos blocos) e o resultado é
gravado com `PATCH /api/v1/monsters/{id}`. Retomar é seguro: quem já tem
`translated_at` não é pedido de novo.

Uso:

    scripts/translate-monsters.py                  # traduz o que falta
    scripts/translate-monsters.py --limit 20       # só 20 monstros
    scripts/translate-monsters.py --only "Goblin Warrior" "Lich"
    scripts/translate-monsters.py --dry-run        # lista o que faria

Deixando rodando com log:

    nohup scripts/translate-monsters.py > /tmp/traducao.log 2>&1 &
    tail -f /tmp/traducao.log
"""

from __future__ import annotations

import argparse
import json
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
 
# Onde está o servidor. Mude com `--base` se o serviço estiver em outra porta.
BASE = "http://127.0.0.1:8787/api/v1"
TIMEOUT_TRANSLATE = 300
TIMEOUT_DEFAULT = 30

# Uma linha por tradução, sem barulho: o log serve para ver o progresso.
print_lock = threading.Lock()
# 404 em série significa que a API está servindo outro banco (ou outra porta):
# melhor parar do que gastar a lista inteira em erro.
not_found_streak = 0
not_found_limit = 12


def log(message: str) -> None:
    with print_lock:
        print(message, flush=True)


def request(method: str, path: str, body: dict | None = None, timeout: int = TIMEOUT_DEFAULT) -> dict:
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(
        f"{BASE}{path}",
        data=data,
        method=method,
        headers={"content-type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as response:
        raw = response.read()
    return json.loads(raw) if raw else {}


def pending(limit: int | None, only: list[str]) -> list[dict]:
    """Monstros ainda em inglês (o filtro é do servidor)."""
    monsters = request("GET", "/monsters?untranslated=1")
    if only:
        wanted = {name.lower() for name in only}
        monsters = [m for m in monsters if m["name"].lower() in wanted]
    if limit is not None:
        monsters = monsters[:limit]
    return monsters


def translate_one(monster: dict) -> tuple[str, bool, str]:
    """Traduz e grava um monstro. Devolve (nome, ok, detalhe)."""
    name = monster["name"]
    for attempt in range(1, 4):
        try:
            translation = request(
                "POST", f"/monsters/{monster['id']}/translate", timeout=TIMEOUT_TRANSLATE
            )
            if not translation or not isinstance(translation, dict):
                raise RuntimeError("tradução vazia")
            if "error" in translation:
                raise RuntimeError(str(translation["error"])[:200])
            request(
                "PATCH",
                f"/monsters/{monster['id']}",
                {"translation": translation},
                timeout=TIMEOUT_DEFAULT,
            )
            return name, True, ""
        except urllib.error.HTTPError as err:
            detail = err.read().decode(errors="replace")
            try:
                detail = json.loads(detail).get("error", detail)
            except json.JSONDecodeError:
                pass
            # 429 e 5xx são passageiros; 400 (JSON torto, modelo confuso) também
            # costuma passar na segunda tentativa.
            if err.code == 404:
                global not_found_streak
                not_found_streak += 1
            if attempt == 3:
                return name, False, f"{err.code}: {detail[:160]}"
            time.sleep(2 * attempt)
        except Exception as err:  # noqa: BLE001 — uma falha não pode parar o lote
            # Servidor reiniciando (deploy, outro processo na porta): espera
            # mais, porque a queda costuma durar poucos segundos.
            transient = "Connection refused" in str(err) or "timed out" in str(err)
            if attempt == 3:
                return name, False, str(err)[:160]
            time.sleep(10 * attempt if transient else 2 * attempt)
    return name, False, "sem tentativas"


def main() -> int:
    global BASE

    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--limit", type=int, default=None, help="máximo de monstros")
    parser.add_argument("--only", nargs="*", default=[], help="nomes específicos")
    parser.add_argument("--workers", type=int, default=3, help="traduções em paralelo (padrão 3)")
    parser.add_argument("--dry-run", action="store_true", help="só lista o que faria")
    parser.add_argument(
        "--base",
        default=BASE,
        help="URL da API (padrão %(default)s)",
    )
    args = parser.parse_args()

    BASE = args.base.rstrip("/")

    monsters = pending(args.limit, args.only)
    total = len(monsters)
    if total == 0:
        log("nada a traduzir: todos os monstros já estão em português")
        return 0

    log(f"{total} monstros para traduzir, {args.workers} em paralelo")
    if args.dry_run:
        for monster in monsters:
            log(f"  {monster['name']} (ND {monster['cr'] or '—'})")
        return 0

    started = time.time()
    done = 0
    failed = 0
    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        futures = {pool.submit(translate_one, monster): monster for monster in monsters}
        for future in as_completed(futures):
            name, ok, detail = future.result()
            if ok:
                not_found_streak = 0
            elif detail.startswith("404") and not_found_streak >= not_found_limit:
                log(
                    f"parando: {not_found_streak} monstros seguidos não existem na API. "
                    "O servidor provavelmente está com outro banco ou outra porta."
                )
                pool.shutdown(wait=False, cancel_futures=True)
                return 1
            done += 1
            if not ok:
                failed += 1
                log(f"[{done}/{total}] FALHOU {name}: {detail}")
            else:
                elapsed = time.time() - started
                rate = done / elapsed if elapsed > 0 else 0
                left = (total - done) / rate if rate > 0 else 0
                log(f"[{done}/{total}] {name} · faltam ~{left / 60:.0f} min")

    minutes = (time.time() - started) / 60
    log(f"fim: {done - failed} traduzidos, {failed} falharam, {minutes:.0f} min")
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
