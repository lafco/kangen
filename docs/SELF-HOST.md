# Seu servidor de mesa em um arquivo

O kangen é um app de mesa de RPG (5e 2024) que roda na sua máquina: fichas,
bestiário, magias, encontros, combate com iniciativa, sessões, notas e mapas
mentais. Um binário, um banco num arquivo, o catálogo do livro já dentro. Sem
Docker, sem Postgres, sem conta em serviço nenhum.

![Primeira tela: a Mesa, com a campanha já criada](img/01-primeira-tela.png)

## Baixar e rodar

1. Baixe o arquivo do seu sistema na página de releases:

   | Sistema | Arquivo |
   |---|---|
   | Linux (x86_64) | `kangen-linux-x86_64` |
   | macOS (Apple Silicon) | `kangen-macos-arm64` |
   | Windows (x86_64) | `kangen-windows-x86_64.exe` |

   Com o `gh` instalado e acesso ao repositório:

   ```sh
   gh release download v0.2.0 -R lafco/kangen -p 'kangen-linux-x86_64'
   ```

   > Hoje só o binário Linux está publicado. macOS e Windows saem do mesmo
   > workflow assim que o secret `HRPG_TOKEN` existir (o submodule `hrpg` é
   > privado) — ver `docs/OPERACAO.md`.

2. Dê permissão de execução (Linux/macOS) e rode:

```sh
chmod +x kangen-linux-x86_64
KANGEN_MODE=hrpg ./kangen-linux-x86_64
```

No Windows: renomeie para `kangen.exe`, crie um `kangen.bat` com
`set KANGEN_MODE=hrpg` e `kangen.exe`, e dê duplo clique no `.bat`. (Sem a
variável o app abre também a Agenda e as Plantas — o modo `full`; veja o fim
desta página.)

Na primeira execução ele cria o banco em `~/.local/share/kangen/`, aplica o
schema, carrega o catálogo de RPG (3.900 linhas, ~150 ms) e abre o navegador em
<http://127.0.0.1:8787>. Da segunda vez, abre em menos de um segundo.

Confira qual build você está rodando:

```sh
./kangen-linux-x86_64 --version
```

## Primeiros 10 minutos

O app abre na **Mesa**, com a campanha "Minha campanha" já criada. A barra da
esquerda tem Notas, Mesa, Canvas, as campanhas e os mapas. As abas da Mesa são
Sessões, PCs, NPCs, Encontros, Itens, Magias e Bestiário.

**1. Crie sua ficha** — aba PCs → **Nova ficha** → digite o nome e Enter. O card
aparece na lista; clique nele para abrir.

![Ficha com a classe do livro escolhida](img/02-ficha.png)

No topo, escolha a classe, a subclasse, a espécie e o antecedente do livro: os
campos sugerem o que existe no catálogo (digite "Ranger" e sai "Patrulheiro").
Abaixo, **DO LIVRO, PARA PREENCHER À MÃO** lista o que a classe dá de escolha —
perícias, equipamento A ou B, subclasse. O bloco laranja mostra o que já vem
pronto no nível atual (aqui: Inimigo Predileto 2, Magias Preparadas 2). CA, PV,
DVs e testes de morte ficam em Combate. **Salvar** no canto.

**2. Monte um encontro** — aba Encontros → **Novo encontro** → nome → Enter.
Clique no card: o modal tem Local, Monstros e Loot.

![Modal do encontro com o bestiário aberto](img/03-encontro.png)

No campo **Adicionar monstro do bestiário**, digite o nome (ex.: "goblin") e
escolha. O `+` muda a quantidade; o × tira. O loot é o mesmo esquema, com itens
do catálogo e um campo de ouro.

**3. Comece o combate** — o botão **Iniciar combate** no encontro abre o painel
à direita, com os monstros do encontro e as fichas da campanha já na ordem de
iniciativa.

![Painel de combate](img/04-combate.png)

Na linha de cada criatura: CA, PV com barra, campo **dano** (número positivo
tira PV, com `+` na frente cura), dados de morte e **estabilizar**. **Próximo**
passa o turno, **Nova rodada** zera a iniciativa da rodada. O `×` fecha o painel
sem encerrar o combate — ele continua lá quando você voltar.

**4. Prepare a sessão** — aba Sessões → **Nova sessão**. O texto livre é a
preparação e, depois de jogar, o registro do que aconteceu. **Adicionar cards e
fichas** vincula o que entra naquela noite; em **ENCONTROS DESTA SESSÃO**, o
botão **Ativar** começa o combate já dentro da sessão (é o que dá XP e loot no
fim).

**5. Notas e Canvas** ficam na barra da esquerda. Notas é o caderno solto (com
busca); Canvas é o mapa mental — arraste nós, conecte com setas, cole imagens.
Numa nota, digite `/` para comandos e `@` para vincular um monstro, magia, item
ou classe do catálogo.

