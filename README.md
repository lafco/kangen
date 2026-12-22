## Requisitos

- **Para rodar**: nenhum. O app é um binário com a SPA embutida e um banco
  SQLite; nada de Docker, Postgres, Node ou Rust na máquina de destino.
- **Para compilar**: Rust (edição 2021) e Node.js 20+.

## Baixar e rodar

Baixe o pacote do seu sistema na página de releases:

| Sistema | Arquivo |
|---|---|
| Linux (x86_64) | `kangen-linux-x86_64.tar.gz` |
| macOS (Apple Silicon) | `kangen-macos-arm64.tar.gz` |
| Windows (x86_64) | `kangen-windows-x86_64.zip` |

Na primeira execução ele cria o banco, aplica o schema, sobe em
`http://127.0.0.1:8787` e abre o navegador. Da segunda vez, abre em menos de um
segundo.

### Linux / macOS

```sh
tar -xzf kangen-linux-x86_64.tar.gz
cd kangen-linux-x86_64
./install.sh              # ~/.local/bin + serviço do systemd --user
./install.sh --no-service # só o binário
```

Para rodar sem instalar nada: `./kangen-linux-x86_64`.

### Windows

Descompacte o zip em `%LOCALAPPDATA%\Programs\kangen` e dê duplo clique em
`kangen.bat` (ou `kangen.vbs`, sem janela de console). Instalação por linha de
comando, baixando da última release:

```powershell
irm https://raw.githubusercontent.com/lafco/kangen/main/scripts/install-windows.ps1 | iex
```

O script aceita `-Launch`, `-Autostart` (abre com o Windows), `-Uninstall`
(remove programa e atalhos, mantém os dados) e `-Fonte <pasta>` (instala de um
zip já descompactado, sem baixar nada).

**Atualizar é rodar o mesmo comando.** Ele baixa a release mais nova, fecha o
kangen em execução, guarda uma cópia do banco em
`%LOCALAPPDATA%\kangen\backups\pre-atualizacao-<data>`, troca os arquivos do
programa e mostra a versão antes e depois. Banco, imagens e backups ficam em
`%LOCALAPPDATA%\kangen` e não são tocados pela troca.

O banco só evolui no primeiro start da versão nova, pelas migrações que vão
embutidas no binário — e a migração é só para frente (um binário antigo não
roda num banco já migrado). Por isso a cópia acima é feita *antes* da troca; se
algo der errado, é dela que se restaura.

Confira qual build está rodando: `kangen --version`.

## O que o kangen faz

Agenda e projetos pessoais, num app só:

| | |
|---|---|
| Agenda | calendário com os cards que têm vencimento, por perfil (`Lindo`/`Linda`/compartilhado) |
| Projetos | board em colunas, categorias, checklist, cards filhos, recorrência |
| Notas | caderno do dia e notas soltas, com `/` (comandos) e `@` (vincular card) |
| Canvas | mapa mental com nós, conexões, imagens e lápis |
| Plantas | linha do tempo de cultivo, que gera os cards de cuidado |

## Onde ficam os dados

| O quê | Onde |
|---|---|
| Banco | `~/.local/share/kangen/kangen.db` (Unix) / `%LOCALAPPDATA%\kangen\kangen.db` (Windows) |
| Imagens | mesma pasta, em `media/` |
| Backups | mesma pasta, em `backups/` — um por dia, os 14 últimos |
| Pacotes publicados | mesma pasta, em `downloads/` — o que `/baixar` serve (`scripts/publish-binarios.sh`) |

O servidor faz o backup sozinho (`VACUUM INTO` no boot e a cada 24 h). Para
guardar em outro lugar: `DATABASE_URL`, `MEDIA_DIR` e `BACKUP_DIR`.

## Acessar de outro aparelho

Por padrão escuta só em `127.0.0.1`. Para abrir na rede local **defina um
token** — o servidor não tem contas de usuário:

```sh
BIND_ADDR=0.0.0.0:8787 APP_TOKEN=uma-senha-longa kangen
```

Em rede aberta, prefira um túnel (Tailscale, WireGuard) a expor a porta. O feed
ICS da agenda (`/agenda.ics`) é público e aceita `?profile=shared|me|her|all` —
é o que se assina no calendário do celular.

> O `tailscale serve --bg https / http://127.0.0.1:8787` é a forma de expor sem
> abrir porta quando você já usa Tailscale — é por ele que a Agenda vai para o
> celular, como PWA. Passo a passo em [`docs/MOBILE.md`](docs/MOBILE.md).

## Desenvolvimento

```sh
scripts/build.sh             # SPA + backend (debug)
cargo run -p kangen-server   # http://127.0.0.1:8787
bash scripts/check.sh        # o que o CI roda: cargo, svelte-check, vitest, smoke
```

Dois terminais, com recarga automática do front:

```sh
cargo run -p kangen-server                   # API em 8787
cd frontend && npm install && npm run dev    # SPA em http://localhost:5173
```

