# kanb

Gerenciador de tarefas estilo **Asana/Kanban**, local, acessado de fora via **Tailscale**.
Backend em Rust (`axum` + `sqlx`) com PostgreSQL.

- Plano e fases: [`docs/PLAN.md`](docs/PLAN.md)
- Arquitetura e convenções: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)
- Catálogo de recursos (Asana × kanb): [`docs/FEATURES.md`](docs/FEATURES.md)
- Atalhos de teclado: [`docs/KEYMAPS.md`](docs/KEYMAPS.md)
- Fase 6 (a decidir): [`docs/PHASE6.md`](docs/PHASE6.md)

## Estado atual

**Fase 4.** Backend e SPA com: CRUD de projetos/seções/tarefas, reordenação por
drag & drop, **etiquetas**, **comentários**, **checklist** e
**busca/filtros**. Tempo real via WebSocket, SPA
servido pelo próprio `axum` e app desktop (Tauri).

## Requisitos

- Rust (edição 2021)
- PostgreSQL 13+ (usa `gen_random_uuid()`)
- Node.js 20+ (para o frontend)

## Setup rápido

1. Prepare o banco. Nesta máquina o Postgres usa autenticação `peer` via socket
   Unix e o usuário `lafco` não tem privilégio `CREATEDB`, então usamos o banco
   `lafco` (já existente). Para um banco dedicado:

   ```sh
   sudo -u postgres createdb -O lafco kanb
   ```

   e troque `lafco` no final da `DATABASE_URL` por `kanb`.

2. Configure o ambiente (já há um `.env` funcional neste repo):

   ```sh
   cp .env.example .env
   # ajuste DATABASE_URL se necessário
   ```

3. Rode o servidor (aplica as migrações automaticamente):

   ```sh
   cargo run -p kanb-server
   ```

4. Teste:

   ```sh
   curl localhost:8787/health
   curl localhost:8787/api/v1/projects
   curl -X POST localhost:8787/api/v1/projects \
     -H 'content-type: application/json' \
     -d '{"name":"Meu projeto","description":"primeiro"}'
   ```

Se `APP_TOKEN` estiver definido no `.env`, inclua o cabeçalho
`Authorization: Bearer <token>` nas rotas `/api/v1`.

### Smoke test

Exercita os endpoints de ponta a ponta (sobe o servidor, testa e derruba):

```sh
cargo build -p kanb-server
bash scripts/smoke.sh
```

### Inspecionar os eventos (WebSocket)

```sh
node scripts/ws-check.mjs   # conecta em /api/v1/ws e imprime os ChangeEvent
```

### Alternativa com Docker (opcional)

Se preferir um Postgres isolado:

```sh
docker compose up -d
# DATABASE_URL=postgres://kanb:kanb@localhost:5432/kanb
```

## Frontend (Svelte)

Com o backend rodando em `127.0.0.1:8787`:

```sh
cd frontend
npm install
npm run dev        # http://localhost:5173 (proxy para a API)
```

Outros comandos:

```sh
npm run build      # gera frontend/dist
npm run check      # svelte-check (tipos)
```

> **Importante:** o `cargo build`/`cargo run` recompila o backend e aplica as
> migrações, mas **não** recompila o SPA — o servidor só entrega o que estiver em
> `frontend/dist`. Depois de mexer em `frontend/src`, rode `npm run build`
> (ou o script único abaixo) e faça um *hard refresh* no navegador.

Se o backend estiver com `APP_TOKEN`, exporte `VITE_APP_TOKEN` antes de subir o dev
server para que o token seja enviado nas requisições (e no WebSocket, via query).

### Build único (SPA + servidor)

Para compilar frontend e backend de uma vez:

```sh
scripts/build.sh            # desenvolvimento (target/debug)
scripts/build.sh --release  # produção (target/release)
```

O script roda `npm run build` em `frontend/` e `cargo build -p kanb-server`,
repassando `VITE_APP_TOKEN`/`VITE_API_BASE` (do ambiente ou do `.env`).

### Servir o SPA pelo backend (produção)

Depois de compilar o SPA (`scripts/build.sh`), um único processo serve o app inteiro:

```sh
scripts/build.sh --release
cargo run --release -p kanb-server   # http://127.0.0.1:8787 abre o board
```

O servidor entrega `frontend/dist/assets/*` e cai para `index.html` nas demais rotas.
Use `STATIC_DIR` para apontar para outro diretório.

## App desktop (Tauri)

O app desktop é um shell fino que abre o SPA servido pelo backend numa janela
nativa (mesma origem — sem CORS). Requer as libs do WebKitGTK; no NixOS há um
`shell.nix` pronto na raiz:

```sh
nix-shell --run 'cargo build --manifest-path frontend/src-tauri/Cargo.toml'
nix-shell --run 'KANB_URL=http://127.0.0.1:8787 frontend/src-tauri/target/debug/kanb-desktop'
```

- `KANB_URL` define o endereço do front (padrão `http://127.0.0.1:8787`); aponte
  para o host do Tailscale para usar de outro dispositivo.
- Os ícones são placeholders, gerados por `python3 scripts/make-tauri-icons.py`.
- O build **compila** (validado); a execução exige um ambiente gráfico.

## Estrutura

```
crates/
  shared/     # tipos/DTOs compartilhados
  server/     # servidor axum + sqlx + migrações
frontend/     # SPA Svelte 5 (Vite)
  src-tauri/  # app desktop Tauri
scripts/      # build, smoke, ws-check, ícones, backup, manutenção
deploy/       # unidades systemd (usuário)
shell.nix     # ambiente de build do Tauri (NixOS)
docs/         # plano e arquitetura
```

## Acesso externo (Tailscale)

Mantenha o bind em `127.0.0.1` e exponha via Tailscale (nada aberto na internet):

```sh
scripts/build.sh                    # compila o SPA + backend
cargo run --release -p kanb-server  # escuta em 127.0.0.1:8787
tailscale serve --bg https / http://127.0.0.1:8787
```

Depois acesse pelo **MagicDNS** (ex.: `https://minha-maquina.<tailnet>.ts.net`) de
qualquer dispositivo do tailnet — o HTTPS é automático.

- **Reforço recomendado:** defina `APP_TOKEN` no `.env` e exporte `VITE_APP_TOKEN`
  antes do build do front; restrinja quem acessa pelas **ACLs** do Tailscale.
- Para desfazer a exposição: `tailscale serve reset`.
- Para o app desktop, veja **App desktop (Tauri)** acima.

## Operação (systemd)

Há unidades de **usuário** em `deploy/` para manter o servidor rodando e agendar
backup/manutenção:

```sh
scripts/build.sh --release
mkdir -p ~/.config/systemd/user
cp deploy/*.service deploy/*.timer ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now kanb-server kanb-backup.timer kanb-maintenance.timer
```

- **Backups:** `scripts/backup.sh` (`pg_dump` + rotação em `backups/`, ignorado no git)
- **Manutenção:** `scripts/maintenance.sh` (`VACUUM ANALYZE`)
- **Logs:** `journalctl --user -u kanb-server -f`

Detalhes (linger, variáveis, timer) em [`deploy/README.md`](deploy/README.md).