Atalhos: **?** abre a lista completa.

## O que já vem pronto

| | |
|---|---|
| Bestiário | 573 monstros do livro, com stat block, ações e magias |
| Magias | 393, com escola, classes, dano e resistência |
| Itens | 688 (equipamento e itens mágicos) |
| Classes, espécies, antecedentes, talentos | 12 / 10 / 16 / 77, com o que cada nível concede |
| Fichas | PCs e NPCs, com blocos derivados do livro e vínculo com o catálogo |
| Mesa | encontros, combate com iniciativa, loot e XP |

Os nomes do catálogo estão em inglês (como no livro). A ficha do monstro, da
magia ou do item tem um botão **Traduzir**: ele usa um modelo de linguagem e
precisa de uma chave — veja `TRANSLATE_*` no `.env.example`. Sem chave, o botão
responde erro e o resto do app funciona igual.

## Onde ficam os dados

| O quê | Onde |
|---|---|
| Banco | `${XDG_DATA_HOME:-~/.local/share}/kangen/kangen.db` |
| Imagens | mesma pasta, em `media/` |

Quer guardar em outro lugar (pendrive, pasta sincronizada)? Aponte os dois:

```sh
KANGEN_NO_OPEN=1 DATABASE_URL=/mnt/disco/kangen.db MEDIA_DIR=/mnt/disco/media ./kangen
```

## Backup e exportação

O banco é um arquivo. Para copiar com segurança (ele roda em WAL):

```sh
sqlite3 ~/.local/share/kangen/kangen.db "VACUUM INTO '/tmp/kangen-backup.db'"
```

Para levar o que você escreveu para fora do app — sessões e notas em Markdown,
fichas, encontros e um JSON com o banco inteiro:

```sh
python3 tools/export-acervo.py --db ~/.local/share/kangen/kangen.db --out ~/acervo
```

Isso precisa do repositório (o script é Python puro, sem dependência). Gera
`acervo/INDICE.md`, `acervo/campanhas/<nome>/sessoes/*.md` e `acervo.json`.

## Distribuir para outras pessoas

O binário não precisa de repositório público para circular. Duas formas:

**Arquivo direto** — mande o `kangen-<sistema>` (pendrive, Drive, mensagem).
Quem recebe roda como acima; o `SHA256SUMS.txt` da release serve para conferir.

**Pelo seu próprio servidor** — a instalação pode publicar os binários:

```sh
bash scripts/publish-binarios.sh      # baixa a release v* mais nova
```

Isso enche `downloads/` (ou `DOWNLOADS_DIR`) e o servidor passa a responder em
`/baixar` com uma página simples, os arquivos e o `SHA256SUMS.txt`. Exemplo:
`http://127.0.0.1:8787/baixar` na sua máquina, ou o endereço do Tailscale se
quem for baixar estiver no seu tailnet. Trocar de versão é rodar o script de
novo — não precisa reiniciar.

## Acessar de outro aparelho

Por padrão o app só escuta em `127.0.0.1` (ninguém de fora alcança). Para abrir
na rede local **defina um token** — o servidor não tem contas de usuário:

```sh
BIND_ADDR=0.0.0.0:8787 APP_TOKEN=uma-senha-longa ./kangen
```

Em rede aberta, prefira um túnel (Tailscale, WireGuard) a expor a porta.

## Problemas comuns

| Sintoma | Causa |
|---|---|
| `não consegui criar .../kangen` | sem `HOME`/`XDG_DATA_HOME`: defina `DATABASE_URL` e `MEDIA_DIR` na mão |
| navegador não abre | rode com `KANGEN_NO_OPEN=1` e acesse <http://127.0.0.1:8787> |
| porta 8787 ocupada | `BIND_ADDR=127.0.0.1:8788 ./kangen` |
| a busca não acha palavra acentuada | a busca ignora acento no texto digitado, não no texto gravado (era `unaccent` no Postgres) |
| trava ao gravar | duas instâncias no mesmo arquivo: o SQLite espera 5 s pelo escritor; o normal é rodar uma só |

## Se também quiser o planejador

O mesmo binário tem Agenda, Plantas e os projetos pessoais. Sem `KANGEN_MODE`
(ou com `KANGEN_MODE=full`) o app abre inteiro, com o seletor de perfil; a Mesa
continua lá, no perfil com o escudo. Os dois modos usam o mesmo banco, então dá
para rodar uma instância de cada lado:

```sh
BIND_ADDR=127.0.0.1:8787 ./kangen                          # app inteiro
KANGEN_MODE=hrpg BIND_ADDR=127.0.0.1:8788 ./kangen         # só o RPG
```

## Se um dia quiser voltar para o Postgres

O histórico das 71 migrações do Postgres está em
`crates/server/migrations-postgres/`, e o SQL é portável. Não é o caminho
suportado hoje: o schema e as consultas foram consolidados no SQLite.
