## Requisitos

- Rust (edição 2021)
- PostgreSQL 13+ (usa `gen_random_uuid()`)
- Node.js 20+ (para compilar o frontend)

## Subir o projeto

### 0. Código do RPG (submodule)

O perfil `dnd` vive no repo
[`hrpg`](https://github.com/lafco/hrpg), incluído em
`vendor/hrpg`. Depois de clonar o kangen:

```sh
# o repo é privado; use as credenciais do gh/git
gh auth setup-git   # ou configure o credential helper uma vez
git submodule update --init --recursive
```

O `scripts/build.sh` roda esse comando sozinho quando há `.gitmodules`.
Sem o submodule, o crate `hrpg` e o pacote `@hrpg/web` não existem.

### 1. Banco de dados

O banco é um **arquivo SQLite**. Sem `DATABASE_URL`, o servidor usa
`${XDG_DATA_HOME:-~/.local/share}/kangen/kangen.db` e cria o schema sozinho na
primeira subida. Para apontar para outro arquivo:

```sh
export DATABASE_URL=/caminho/kangen.db    # ou sqlite:/caminho/kangen.db
```

O schema consolidado fica em `crates/server/migrations-sqlite/` e é aplicado no
boot; o histórico do tempo do Postgres está em `migrations-postgres/`, só como
referência. Para trazer dados de um banco Postgres antigo:
`python3 tools/export-data.py --pg "<dsn>" --db kangen.db`.

### 2. Ambiente

```sh
cp .env.example .env   # ajuste DATABASE_URL se necessário
```

As migrações são aplicadas automaticamente na subida do servidor.

### 3. Desenvolvimento

Um único processo serve a API e o SPA:

```sh
scripts/build.sh            # compila o SPA + o backend (debug)
cargo run -p kangen-server    # http://127.0.0.1:8787
```

Para editar o front com recarregamento automático (dois terminais):

```sh
cargo run -p kangen-server                     # terminal 1 — API em 8787
cd frontend && npm install && npm run dev    # terminal 2 — http://localhost:5173
```

> O backend só entrega o que estiver em `frontend/dist`. Depois de mexer em
> `frontend/src`, rode `scripts/update-all.sh` (build + restart + verificação)
> e faça *hard refresh*.

### 4. Produção

```sh
scripts/build.sh --release
cargo run --release -p kangen-server   # http://127.0.0.1:8787
```

## Formas de conectar

| Onde | Como |
|---|---|
| **Navegador (local)** | `http://127.0.0.1:8787` |
| **Fora / celular (Tailscale)** | `tailscale serve` — veja abaixo |
| **App desktop (Tauri)** | veja abaixo |

### Externo via Tailscale

Mantenha o bind em `127.0.0.1` e exponha pelo Tailscale (nada aberto na internet):

```sh
scripts/build.sh --release
cargo run --release -p kangen-server
tailscale serve --bg https / http://127.0.0.1:8787
```

Acesse pelo **MagicDNS** (`https://minha-maquina.<tailnet>.ts.net`) de qualquer
dispositivo do tailnet — o HTTPS é automático. Para desfazer: `tailscale serve reset`.

### App desktop (Tauri)

Shell que abre o SPA servido pelo backend numa janela nativa. Requer as libs do
WebKitGTK; no NixOS use o `shell.nix` da raiz:

```sh
nix-shell --run 'cargo build --manifest-path frontend/src-tauri/Cargo.toml'
nix-shell --run 'KANGEN_URL=http://127.0.0.1:8787 frontend/src-tauri/target/debug/kangen-desktop'
```

`KANGEN_URL` em tempo de execução sobrescreve o endereço. O padrão de compilação
é `http://127.0.0.1:8787`, exceto no build do Windows, que define a URL do
Tailscale via `KANGEN_URL` no workflow.

> O shell só precisa ser recompilado quando algo em `frontend/src-tauri` mudar.
> Alterações na UI (`frontend/src`) chegam pelo servidor: rode `scripts/build.sh`
> (ou `--release`, no caso do serviço) e feche/reabra a janela do app.

#### Windows (instalador)

O app Windows é publicado como instalador NSIS pelo workflow **Windows app**
(`.github/workflows/windows-app.yml`). O build compila a URL do Tailscale como
padrão, então o app instalado abre direto no servidor.

Instalar ou atualizar na máquina de outra pessoa:

```powershell
irm https://raw.githubusercontent.com/lafco/kangen/main/scripts/install-windows.ps1 | iex
```

O script baixa o `*-setup.exe` da última release e instala em silêncio
(`-Interactive` mostra o instalador). Depois é só abrir **kangen** no menu
Iniciar. Mudanças de UI/backend não exigem reinstalar: o app carrega o SPA do
servidor.

Para publicar uma nova versão do shell:

1. Aumente `version` em `frontend/src-tauri/tauri.conf.json`.
2. Rode o workflow **Windows app** em Actions.
3. A release `app-v<versão>` é criada com o instalador.

### App mobile (Android/iOS)

Versão só com a **Agenda** (os cards com vencimento dos mesmos projetos), com
interface própria servida em `/mobile` e carregada por um shell Tauri. Passo a
passo completo (pré-requisitos, build local e CI) em
[`docs/MOBILE.md`](docs/MOBILE.md).

**Android — escaneie para baixar e instalar (celular com Tailscale ligado):**

![QR code do APK Android](docs/qr-android.png)

> Link direto: `https://daily.taildfed10.ts.net/kangen-android.apk`

- **Android**: `npx tauri android build --apk` (local) + `scripts/publish-apk.sh`
  para publicar o APK no servidor — o QR acima sempre entrega a versão
  publicada. O workflow **Android app** continua gerando o APK e guardando na
  release `android-latest` (backup; o repo é privado, então o download exige
  login no GitHub).
- **iOS**: exige macOS/Xcode para assinar e instalar; não há instalador de um
  clique via GitHub (veja `docs/MOBILE.md` para as opções de distribuição).
  **Sem macOS, use o PWA**: abra `https://daily.taildfed10.ts.net/mobile` no
  Safari e **Compartilhar → Adicionar à Tela de Início** — vira app em tela
  cheia, sem assinatura.

Também via Tailscale: o celular precisa do app Tailscale conectado ao mesmo
tailnet para alcançar o servidor.

### Agenda no celular via feed ICS

Para quem usa iPhone (ou quer ver a agenda no Google Calendar) sem instalar o
app, o servidor publica um feed ICS com os cards que têm vencimento — eventos
de dia inteiro, atualizados automaticamente:

```
https://daily.taildfed10.ts.net/agenda.ics
```

Por padrão o feed traz só os projetos **compartilhados** (`shared`). Para
outros escopos, use o parâmetro `?profile=`:

| URL | Projetos no feed |
|---|---|
| `?profile=shared` (padrão) | só os compartilhados |
| `?profile=me` | Lindo + compartilhados |
| `?profile=her` | Linda + compartilhados |
| `?profile=all` | todos |

**Assinar no iPhone (Apple Calendar):** Ajustes → Calendário → Contas →
Adicionar Conta → Outra → **Assinar Calendário**, e cole a URL. O iOS recarrega
o feed sozinho a cada poucas horas (com o Tailscale conectado no celular para
alcançar o servidor). Cards concluídos não aparecem; concluir um card no kangen
remove o evento do calendário.

> O feed é público (apps de calendário não enviam o token do `APP_TOKEN`);
> o acesso fica limitado ao tailnet pelo `tailscale serve`, como todo o resto.

## Configuração (`.env`)

| Variável | Padrão | Descrição |
|---|---|---|
| `DATABASE_URL` | `~/.local/share/kangen/kangen.db` | Arquivo do banco (`sqlite:` opcional) |
| `KANGEN_MODE` | `full` | `hrpg` serve só o vertical de RPG (abre na Mesa) |
| `DOWNLOADS_DIR` | — | Diretório servido em `/baixar` (binários do app) |
| `BIND_ADDR` | `127.0.0.1:8787` | Endereço de escuta |
| `APP_TOKEN` | — | Se definido, protege `/api/v1` (Bearer) |
| `STATIC_DIR` | `frontend/dist` | Diretório do SPA compilado (ignorado com `--features embed`) |
| `MEDIA_DIR` | `data/uploads` (ou `<dados>/media`) | Imagens enviadas |
| `KANGEN_NO_OPEN` | — | Se definido, não abre o navegador no boot |
| `PUBLIC_URL` | — | Apenas para logar a URL de acesso |
| `RUST_LOG` | `kangen_server=debug,…` | Nível de log |

Com `APP_TOKEN` definido, exporte `VITE_APP_TOKEN` antes de compilar o front
(também enviado na query do WebSocket).

## Scripts úteis

```sh
scripts/build.sh            # SPA + backend (--release para produção)
scripts/update-all.sh       # atualiza tudo: build + restart + verificação + resumo
bash scripts/smoke.sh       # smoke test da API (sobe, testa e derruba)
node scripts/ws-check.mjs   # inspeciona os eventos do WebSocket
bash scripts/backup.sh      # copia consistente do banco (backups/)
bash scripts/maintenance.sh # VACUUM
python3 tools/export-acervo.py  # sessões/notas em Markdown + JSON do banco (acervo/)
bash scripts/rpg-smoke.sh   # vertical do RPG de ponta a ponta (banco temporário)
bash scripts/publish-binarios.sh  # baixa a release para downloads/ (servido em /baixar)
bash scripts/ui-check.sh    # a SPA no navegador headless (precisa de chromium)
```

## Rodar como serviço (systemd)

Unidades de **usuário** em `deploy/` mantêm o servidor ativo e agendam
backup/manutenção. Passo a passo em [`deploy/README.md`](deploy/README.md).

## Documentação

- [`docs/OPERACAO.md`](docs/OPERACAO.md) — estado atual, comandos de subida,
acesso remoto (Tailscale/Windows), app desktop e próximos passos de
backup/manutenção.
- [`docs/SELF-HOST.md`](docs/SELF-HOST.md) — o app na sua máquina com um
  arquivo: baixar, primeiros 10 minutos (ficha, encontro, combate, sessão),
  dados, backup, exportação e acesso de outro aparelho.
