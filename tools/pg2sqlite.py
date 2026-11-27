#!/usr/bin/env python3
"""Converte o dump de schema do Postgres (kangen) para DDL do SQLite.

Uso:
    pg_dump "postgres://lafco@localhost/lafco?host=/run/postgresql" \\
        --schema-only --no-owner --no-acl > /tmp/schema_pg.sql
    python3 tools/pg2sqlite.py /tmp/schema_pg.sql > /tmp/schema.sqlite.sql

O dump é regular: `CREATE TABLE public.x (...)`, as PKs/FKs vêm em
`ALTER TABLE ONLY ... ADD CONSTRAINT` (o SQLite não aceita ALTER para isso,
então entram como restrição de tabela no CREATE) e os índices são
`CREATE [UNIQUE] INDEX ... USING btree (...)`.

Ficam de fora as tabelas `_sqlx_migrations` (o sqlx cria as dele), a função
`kangen_unaccent`, `CREATE EXTENSION`, `SET`, `COPY` e comentários.
"""

import re
import sys

# Nomes de tipo do Postgres -> tipo (afinidade) do SQLite. A ordem importa:
# `text[]` antes de `text`, `timestamp with time zone` antes de `date`.
TIPOS: dict[str, str] = {
    "timestamp with time zone": "TEXT",
    "double precision": "REAL",
    "text[]": "TEXT",
    "integer[]": "TEXT",
    "regconfig": "TEXT",
    "character varying": "TEXT",
    "text": "TEXT",
    "uuid": "BLOB",
    "jsonb": "TEXT",
    "boolean": "INTEGER",
    "smallint": "INTEGER",
    "bigint": "INTEGER",
    "integer": "INTEGER",
    "date": "TEXT",
    "bytea": "BLOB",
    "numeric": "REAL",
}

RE_TIPOS = re.compile(
    r"timestamp with time zone|double precision|character varying(\(\d+\))?"
    r"|text\[\]|integer\[\]"
    r"|\b(?:text|uuid|jsonb|regconfig|boolean|smallint|bigint|integer|date|bytea|numeric)\b"
)

IGNORAR_TABELAS = {"_sqlx_migrations"}

# `DEFAULT now()` vira o mesmo texto que o sqlx grava para `DateTime<Utc>`
# (RFC3339 com milissegundos), para comparação textual entre as linhas.
AGORA = "(strftime('%Y-%m-%dT%H:%M:%f+00:00','now'))"


def sem_schema(texto: str) -> str:
    return re.sub(r"\b(?:public|rpg)\.", "", texto)


def converter_check(linha: str) -> str:
    """`x = ANY (ARRAY['a'::text, 'b'::text])` -> `x IN ('a','b')`."""

    def troca(m: re.Match[str]) -> str:
        coluna, corpo = m.group(1), m.group(2)
        itens = re.findall(r"'((?:[^']|'')*)'", corpo)
        valores = ",".join("'" + item + "'" for item in itens)
        return f"{coluna} IN ({valores})"

    return re.sub(
        r"(\w+) = ANY \(ARRAY\[(.*?)\]\)", troca, linha, flags=re.S
    )


def converter_default(linha: str) -> str:
    linha = linha.replace(" DEFAULT gen_random_uuid()", "")
    linha = linha.replace("DEFAULT now()", f"DEFAULT {AGORA}")
    linha = linha.replace("DEFAULT '{}'::text[]", "DEFAULT '[]'")
    linha = linha.replace("DEFAULT '{}'::jsonb", "DEFAULT '{}'")
    linha = linha.replace("DEFAULT '[]'::jsonb", "DEFAULT '[]'")
    linha = linha.replace("DEFAULT true", "DEFAULT 1").replace("DEFAULT false", "DEFAULT 0")
    # Casts: o SQLite não tem `::tipo` (e não precisa, é dinâmico).
    linha = linha.replace("::double precision", "")
    linha = re.sub(r"::[A-Za-z_]+(?:\[\])?", "", linha)
    return linha


