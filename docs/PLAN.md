# kanb — Plano do projeto

Gerenciador de tarefas estilo **Asana/Kanban**, rodando **localmente** na sua máquina
e acessível **de fora via Tailscale**. Single-user: sem usuários e sem autenticação
no sentido de login.

## Visão

Ter um quadro de tarefas rápido e pessoal, com a flexibilidade de um Kanban (colunas,
drag & drop) e o poder de um Asana (subtarefas, etiquetas, prazos, múltiplas visões),
hospedado na sua máquina e acessível pelo tailnet de qualquer dispositivo.

## Decisões já tomadas

| Tema | Decisão |
|---|---|
| Backend | Rust (`axum` + `tokio`), PostgreSQL |
| Acesso | Somente via Tailscale (nada exposto na internet pública) |
| Usuários/auth | **Não** há login. Segurança delegada às ACLs do Tailscale + um token de serviço opcional |
| Cliente | Servidor serve a API **e** o SPA; o mesmo SPA é empacotado no Tauri (desktop/mobile) |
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

### Fase 0 — Esqueleto (em andamento)
- Workspace Cargo (`crates/shared` + `crates/server`)
- Conexão com Postgres via `sqlx`, migrações versionadas
- Servidor `axum` com `/health` e um corte vertical de `projects` (listar/criar)
- Guard opcional por token (`APP_TOKEN`)
- Config via variáveis de ambiente (`.env`)

### Fase 1 — Núcleo de domínio
- CRUD de **projeto**, **seção** e **task**
- Reordenação com *fractional indexing* (sem renumerar tudo)
- Mover task entre seções; concluir/reabrir; arquivar
- API REST `/api/v1`

### Fase 2 — Board no front
- SPA (framework a definir) consumindo a API
- Board Kanban com **drag & drop** e colunas/seções

### Fase 3 — Tempo real + empacotamento
- Atualização ao vivo via **WebSocket** (multi-dispositivo)
- Empacotar o SPA no **Tauri**
- Expor via **Tailscale** (`tailscale serve` → HTTPS + MagicDNS)

### Fase 4 — Produtividade
- Subtarefas, **comentários**, **checklist**
- **Etiquetas**, filtros e **busca** (Postgres `tsvector`/`pg_trgm`)
- Histórico/atividade por task

### Fase 5 — Operação
- `systemd` unit para o servidor
- Backups agendados (`pg_dump` + futuros anexos)
- Observabilidade/limpeza

### Fase 6 — Extras (⚠️ DEFERIDA — revisitar antes)
**Não implementar sem antes redefinir exatamente o que queremos.** Candidatos,
a serem reavaliados:
- Visões Lista / Calendário / Timeline (Gantt)
- Campos customizados (select, número, data, moeda)
- Anexos (imagem/documento) com preview
- Dependências entre tasks (bloqueia/bloqueado por)
- Tarefas recorrentes
- Lembretes/notificações
- Templates de projeto
- Import/export (JSON/CSV)
- Time tracking

## Perguntas abertas

1. **Framework do front** (React/Svelte/Vue) — decidir na Fase 2.
2. **Offline-first**: requisito ou "sempre online no tailnet" basta?
   (offline-first muda o design do cliente: fila de mutações, resolução de conflito)
3. **Multi-uso**: realmente só você, ou haverá 1–2 pessoas com atribuição real?
   Isso decide se criamos já uma tabela `person` e um "usuário atual" simples.
4. **Fase 6**: revisitar o escopo acima antes de qualquer implementação.

## Não-objetivos (por agora)

- multiusuário com permissões/perfis
- colaboração em tempo real estilo multiplayer com presença/cursores
- exposição pública na internet (fora do tailnet)