O backend só entrega o que estiver em `frontend/dist` (ou embutido no binário,
com `--features embed`). Depois de mexer em `frontend/src`, rode
`scripts/build.sh` e faça *hard refresh*.

### Janela própria (em vez do navegador)

Com a feature `janela` o mesmo binário abre uma janela nativa (WebKitGTK no
Linux, WebView2 no Windows, WKWebView no macOS) carregando o mesmo SPA — não
existe uma segunda interface. No Linux ela exige as libs de sistema do
`shell.nix`:

```sh
nix-shell --run 'cargo build -p kangen-server --features embed,janela'
nix-shell --run './target/debug/kangen-server --janela'
```

Se o `kangen-server` já estiver no ar (serviço do systemd), a janela apenas
carrega `http://127.0.0.1:8787`; senão ela sobe o servidor no próprio processo e
fecha junto com a janela. O build padrão, sem a feature, continua abrindo no
navegador.

A janela não tem a barra do sistema: ela se move pelo grip fino no topo do SPA
(duplo clique maximiza) e se redimensiona pelas bordas de 6 px. `Alt+F4` fecha.
Plano e fases em [`docs/PLANO-APP-JANELA.md`](docs/PLANO-APP-JANELA.md).

## Release

```sh
npm --prefix frontend run build
cargo build --release -p kangen-server --features embed
KANGEN_VERSION=v0.3.0 bash scripts/package.sh linux-x86_64
```

`scripts/package.sh` monta `dist/kangen-<alvo>.tar.gz` (ou `.zip` no Windows)
com o binário, o LEIA-ME, o `install.sh` e o `SHA256SUMS.txt`. O workflow
**Release (binário único)** faz isso nos três sistemas e publica na tag.

## Configuração (`.env`)

| Variável | Padrão | Descrição |
|---|---|---|
| `DATABASE_URL` | diretório de dados do usuário | Arquivo do banco (`sqlite:` opcional) |
| `BIND_ADDR` | `127.0.0.1:8787` | Endereço de escuta |
| `APP_TOKEN` | — | Se definido, protege `/api/v1` (Bearer) |
| `MEDIA_DIR` | `<dados>/media` | Imagens enviadas |
| `BACKUP_DIR` | `<dados>/backups` | Backups automáticos |
| `BACKUP_KEEP` | `14` | Quantos backups manter |
| `DOWNLOADS_DIR` | `<dados>/downloads` | Pacotes servidos em `/baixar` |
| `KANGEN_NO_BACKUP` | — | Se definido, desliga o backup diário |
| `KANGEN_NO_OPEN` | — | Se definido, não abre o navegador no boot |
| `KANGEN_JANELA` | — | Se definido, abre a janela própria (exige `--features janela`) |
| `STATIC_DIR` | `frontend/dist` | SPA a servir (ignorado com `--features embed`) |
| `PUBLIC_URL` | — | Apenas para logar a URL de acesso |
| `RUST_LOG` | `kangen_server=debug,…` | Nível de log |

Com `APP_TOKEN` definido, exporte `VITE_APP_TOKEN` antes de compilar o front
(também enviado na query do WebSocket).

## Scripts úteis

```sh
scripts/build.sh            # SPA + backend (--release para produção)
scripts/package.sh <alvo>   # pacote de distribuição
scripts/update-all.sh       # build + restart + verificação + resumo
bash scripts/smoke.sh       # smoke test da API (sobe, testa e derruba)
node scripts/ws-check.mjs   # inspeciona os eventos do WebSocket
bash scripts/backup.sh      # backup manual (o diário já roda no servidor)
bash scripts/maintenance.sh # VACUUM
```

## Rodar como serviço (systemd)

`deploy/install.sh` já instala a unit de usuário. Para fazer à mão, veja
[`deploy/README.md`](deploy/README.md).

## Documentação

- [`docs/OPERACAO.md`](docs/OPERACAO.md) — operação, acesso remoto, backup e
  manutenção.
- [`docs/MOBILE.md`](docs/MOBILE.md) — Agenda no celular como PWA, pelo Tailscale.
- [`docs/PLANO-MOBILE-OFFLINE.md`](docs/PLANO-MOBILE-OFFLINE.md) — Agenda
  offline no celular: cache em IndexedDB e sincronização com o banco.
- [`docs/PLANO-KANGEN-SEM-RPG.md`](docs/PLANO-KANGEN-SEM-RPG.md) — como o
  vertical de RPG saiu do repositório e como os instaladores foram feitos.

> O vertical de RPG (fichas, bestiário, encontros, combate) virou produto
> separado: [`lafco/hrpg`](https://github.com/lafco/hrpg). Desde a 0.4.0 o banco
> do kangen não tem mais as tabelas desse vertical (`dnd_*`, `monsters`,
> `characters`, `combats`…); quem atualiza de uma versão anterior aplica a
> migração `0002_sem_rpg.sql`, que só remove essas tabelas — o núcleo (cards,
> notas, canvas, plantas, agenda) fica intacto. Faça backup antes se quiser
> guardar os dados antigos.

## Licença

MIT — veja [`LICENSE`](LICENSE).