def converter_tipos(linha: str) -> str:
    def troca(m: re.Match[str]) -> str:
        tipo = m.group(0)
        if tipo.startswith("character varying"):
            return TIPOS["character varying"]
        return TIPOS.get(tipo, tipo)

    return RE_TIPOS.sub(troca, linha)


RE_COLUNA = re.compile(r'^(\s*)((?:"[^"]+")|[A-Za-z_][A-Za-z0-9_]*)(\s+)(.*)$', re.S)


def converter_coluna(linha: str) -> str:
    """Converte só a definição (tipo, default, constraints), nunca o nome.

    Sem isso, uma coluna chamada `text` viraria `TEXT TEXT`.
    """
    m = RE_COLUNA.match(linha)
    if not m:
        return linha
    espaco_inicial, nome, separador, resto = m.groups()
    resto = converter_tipos(converter_default(converter_check(resto)))
    return f"{espaco_inicial}{nome}{separador}{resto.rstrip()}"


def coluna_gerada(linha: str) -> bool:
    """`GENERATED ALWAYS AS (...) STORED` não existe no SQLite."""
    return "GENERATED ALWAYS AS" in linha


def check_com_regex(linha: str) -> bool:
    """`CHECK (x ~ '^...')` usa operador de regex do Postgres: validar em Rust."""
    return "~ '" in linha


def ler_tabelas(sql: str) -> dict[str, list[str]]:
    tabelas: dict[str, list[str]] = {}
    linhas = sql.splitlines()
    i = 0
    while i < len(linhas):
        if linhas[i].startswith("CREATE TABLE "):
            nome = sem_schema(linhas[i].split()[2])
            corpo: list[str] = []
            i += 1
            while i < len(linhas) and linhas[i].strip() != ");":
                if linhas[i].strip():
                    limpa = sem_schema(linhas[i].rstrip()).rstrip(",").rstrip()
                    # Coluna gerada e CHECK com regex saem fora: ver docs.
                    if coluna_gerada(limpa) or check_com_regex(limpa):
                        i += 1
                        continue
                    corpo.append(converter_coluna(limpa))
                i += 1
            if nome not in IGNORAR_TABELAS:
                tabelas[nome] = corpo
        i += 1
    return tabelas


def ler_restricoes(
    sql: str,
) -> tuple[dict[str, str], dict[str, list[str]], list[str]]:
    pk: dict[str, str] = {}
    fks: dict[str, list[str]] = {}
    indices_extra: list[str] = []
    # Junta o `ALTER TABLE ONLY ... ADD CONSTRAINT ...;` quebrado em duas linhas.
    texto = re.sub(r"\s+", " ", sql)
    for m in re.finditer(
        r"ALTER TABLE ONLY \w+\.(\w+) ADD CONSTRAINT (\w+) (PRIMARY KEY|FOREIGN KEY|UNIQUE) (.*?);",
        texto,
    ):
        tabela, _nome, tipo, resto = m.groups()
        if tabela in IGNORAR_TABELAS:
            continue
        corpo = sem_schema(resto.strip())
        simples = re.fullmatch(r"\([\w\s,]+\)", corpo) is not None
        if tipo == "PRIMARY KEY":
            if simples:
                pk[tabela] = f"PRIMARY KEY {corpo}"
            else:
                # `PRIMARY KEY (lower(x))`: o SQLite só aceita expressão em
                # índice único.
                indices_extra.append(f"CREATE UNIQUE INDEX {tabela}_pkey ON {tabela} {corpo};")
        elif tipo == "UNIQUE":
            destino = (
                f"UNIQUE {corpo}"
                if simples
                else f"CREATE UNIQUE INDEX {tabela}_{_nome} ON {tabela} {corpo};"
            )
            (
                fks.setdefault(tabela, []).append(destino)
                if simples
                else indices_extra.append(destino)
            )
        else:
            colunas = re.search(r"\(([^)]+)\)", resto).group(1)
            ref = re.search(r"REFERENCES (\S+?)\(([^)]+)\)", resto)
            destino, alvo = sem_schema(ref.group(1)), sem_schema(ref.group(2))
            acao = re.search(r"ON DELETE (\w+(?: \w+)?)", resto)
            sufixo = f" ON DELETE {acao.group(1)}" if acao else ""
            fks.setdefault(tabela, []).append(
                f"FOREIGN KEY ({sem_schema(colunas)}) REFERENCES {destino}({alvo}){sufixo}"
            )
    return pk, fks, indices_extra


