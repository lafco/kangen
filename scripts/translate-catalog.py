#!/usr/bin/env python3
"""Traduz os catálogos do livro (itens, talentos, classes, espécies e
antecedentes) em lote, ficha por ficha, pelo próprio servidor.

O trabalho de tradução não é duplicado aqui: o script só orquestra. Cada ficha
passa por `POST /api/v1/{recurso}/{id}/translate` (que monta o prompt, converte
pés em metros e libras em quilos, e confere se a resposta tem a mesma forma do
original) e o resultado é gravado com `PATCH /api/v1/{recurso}/{id}`.

Retomar é seguro: quem já tem `translated_at` não é pedido de novo.

Uso:

    scripts/translate-catalog.py                     # os cinco catálogos
    scripts/translate-catalog.py items               # só os itens (682)
    scripts/translate-catalog.py feats species       # dois catálogos
    scripts/translate-catalog.py classes --limit 1   # uma classe (é lenta)
    scripts/translate-catalog.py items --dry-run     # lista o que faria

Deixando rodando com log:

    nohup scripts/translate-catalog.py items > /tmp/traducao-itens.log 2>&1 &
    tail -f /tmp/traducao-itens.log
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
# Uma ficha de item é curta; uma classe inteira são cinco chamadas ao modelo.
TIMEOUT_TRANSLATE = {"items": 300, "feats": 300, "species": 300, "backgrounds": 300, "classes": 900}
TIMEOUT_DEFAULT = 30

# Catálogos, na ordem em que vale traduzir: o volume e o uso na mesa primeiro.
RESOURCES = [
    ("items", "itens"),
    ("feats", "talentos"),
    ("species", "espécies"),
    ("backgrounds", "antecedentes"),
    ("classes", "classes"),
]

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


def pending(resource: str, limit: int | None, only: list[str], force: bool) -> list[dict]:
    """Fichas ainda em inglês (o filtro é local: a lista já vem inteira)."""
    rows = request("GET", f"/{resource}")
    if not force:
        rows = [row for row in rows if not row.get("translated_at")]
    if only:
        wanted = {name.lower() for name in only}
        rows = [row for row in rows if row["name"].lower() in wanted]
    if limit is not None:
        rows = rows[:limit]
    return rows


def translate_one(resource: str, row: dict) -> tuple[str, bool, str]:
    """Traduz e grava uma ficha. Devolve (nome, ok, detalhe)."""
    name = row["name"]
    for attempt in range(1, 4):
        try:
            translation = request(
                "POST",
                f"/{resource}/{row['id']}/translate",
                timeout=TIMEOUT_TRANSLATE[resource],
            )
            if not translation or not isinstance(translation, dict):
                raise RuntimeError("tradução vazia")
            if "error" in translation:
                raise RuntimeError(str(translation["error"])[:200])
            request(
                "PATCH",
                f"/{resource}/{row['id']}",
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
            if err.code == 404:
                global not_found_streak
                not_found_streak += 1
            if attempt == 3:
                return name, False, f"{err.code}: {detail[:160]}"
            # 429 é rate limit do provedor: esperar mais que o resto, senão o
            # lote inteiro falha em rajada.
            time.sleep(15 * attempt if err.code == 429 else 2 * attempt)
        except Exception as err:  # noqa: BLE001 — uma falha não pode parar o lote
            transient = "Connection refused" in str(err) or "timed out" in str(err)
            if attempt == 3:
                return name, False, str(err)[:160]
            time.sleep(10 * attempt if transient else 2 * attempt)
    return name, False, "sem tentativas"


def run(resource: str, label: str, args) -> tuple[int, int]:
    global not_found_streak

    rows = pending(resource, args.limit, args.only, args.force)
    total = len(rows)
    if total == 0:
        log(f"{label}: nada a traduzir, tudo já está em português")
        return 0, 0

    log(f"{label}: {total} fichas, {args.workers} em paralelo")
    if args.dry_run:
        for row in rows:
            log(f"  {row['name']}")
        return 0, 0

    started = time.time()
    done = 0
    failed = 0
    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        futures = {pool.submit(translate_one, resource, row): row for row in rows}
        for future in as_completed(futures):
            name, ok, detail = future.result()
            if ok:
                not_found_streak = 0
            elif detail.startswith("404") and not_found_streak >= not_found_limit:
                log(
                    f"parando: {not_found_streak} fichas seguidas não existem na API. "
                    "O servidor provavelmente está com outro banco ou outra porta."
                )
                pool.shutdown(wait=False, cancel_futures=True)
                return done - failed, failed
            done += 1
            if not ok:
                failed += 1
                log(f"[{label} {done}/{total}] FALHOU {name}: {detail}")
            else:
                elapsed = time.time() - started
                rate = done / elapsed if elapsed > 0 else 0
                left = (total - done) / rate if rate > 0 else 0
                log(f"[{label} {done}/{total}] {name} · faltam ~{left / 60:.0f} min")

    minutes = (time.time() - started) / 60
    log(f"{label}: fim em {minutes:.0f} min — {done - failed} traduzidas, {failed} falharam")
    return done - failed, failed


def main() -> int:
    global BASE

    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument(
        "resources",
        nargs="*",
        default=[],
        help=f"catálogos (padrão: todos) — {', '.join(name for name, _ in RESOURCES)}",
    )
    parser.add_argument("--limit", type=int, default=None, help="máximo por catálogo")
    parser.add_argument("--only", nargs="*", default=[], help="nomes específicos")
    parser.add_argument("--workers", type=int, default=3, help="fichas em paralelo (padrão 3)")
    parser.add_argument(
        "--force",
        action="store_true",
        help="refaz quem já tem tradução (útil depois de mexer no glossário)",
    )
    parser.add_argument("--dry-run", action="store_true", help="só lista o que faria")
    parser.add_argument("--base", default=BASE, help="URL da API (padrão %(default)s)")
    args = parser.parse_args()

    BASE = args.base.rstrip("/")

    known = dict(RESOURCES)
    chosen = args.resources or [name for name, _ in RESOURCES]
    unknown = [name for name in chosen if name not in known]
    if unknown:
        parser.error(f"catálogo desconhecido: {', '.join(unknown)}")

    # Classe é cinco chamadas ao modelo: em paralelo com o resto ela só gera
    # 429, então roda por último e com menos trabalhadores.
    ok_total = 0
    failed_total = 0
    for name in chosen:
        workers = args.workers
        if name == "classes":
            args.workers = min(workers, 2)
        ok, failed = run(name, known[name], args)
        args.workers = workers
        ok_total += ok
        failed_total += failed

    log(f"total: {ok_total} fichas traduzidas, {failed_total} falharam")
    return 0 if failed_total == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
