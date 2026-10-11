# kanb — Arquitetura e convenções

## Visão geral

```mermaid
flowchart LR
    Browser["Navegador<br/>(celular / outro PC)"]
    Desktop["App Tauri<br/>(shell + SPA)"]
    Tail["Tailscale<br/>MagicDNS + ACL + HTTPS"]
    Server["kanb-server<br/>axum"]
    SPA["SPA Svelte<br/>(dist estático)"]
    WS["WebSocket<br/>/api/v1/ws"]
    PG[("Postgres")]
    Files[("Anexos em disco<br/>(Fase 6)")]

    Browser --> Tail
    Desktop --> Tail
    Tail --> Server
    Server --> SPA
    Server --> WS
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
│           ├── ws.rs            # WebSocket de eventos (tempo real)
│           └── routes/
├── frontend/                # SPA Svelte 5 (+ Vite, TypeScript)
│   ├── src/
│   │   ├── App.svelte
│   │   └── lib/
│   │       ├── api.ts           # cliente HTTP da API
│   │       ├── store.svelte.ts  # estado global (runes)
│   │       ├── position.ts      # fractional indexing
│   │       ├── types.ts         # DTOs (espelham crates/shared)
│   │       └── components/      # Sidebar, Board, Column, TaskCard, TaskModal
│   └── src-tauri/           # app desktop (shell Tauri: abre o SPA do backend)
├── scripts/
│   ├── smoke.sh             # smoke test da API
│   ├── ws-check.mjs         # cliente WebSocket para inspecionar eventos
│   └── make-tauri-icons.py  # gera ícones placeholder do Tauri
├── shell.nix                # ambiente de build do Tauri (NixOS)
└── docs/
```

## Stack

| Camada | Escolha |
|---|---|
| HTTP/API | `axum` + `tokio` |
| Acesso a dados | `sqlx` (Postgres, queries em runtime) |
| Migrações | `sqlx migrate` |
| Realtime | WebSocket (`axum` + `tokio-tungstenite`) |
| Serialização | `serde` / `serde_json` |
| IDs | `uuid` v4 |
| Datas | `chrono` (`timestamptz`, `date`) |
| Logs | `tracing` + `tracing-subscriber` |
| Frontend | **Svelte 5** (+ Vite, TypeScript) |

## Frontend (Svelte)

Estado global em `store.svelte.ts` (runes) e acesso à API em `api.ts`.
Em desenvolvimento o Vite faz **proxy** de `/api` e `/health` para
`http://127.0.0.1:8787`, então o front usa caminhos relativos.

```mermaid
flowchart LR
    UI["Componentes Svelte"] --> Store["store.svelte.ts"]
    Store --> Api["api.ts"]
    Api --> Proxy["Vite proxy<br/>/api, /health"]
    Proxy --> Server["kanb-server :8787"]
```

- **Reordenação**: o drag & drop calcula a nova `position` (`positionBetween`)
  e envia via PATCH, movendo de seção quando necessário.
- **Calendário**: visão client-side que reusa as tarefas já carregadas
  (`store.tasks`) e posiciona por `due_date` (só tarefas com prazo). Sem endpoints
  novos; arrastar um card para um dia atualiza a `due_date` via o mesmo PATCH.
- **Token**: se o backend usar `APP_TOKEN`, defina `VITE_APP_TOKEN` (enviado como
  `Authorization: Bearer`) e, para o WebSocket, ele vai na query (`?token=`).

## Servir o SPA

O servidor serve o build do front, então basta um único processo para navegador e
celular:

- `GET /assets/{*path}` → arquivos de `frontend/dist/assets` (via `ServeDir`).
- Qualquer outra rota → `frontend/dist/index.html` com **status 200** (fallback do
  SPA para rotas do cliente).
- Rotas de `/api/v1` inexistentes respondem **JSON 404** (não caem no SPA).

O diretório é `STATIC_DIR` (ou `frontend/dist` se existir), canonicalizado no boot.

## Tempo real (WebSocket)

`GET /api/v1/ws` entrega um fluxo de `ChangeEvent` (JSON):

```json
{ "entity": "task", "action": "created", "project_id": "...", "id": "..." }
```

