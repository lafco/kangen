# kanb — Plano do projeto

Gerenciador de tarefas estilo **Asana/Kanban**, rodando **localmente** na sua máquina
e acessível **de fora via Tailscale**. Single-user: sem usuários e sem autenticação
no sentido de login.

## Visão

Ter um quadro de tarefas rápido e pessoal, com a flexibilidade de um Kanban (colunas,
drag & drop) e o poder de um Asana (etiquetas, prazos, múltiplas visões),
hospedado na sua máquina e acessível pelo tailnet de qualquer dispositivo.

## Decisões já tomadas

| Tema | Decisão |
|---|---|
| Backend | Rust (`axum` + `tokio`), PostgreSQL |
| Acesso | Somente via Tailscale (nada exposto na internet pública) |
| Usuários/auth | **Não** há login. Segurança delegada às ACLs do Tailscale + um token de serviço opcional |
| Cliente | Servidor serve a API **e** o SPA; o mesmo SPA é empacotado no Tauri (desktop/mobile) |
| Frontend | **Svelte** |
| Uso | **Single-user** (uma pessoa) |
| Ambiente de dev | Postgres **local** (Docker não está disponível nesta máquina); `docker-compose.yml` disponível como opção |

## Leitura da arquitetura (ponto importante)

Tauri é um shell de **app nativo** — ele não torna o app "acessível pela web".
Por isso o desenho escolhido desacopla as duas coisas:

- **Servidor Rust** entrega a API e, opcionalmente, os arquivos estáticos do SPA.
- **Cliente**: navegador (celular/outro PC) acessa o SPA servido; e o **Tauri**
  empacota o *mesmo* SPA numa janela nativa onde se quer o "app de verdade".

Assim você não fica preso a uma escolha: abre no celular pelo navegador ou instala
o app nativo, e ambos conversam com o mesmo backend.

## Escopo por fase

### Fase 0 — Esqueleto (concluída)
- Workspace Cargo (`crates/shared` + `crates/server`)
- Conexão com Postgres via `sqlx`, migrações versionadas
- Servidor `axum` com `/health` e um corte vertical de `projects` (listar/criar)
- Guard opcional por token (`APP_TOKEN`)
- Config via variáveis de ambiente (`.env`)

### Fase 1 — Núcleo de domínio (concluída)
- CRUD de **projeto**, **seção** e **task** (rotas abaixo)
- Reordenação com *fractional indexing* (o cliente envia a nova `position`)
- Mover task entre seções; concluir/reabrir; arquivar/desarquivar
- Limpeza de campos nuláveis via `null` no PATCH
- API REST `/api/v1` (ver `docs/ARCHITECTURE.md`)
- Smoke test: `scripts/smoke.sh`

### Fase 2 — Board no front (Svelte) (concluída)
- SPA em **Svelte 5** (+ Vite, TypeScript) em `frontend/`
- Board Kanban com **drag & drop** (nativo, sem dependência) e colunas/seções
- CRUD na UI: criar/remover projeto e seção, criar/editar/remover tarefa,
  concluir/reabrir, prioridade, vencimento, mover entre seções
- Dev server com proxy para o backend; `npm run build` gera `frontend/dist`

### Fase 3 — Tempo real + empacotamento (concluída)
- Servir o SPA compilado (`frontend/dist`) pelo próprio `axum` ✅
- Atualização ao vivo via **WebSocket** (multi-dispositivo) ✅
- Expor via **Tailscale** (`tailscale serve` → HTTPS + MagicDNS) ✅ (documentado)
- Empacotar o SPA no **Tauri** ✅ — shell em `frontend/src-tauri` (compila via
  `nix-shell`; `KANB_URL` escolhe o endereço do front)

### Fase 4 — Produtividade (concluída)
- **Etiquetas** por projeto (com cor), aplicáveis às tarefas (+ filtro)
- **Comentários** por tarefa
- **Checklist** por tarefa (com posição/`done`)
- **Busca** full-text (`tsvector`, português) + **filtros** (prioridade, etiqueta, conclusão)
- **Histórico/atividade** por tarefa (criada, alterada: concluída/reaberta/movida/…)

### Fase 5 — Operação (concluída)
- Encerramento gracioso no servidor (SIGINT/SIGTERM)
- `systemd` (unidades de usuário) em `deploy/`: `kanb-server` + timers de backup/manutenção
- **Backups** agendados (`pg_dump` com rotação): `scripts/backup.sh`
- **Manutenção/limpeza:** `scripts/maintenance.sh` (`VACUUM ANALYZE` + poda de histórico)
- Logs via `journalctl --user -u kanb-server`

### Fase 6 — Extras (em andamento — escopo definido sob demanda)
- Catálogo de recursos (Asana × kanb): [`docs/FEATURES.md`](FEATURES.md)
- Decisões e priorização: [`docs/PHASE6.md`](PHASE6.md)

Nada entra sem escolha explícita.

**Feito:**
- **Tarefas recorrentes** (modelo "avança ao concluir"):
  `daily` / `weekly` / `monthly` / `yearly`, com intervalo ("a cada N")
- **Visão Calendário** (por `due_date`): reusa os mesmos cards do board; só
  aparecem tarefas com vencimento; arrastar um card para um dia muda a `due_date`

**Ainda em aberto:**
- Visões Lista / Timeline (Gantt)
- Campos customizados (select, número, data, moeda)
- Anexos (imagem/documento) com preview
- Dependências entre tasks (bloqueia/bloqueado por)
- Lembretes/notificações
- Templates de projeto
- Import/export (JSON/CSV)
- Time tracking

## Perguntas abertas

1. **Offline-first**: requisito ou "sempre online no tailnet" basta?
   (offline-first muda o design do cliente: fila de mutações, resolução de conflito)
2. **Fase 6**: revisitar o escopo acima antes de qualquer implementação.

## Não-objetivos (por agora)

- multiusuário com permissões/perfis
- colaboração em tempo real estilo multiplayer com presença/cursores
- exposição pública na internet (fora do tailnet)
