#!/usr/bin/env python3
"""Traduz só os nomes do bestiário, monstro por monstro, pelo próprio servidor.

Os stat blocks foram traduzidos primeiro; os nomes ficaram em inglês. Reenviar
a ficha inteira para corrigir uma palavra custaria o texto todo outra vez, então
cada monstro passa por `POST /api/v1/monsters/{id}/translate-name` — a rota tem
prompt próprio de nome e já grava a resposta dentro da tradução (o `PATCH` não é
usado porque ele substitui o `jsonb` inteiro).

Retomar é seguro: quem já tem `translated_name` não é pedido de novo.

Uso:

    scripts/translate-monster-names.py                # traduz o que falta
    scripts/translate-monster-names.py --limit 20     # só 20 monstros
    scripts/translate-monster-names.py --only "Giant Octopus" "Ghoul"
    scripts/translate-monster-names.py --dry-run      # lista o que faria
    scripts/translate-monster-names.py --all          # inclui o homebrew das campanhas

Deixando rodando com log:

    nohup scripts/translate-monster-names.py > /tmp/traducao-nomes.log 2>&1 &
    tail -f /tmp/traducao-nomes.log
"""

from __future__ import annotations

import argparse
import json
import sys
import threading
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed

# Onde está o servidor. Mude com `--base` se o serviço estiver em outra porta.
BASE = "http://127.0.0.1:8787/api/v1"
# Um nome é uma resposta curta; 120 s cobre o pior caso com folga.
TIMEOUT_TRANSLATE = 120
TIMEOUT_DEFAULT = 30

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


def pending(limit: int | None, only: list[str], include_all: bool, force: bool) -> list[dict]:
    """Monstros sem nome em português (o filtro é local: a lista é compacta)."""
    monsters = request("GET", "/monsters?all=1" if include_all else "/monsters")
    if not force:
        monsters = [m for m in monsters if not (m.get("translated_name") or "").strip()]
    if only:
        wanted = {name.lower() for name in only}
        monsters = [m for m in monsters if m["name"].lower() in wanted]
    if limit is not None:
        monsters = monsters[:limit]
    return monsters


def translate_one(monster: dict) -> tuple[str, bool, str]:
    """Traduz e grava o nome de um monstro. Devolve (nome, ok, detalhe)."""
    name = monster["name"]
    for attempt in range(1, 4):
        try:
            result = request(
                "POST",
                f"/monsters/{monster['id']}/translate-name",
                timeout=TIMEOUT_TRANSLATE,
            )
            if not result or not isinstance(result, dict):
                raise RuntimeError("tradução vazia")
            if "error" in result:
                raise RuntimeError(str(result["error"])[:200])
            return name, True, str(result.get("name", ""))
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
            # Rate limit do provedor: esperar mais que o resto, senão o lote
            # inteiro falha em rajada.
            time.sleep(15 * attempt if err.code == 429 else 2 * attempt)
        except Exception as err:  # noqa: BLE001 — uma falha não pode parar o lote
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
    parser.add_argument("--all", action="store_true", help="inclui o homebrew das campanhas")
    parser.add_argument(
        "--force",
        action="store_true",
        help="refaz o nome de quem já tem tradução (útil depois de mexer no prompt)",
    )
    parser.add_argument("--dry-run", action="store_true", help="só lista o que faria")
    parser.add_argument("--base", default=BASE, help="URL da API (padrão %(default)s)")
    args = parser.parse_args()

    BASE = args.base.rstrip("/")

    monsters = pending(args.limit, args.only, args.all, args.force)
    total = len(monsters)
    if total == 0:
        log("nada a traduzir: todos os monstros já têm nome em português")
        return 0

    log(f"{total} nomes para traduzir, {args.workers} em paralelo")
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
            original, ok, detail = future.result()
            global not_found_streak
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
                log(f"[{done}/{total}] FALHOU {original}: {detail}")
            else:
                log(f"[{done}/{total}] {original} -> {detail}")

    minutes = (time.time() - started) / 60
    log(f"fim: {done - failed} traduzidos, {failed} falharam, {minutes:.0f} min")
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