- Todo handler que cria/atualiza/remove publica no canal `broadcast` do `AppState`.
- O cliente (store Svelte) reconecta com backoff e, ao receber evento relevante ao
  projeto atual, recarrega o board (com *debounce* de 150 ms).
- Como o navegador não envia cabeçalhos no handshake, o token vai na query
  (`?token=`), validado no handler.

**Nota sobre `sqlx`:** usamos queries em **runtime** (`query_as` + `#[derive(FromRow)]`)
em vez do macro `query!`. Isso mantém o build independente de um banco ativo no
momento da compilação. Se quiser a verificação em tempo de compilação depois, é só
trocar para o macro com `DATABASE_URL`/`.sqlx` preparado.

## Modelo de dados

```mermaid
erDiagram
    PROJECT ||--o{ SECTION : contem
    PROJECT ||--o{ TASK : contem
    PROJECT ||--o{ LABEL : contem
    SECTION ||--o{ TASK : agrupa
    TASK ||--o{ COMMENT : tem
    TASK ||--o{ CHECKLIST_ITEM : tem
    TASK ||--o{ ACTIVITY : registra
    TASK }o--o{ LABEL : etiquetada
```

Migrações: `0001_init` (projects, sections, tasks), `0002_phase4` (labels,
task_labels, comments, checklist_items, activities + busca full-text em tasks),
`0003_recurrence` (recorrência) e `0004_remove_subtasks` (remove o campo de
subtarefa). Anexos entram na Fase 6.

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
- `recurrence_freq` (`daily`/`weekly`/`monthly`/`yearly`, opcional) e
  `recurrence_interval` ("a cada N", `>= 1`)

### Recorrência

Modelo **"avança ao concluir"**: `PATCH { "completed": true }` numa tarefa com
recorrência **não** fecha a tarefa — recalcula `due_date` para a próxima
ocorrência (`shared::next_occurrence`) e registra no histórico. Para encerrar,
remova a recorrência (`recurrence_freq: null`) e conclua.

Datas mensais/anuais são limitadas ao último dia do mês (ex.: 31/01 + 1 mês →
28/02). Sem seleção de dias da semana (BYDAY) por enquanto.

## API

Rotas sob `/api/v1` ficam atrás do **guard de token** quando `APP_TOKEN` está definido.
Erros respondem JSON `{ "error": "<mensagem>" }` (o `error.rs` mapeia violação de FK → 400
e unicidade → 409).

| Método | Rota | Descrição |
|---|---|---|
| GET | `/health` | status do processo + conectividade com o banco |
| GET | `/api/v1/projects` | lista projetos ativos (ordem por `position`) |
| POST | `/api/v1/projects` | cria projeto |
| GET | `/api/v1/projects/{id}` | busca projeto (inclui arquivados) |
| PATCH | `/api/v1/projects/{id}` | atualiza (`name`, `description`, `archived`, `position`) |
| DELETE | `/api/v1/projects/{id}` | remove projeto (cascata) |
| GET | `/api/v1/projects/{id}/sections` | lista seções |
| POST | `/api/v1/projects/{id}/sections` | cria seção |
| PATCH | `/api/v1/sections/{id}` | atualiza seção (`name`, `position`) |
| DELETE | `/api/v1/sections/{id}` | remove seção (tarefas ficam sem seção) |
| GET | `/api/v1/projects/{id}/tasks` | lista tarefas (seções primeiro, então `position`) |
| POST | `/api/v1/projects/{id}/tasks` | cria tarefa |
| GET | `/api/v1/tasks/{id}` | busca tarefa |
| PATCH | `/api/v1/tasks/{id}` | atualiza / move de seção / conclui |
| DELETE | `/api/v1/tasks/{id}` | remove tarefa (cascata em comentários/checklist/histórico) |
| GET/POST | `/api/v1/projects/{id}/labels` | lista/cria etiquetas |
| PATCH/DELETE | `/api/v1/labels/{id}` | atualiza/remove etiqueta |
| GET | `/api/v1/projects/{id}/task-labels` | associações tarefa ↔ etiqueta |
| PUT/DELETE | `/api/v1/tasks/{t}/labels/{l}` | aplica/remove etiqueta da tarefa |
| GET/POST | `/api/v1/tasks/{id}/comments` | lista/cria comentários |
| PATCH/DELETE | `/api/v1/comments/{id}` | edita/remove comentário |
| GET/POST | `/api/v1/tasks/{id}/checklist` | lista/cria itens de checklist |
| GET | `/api/v1/projects/{id}/checklist-items` | itens de checklist do projeto (progresso nos cards) |
| PATCH/DELETE | `/api/v1/checklist/{id}` | atualiza/remove item |
| GET | `/api/v1/tasks/{id}/activities` | histórico da tarefa |

