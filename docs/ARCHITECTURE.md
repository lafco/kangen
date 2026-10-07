# kanb — Arquitetura e convenções

## Visão geral

```mermaid
flowchart LR
    Desktop["App Tauri<br/>(shell + SPA)"]
    Browser["Navegador<br/>(celular / outro PC)"]
    Tail["Tailscale<br/>MagicDNS + ACL + HTTPS"]
    Server["kanb-server<br/>axum: REST + WebSocket"]
    PG[("Postgres")]
    Files[("Anexos em disco<br/>(Fase 6)")]

    Desktop --> Tail
    Browser --> Tail
    Tail --> Server
    Server --> PG
    Server --> Files
```

## Layout do repositório

```
kanb/
├── Cargo.toml               # workspace
├── crates/
│   ├── shared/              # tipos/DTOs compartilhados (serde)
│   └── server/              # servidor axum + sqlx
│       ├── migrations/      # migrações SQL versionadas
│       └── src/
│           ├── main.rs
│           ├── config.rs
│           ├── state.rs
│           ├── error.rs
│           ├── auth.rs
│           └── routes/
├── frontend/                # SPA + Tauri (Fase 2+)
└── docs/
```

## Stack

| Camada | Escolha |
|---|---|
| HTTP/API | `axum` + `tokio` |
| Acesso a dados | `sqlx` (Postgres, queries em runtime) |
| Migrações | `sqlx migrate` |
| Realtime | WebSocket (`axum::extract::ws`) — Fase 3 |
| Serialização | `serde` / `serde_json` |
| IDs | `uuid` v4 |
| Datas | `chrono` (`timestamptz`, `date`) |
| Logs | `tracing` + `tracing-subscriber` |

**Nota sobre `sqlx`:** usamos queries em **runtime** (`query_as` + `#[derive(FromRow)]`)
em vez do macro `query!`. Isso mantém o build independente de um banco ativo no
momento da compilação. Se quiser a verificação em tempo de compilação depois, é só
trocar para o macro com `DATABASE_URL`/`.sqlx` preparado.

## Modelo de dados

```mermaid
erDiagram
    PROJECT ||--o{ SECTION : contem
    PROJECT ||--o{ TASK : contem
    SECTION ||--o{ TASK : agrupa
    TASK ||--o{ TASK : subtask_de
```

Fase 0 cria `projects`, `sections`, `tasks`. Tabelas de etiquetas, comentários,
checklist e anexos entram nas fases seguintes (migrações incrementais).

### Ordenação (fractional indexing)

`projects.position`, `sections.position` e `tasks.position` são `double precision`.
Para inserir entre dois itens, usa-se a **média** das posições vizinhas. O
`Reorder` recalcula apenas o item movido, evitando renumerar a lista inteira.

> Em caso de esgotamento de precisão (muitas inserções no mesmo ponto), uma
> rotina de rebalanceamento periódica pode redistribuir as posições (1.0, 2.0, ...).

### Campos de task

- `title`, `notes` (markdown), `completed`, `priority` (`smallint`)
- `due_date` (`date`, opcional)
- `section_id` (coluna atual; `NULL` = backlog/inbox)
- `parent_id` (subtarefa)

## API (Fase 0)

| Método | Rota | Descrição |
|---|---|---|
| GET | `/health` | status do processo + conectividade com o banco |
| GET | `/api/v1/projects` | lista projetos (ordenados por `position`) |
| POST | `/api/v1/projects` | cria projeto |

Rotas sob `/api/v1` ficam atrás do **guard de token** quando `APP_TOKEN` está definido.

## Segurança

- Sem login. O controle de acesso é feito pelas **ACLs do Tailscale**.
- **Trava barata:** `APP_TOKEN` opcional. Se definido, toda rota `/api/v1` exige
  `Authorization: Bearer <token>` ou `X-App-Token: <token>`. Serve para evitar
  sustos caso algo seja exposto por engano.
- **Bind:** por padrão `127.0.0.1:8080`. Para acessar pelo tailnet, exponha via
  `tailscale serve` (recomendado, ganha HTTPS automático) em vez de bindar em
  `0.0.0.0`.

## Convenções

- Erros da API respondem JSON `{ "error": "<mensagem>" }` com o status HTTP adequado.
- Timestamps em UTC (`timestamptz`), serializados em ISO-8601 pelo `chrono`.
- Entidades têm `id`, `created_at`, `updated_at`; `updated_at` é atualizado na aplicação.
- Nomes de tabelas/colunas em `snake_case`; DTOs em `PascalCase`.

## Operação (fases finais)

- **Serviço:** `systemd` unit para `kanb-server`.
- **Backups:** `pg_dump` agendado; anexos (quando existirem) copiados à parte.
- **Acesso externo:** `tailscale serve --bg https / http://127.0.0.1:8080`.
