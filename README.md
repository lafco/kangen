# kanb

Gerenciador de tarefas estilo **Asana/Kanban**, local, acessado de fora via **Tailscale**.
Backend em Rust (`axum` + `sqlx`) com PostgreSQL.

- Plano e fases: [`docs/PLAN.md`](docs/PLAN.md)
- Arquitetura e convenções: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)

## Estado atual

**Fase 1 — núcleo de domínio.** CRUD de projetos, seções e tarefas, reordenação
por *fractional indexing*, mover entre seções, concluir/reabrir, subtarefas,
arquivar, migrações versionadas e guard opcional por token. Front em **Svelte**
vem na Fase 2.

## Requisitos

- Rust (edição 2021)
- PostgreSQL 13+ (usa `gen_random_uuid()`)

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

### Alternativa com Docker (opcional)

Se preferir um Postgres isolado:

```sh
docker compose up -d
# DATABASE_URL=postgres://kanb:kanb@localhost:5432/kanb
```

## Estrutura

```
crates/
  shared/   # tipos/DTOs compartilhados
  server/   # servidor axum + sqlx + migrações
docs/       # plano e arquitetura
```

## Acesso externo (Tailscale)

Mantenha o bind em `127.0.0.1` e exponha via Tailscale:

```sh
tailscale serve --bg https / http://127.0.0.1:8787
```

Isso dá HTTPS automático e acesso pelo MagicDNS, sem abrir portas na internet.