def entre_parenteses(texto: str, marca: str) -> str:
    """Conteúdo do primeiro grupo balanceado depois de `marca`.

    Necessário porque o conteúdo tem parênteses aninhados
    (`(project_id, lower(name))`).
    """
    inicio = texto.index(marca) + len(marca)
    if texto[inicio] != "(":
        raise ValueError(f"esperava '(' em: {texto}")
    profundidade = 0
    for pos in range(inicio, len(texto)):
        if texto[pos] == "(":
            profundidade += 1
        elif texto[pos] == ")":
            profundidade -= 1
            if profundidade == 0:
                return texto[inicio + 1 : pos]
    raise ValueError(f"parênteses desbalanceados: {texto}")


def ler_indices(sql: str) -> list[str]:
    saida: list[str] = []
    for linha in sql.splitlines():
        if not re.match(r"CREATE (UNIQUE )?INDEX ", linha):
            continue
        # GIN (arrays/jsonb) não tem equivalente no SQLite: o índice seria
        # sobre um texto JSON e não serve para busca.
        if "USING gin" in linha:
            continue
        unico = "UNIQUE " if linha.startswith("CREATE UNIQUE") else ""
        nome = re.search(r"INDEX (\w+) ON", linha).group(1)
        tabela = re.search(r" ON \w+\.(\w+)", linha).group(1)
        colunas = entre_parenteses(linha, "USING btree ")
        colunas = re.sub(r"\s+NULLS (?:LAST|FIRST)", "", colunas)
        # Índice parcial: `... WHERE is_journal` continua valendo no SQLite.
        filtro = re.search(r"\) WHERE (.*)$", converter_default(linha))
        onde = f" WHERE {filtro.group(1).rstrip(';')}" if filtro else ""
        saida.append(f"CREATE {unico}INDEX {nome} ON {tabela} ({colunas}){onde};")
    return saida


def gerar(sql: str) -> str:
    tabelas = ler_tabelas(sql)
    pk, fks, indices_extra = ler_restricoes(sql)
    indices = ler_indices(sql) + indices_extra

    partes: list[str] = [
        "-- Schema do kangen em SQLite.",
        "--",
        "-- Estado final das 70 migrações do Postgres, gerado por",
        "-- `tools/pg2sqlite.py` a partir de `pg_dump --schema-only`. Aplicado pelo",
        "-- `sqlx::migrate` no boot e registrado em `_sqlx_migrations`.",
        "--",
        "-- Diferenças em relação ao Postgres: uuid -> BLOB (é como o sqlx grava",
        "-- `Uuid`), timestamptz -> TEXT, jsonb e text[] -> TEXT (JSON), boolean ->",
        "-- INTEGER, sem schemas. Colunas `id` não têm default: o uuid é gerado em",
        "-- Rust no insert.",
        "",
    ]
    for nome, corpo in tabelas.items():
        corpo = list(corpo)
        if nome in pk:
            corpo.append(f"    {pk[nome]}")
        for fk in fks.get(nome, []):
            corpo.append(f"    {fk}")
        partes.append(f"CREATE TABLE {nome} (\n" + ",\n".join(corpo) + "\n);\n")

    partes.extend(indices)
    return "\n".join(partes)


def main() -> None:
    with open(sys.argv[1]) as f:
        print(gerar(f.read()))


if __name__ == "__main__":
    main()