### Busca e filtros

`GET /api/v1/projects/{id}/tasks` aceita query params:

| Param | Descrição |
|---|---|
| `q` | full-text (`websearch_to_tsquery('portuguese')`) + substring no título |
| `priority` | prioridade (0–3) |
| `label_id` | tarefas com a etiqueta |
| `completed` | `true`/`false` |

### Reordenação na prática

Sem `position` no POST, o item vai para o fim do escopo (projeto, ou seção da tarefa).
Para reordenar, o cliente calcula a `position` (média entre os vizinhos) e envia via PATCH.
Ex.: mover uma tarefa para o topo de uma seção → `position = min(vizinhos) - 1`.

### PATCH parcial

Campos ausentes são mantidos. Para **limpar** um campo nulável de tarefa
(`due_date`, `section_id`, `recurrence_freq`), envie `null`
explicitamente — tratado por `shared::double_option`.

Com recorrência definida, `completed: true` **avança** a `due_date` em vez de
fechar a tarefa (ver *Recorrência* em Modelo de dados).

## Segurança

- Sem login. O controle de acesso é feito pelas **ACLs do Tailscale**.
- **Trava barata:** `APP_TOKEN` opcional. Se definido, toda rota `/api/v1` exige
  `Authorization: Bearer <token>` ou `X-App-Token: <token>`. Serve para evitar
  sustos caso algo seja exposto por engano.
- **Bind:** por padrão `127.0.0.1:8787`. Para acessar pelo tailnet, exponha via
  `tailscale serve` (recomendado, ganha HTTPS automático) em vez de bindar em
  `0.0.0.0`.

## Configuração (ambiente)

| Variável | Padrão | Descrição |
|---|---|---|
| `DATABASE_URL` | — | conexão do Postgres (obrigatória) |
| `BIND_ADDR` | `127.0.0.1:8787` | endereço de escuta |
| `APP_TOKEN` | — | se definido, protege `/api/v1` e o `/ws` |
| `STATIC_DIR` | `frontend/dist` | diretório do SPA compilado |
| `PUBLIC_URL` | — | apenas para logar a URL de acesso (ex.: Tailscale) |
| `RUST_LOG` | `kanb_server=debug,...` | nível de log |
| `VITE_API_BASE` (front) | `/api/v1` | base da API |
| `VITE_APP_TOKEN` (front) | — | enviado como `Bearer` e `?token=` |

## Convenções

- Erros da API respondem JSON `{ "error": "<mensagem>" }` com o status HTTP adequado.
- Timestamps em UTC (`timestamptz`), serializados em ISO-8601 pelo `chrono`.
- Entidades têm `id`, `created_at`, `updated_at`; `updated_at` é atualizado na aplicação.
- Nomes de tabelas/colunas em `snake_case`; DTOs em `PascalCase`.

## Operação

- **Serviço:** unidades de **usuário** do systemd em `deploy/` (`kanb-server.service`,
  `kanb-backup.{service,timer}`, `kanb-maintenance.{service,timer}`).
  Instruções em [`deploy/README.md`](../deploy/README.md).
- **Encerramento:** o servidor trata SIGINT/SIGTERM (parada graciosa do axum).
- **Backups:** `scripts/backup.sh` (`pg_dump` custom + rotação em `backups/`).
  Anexos (quando existirem, Fase 6) devem ser copiados à parte.
- **Manutenção:** `scripts/maintenance.sh` (`VACUUM ANALYZE` + poda de `activities`).
- **Logs:** `journalctl --user -u kanb-server -f`.
- **Acesso externo:** `tailscale serve --bg https / http://127.0.0.1:8787`.
