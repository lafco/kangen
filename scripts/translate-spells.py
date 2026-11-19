#!/usr/bin/env python3
"""Traduz o catálogo de magias em lote, magia por magia, pelo próprio servidor.

O trabalho de tradução não é duplicado aqui: o script só orquestra. Cada magia
passa por `POST /api/v1/spells/{id}/translate` (que monta o prompt, converte
pés em metros e confere o que voltou) e o resultado é gravado com
`PATCH /api/v1/spells/{id}`. Retomar é seguro: quem já tem `translated_at` não
é pedido de novo.

Uso:

    scripts/translate-spells.py                  # traduz o que falta
    scripts/translate-spells.py --limit 20       # só 20 magias
    scripts/translate-spells.py --only "Fireball" "Shield" --force
    scripts/translate-spells.py --dry-run        # lista o que faria

O `--force` refaz a tradução de quem já foi traduzido (útil depois de mexer no
glossário do prompt). Deixando rodando com log:

    nohup scripts/translate-spells.py > /tmp/traducao-magias.log 2>&1 &
    tail -f /tmp/traducao-magias.log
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
# A resposta do modelo para uma magia é curta; 300 s cobre o pior caso.
TIMEOUT_TRANSLATE = 180
TIMEOUT_DEFAULT = 30

# Uma linha por tradução, sem barulho: o log serve para ver o progresso.
print_lock = threading.Lock()
# 404 em série significa que a API está servindo outro banco (ou outra porta).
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


def pending(limit: int | None, only: list[str], force: bool) -> list[dict]:
    """Magias a traduzir (o filtro de "ainda em inglês" é do servidor)."""
    query = "/spells" if force else "/spells?untranslated=1"
    spells = request("GET", query)
    if only:
        wanted = {name.lower() for name in only}
        spells = [s for s in spells if s["name"].lower() in wanted]
    if limit is not None:
        spells = spells[:limit]
    return spells


def translate_one(spell: dict) -> tuple[str, bool, str]:
    """Traduz e grava uma magia. Devolve (nome, ok, detalhe)."""
    name = spell["name"]
    for attempt in range(1, 4):
        try:
            translation = request(
                "POST", f"/spells/{spell['id']}/translate", timeout=TIMEOUT_TRANSLATE
            )
            if not translation or not isinstance(translation, dict):
                raise RuntimeError("tradução vazia")
            if "error" in translation:
                raise RuntimeError(str(translation["error"])[:200])
            request(
                "PATCH",
                f"/spells/{spell['id']}",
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
    parser.add_argument("--limit", type=int, default=None, help="máximo de magias")
    parser.add_argument("--only", nargs="*", default=[], help="nomes específicos (em inglês)")
    parser.add_argument("--workers", type=int, default=3, help="traduções em paralelo (padrão 3)")
    parser.add_argument("--dry-run", action="store_true", help="só lista o que faria")
    parser.add_argument("--force", action="store_true", help="refaz quem já está traduzido")
    parser.add_argument("--base", default=BASE, help="URL da API (padrão %(default)s)")
    args = parser.parse_args()

    BASE = args.base.rstrip("/")

    spells = pending(args.limit, args.only, args.force)
    total = len(spells)
    if total == 0:
        log("nada a traduzir: todas as magias já estão em português")
        return 0

    log(f"{total} magias para traduzir, {args.workers} em paralelo")
    if args.dry_run:
        for spell in spells:
            level = "truque" if spell["level"] == 0 else f"{spell['level']}º nível"
            log(f"  {spell['name']} ({level})")
        return 0

    started = time.time()
    done = 0
    failed = 0
    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        futures = {pool.submit(translate_one, spell): spell for spell in spells}
        for future in as_completed(futures):
            name, ok, detail = future.result()
            if ok:
                not_found_streak = 0
            elif detail.startswith("404") and not_found_streak >= not_found_limit:
                log(
                    f"parando: {not_found_streak} magias seguidas não existem na API. "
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
    log(f"fim: {done - failed} traduzidas, {failed} falharam, {minutes:.0f} min")
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    sys.exit(main())

