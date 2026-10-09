# kanb

Gerenciador de tarefas estilo **Asana/Kanban**, local, acessado de fora via **Tailscale**.
Backend em Rust (`axum` + `sqlx`) com PostgreSQL.

- Plano e fases: [`docs/PLAN.md`](docs/PLAN.md)
- Arquitetura e convenções: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)

## Estado atual

**Fase 3 (parcial).** Backend serve o SPA compilado (`frontend/dist`) e publica
mudanças via **WebSocket** (`/api/v1/ws`); o board atualiza ao vivo em vários
dispositivos. O empacotamento no **Tauri** está pendente: faltam as libs de sistema
do WebKitGTK (`webkit2gtk-4.1`, `libsoup-3.0`, `gtk3`, `pkg-config`) nesta máquina.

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

Se o backend estiver com `APP_TOKEN`, exporte `VITE_APP_TOKEN` antes de subir o dev
server para que o token seja enviado nas requisições (e no WebSocket, via query).

### Servir o SPA pelo backend (produção)

Depois de `npm run build`, um único processo serve o app inteiro:

```sh
cargo run -p kanb-server   # http://127.0.0.1:8787 abre o board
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
scripts/      # smoke.sh, ws-check.mjs, make-tauri-icons.py
shell.nix     # ambiente de build do Tauri (NixOS)
docs/         # plano e arquitetura
```

## Acesso externo (Tailscale)

Mantenha o bind em `127.0.0.1` e exponha via Tailscale (nada aberto na internet):

```sh
npm --prefix frontend run build     # compila o SPA que o servidor vai servir
cargo run -p kanb-server            # escuta em 127.0.0.1:8787
tailscale serve --bg https / http://127.0.0.1:8787
```

Depois acesse pelo **MagicDNS** (ex.: `https://minha-maquina.<tailnet>.ts.net`) de
qualquer dispositivo do tailnet — o HTTPS é automático.

- **Reforço recomendado:** defina `APP_TOKEN` no `.env` e exporte `VITE_APP_TOKEN`
  antes do build do front; restrinja quem acessa pelas **ACLs** do Tailscale.
- Para desfazer a exposição: `tailscale serve reset`.

> O app desktop via **Tauri** ainda não foi gerado (dependências de sistema do
> WebKitGTK ausentes nesta máquina). O acesso por navegador/celular pelo tailnet já
> cobre o caso de uso de "acessar de fora".
