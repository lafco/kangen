# Rodar o kangen na sua máquina

Um arquivo, sem Postgres, sem Docker. O banco fica num arquivo local e o
catálogo de RPG (classes, espécies, itens, magias e monstros) já vem embutido.

## Baixar e rodar

1. Baixe o binário do seu sistema na página de releases do projeto.
2. Rode:

```sh
./kangen
```

Na primeira execução ele:

- cria `~/.local/share/kangen/kangen.db` (o banco) e `~/.local/share/kangen/media`
  (imagens enviadas);
- aplica o schema;
- carrega o catálogo de RPG embutido (~1.7 mil linhas, leva ~150 ms);
- abre o navegador em <http://127.0.0.1:8787>.

No Windows e no macOS, rode o executável com duplo clique (o navegador abre
igual). Para subir sem abrir o navegador, defina `KANGEN_NO_OPEN=1`.

## Onde ficam os dados

| O quê | Onde |
|---|---|
| Banco | `${XDG_DATA_HOME:-~/.local/share}/kangen/kangen.db` |
| Imagens | mesmo diretório, em `media/` |

Quer guardar em outro lugar (pendrive, pasta sincronizada)? Aponte os dois:

```sh
KANGEN_NO_OPEN=1 DATABASE_URL=/mnt/disco/kangen.db MEDIA_DIR=/mnt/disco/media ./kangen
```

## Backup

O banco é um arquivo. Para copiar com segurança (ele roda em WAL), use:

```sh
sqlite3 ~/.local/share/kangen/kangen.db "VACUUM INTO '/tmp/kangen-backup.db'"
```

Isso gera uma cópia consistente. Restaurar é parar o app e trocar o arquivo.
`scripts/backup.sh` faz o mesmo com rotação de 14 cópias.

## Rodar só o RPG

O mesmo binário atende o app inteiro (Agenda, Canvas, Plantas, Notas e Mesa) ou
só o vertical de RPG:

```sh
KANGEN_MODE=hrpg ./kangen
```

Nesse modo o app abre na Mesa, a sidebar fica só com a Mesa e as campanhas, e
todo projeto criado é uma campanha (perfil `dnd`). Os módulos pessoais
continuam no banco: rode uma instância de cada lado apontando para o mesmo
arquivo (o SQLite espera o escritor, não falha):

```sh
BIND_ADDR=127.0.0.1:8787 ./kangen                       # app inteiro
KANGEN_MODE=hrpg BIND_ADDR=127.0.0.1:8788 ./kangen      # só o RPG
```

## Levar seus dados embora

O banco é seu: parar o app e copiar `kangen.db` leva tudo. Para o que não pode
ficar preso a um arquivo binário — o texto que você escreveu — o exportador
gera Markdown e JSON:

```sh
python3 tools/export-acervo.py            # grava em acervo/
python3 tools/export-acervo.py --out /mnt/disco/kangen
```

O resultado:

```
acervo/
  INDICE.md                     o que existe, em uma página
  acervo.json                   todas as tabelas (inclusive o que o app não mostra)
  campanhas/<nome>/README.md    índice da campanha
  campanhas/<nome>/sessoes/     uma .md por sessão, como foi escrita
  campanhas/<nome>/fichas/      ficha do personagem em Markdown
  campanhas/<nome>/encontros/   monstros e tesouro de cada encontro
  campanhas/<nome>/npcs/  locais/  regioes/  mapas/
  notas/                        notas soltas
```

Lê o arquivo direto (não passa pela API), então pode rodar com o servidor no ar.

## Acessar de outro aparelho

Por padrão o app só escuta em `127.0.0.1` (ninguém de fora alcança). Para abrir
na rede local **defina um token** — o servidor não tem contas de usuário:

```sh
BIND_ADDR=0.0.0.0:8787 APP_TOKEN=uma-senha-longa ./kangen
```

O front pega o token de `VITE_APP_TOKEN` no build; para o SPA oficial, entre com
`?token=uma-senha-longa` na URL uma vez. Em rede aberta, prefira um túnel
(Tailscale, WireGuard) a expor a porta.

## Se um dia quiser voltar para o Postgres

O histórico das 71 migrações do Postgres está em
`crates/server/migrations-postgres/`, e o código fala SQL portável. Não é o
caminho suportado hoje: o schema e as consultas foram consolidados no SQLite.

## Problemas comuns

| Sintoma | Causa |
|---|---|
| `não consegui criar .../kangen` | sem `HOME`/`XDG_DATA_HOME`: defina `DATABASE_URL` e `MEDIA_DIR` na mão |
| `DATABASE_URL aponta para Postgres` | esta versão roda em SQLite; use `tools/export-data.py` para trazer os dados |
| navegador não abre | rode com `KANGEN_NO_OPEN=1` e acesse <http://127.0.0.1:8787> |
| porta 8787 ocupada | `BIND_ADDR=127.0.0.1:8788 ./kangen` |
