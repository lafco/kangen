# Módulo RPG (perfil `dnd`)

Documento de arquitetura da extração do vertical do RPG para o repo
[`kangen-rpg`](https://github.com/lafco/kangen-rpg), mantendo o acesso pelo
kangen exatamente como hoje.

## Objetivo

O perfil `dnd` (campanhas, ficha, Mesa, bestiário, combate) evolui no repo
`kangen-rpg`. O kangen continua sendo a porta de entrada: mesmo binário, mesma
SPA, mesmo banco, mesmo deploy. Nada muda para o usuário.

## Decisão

Repo separado, build e runtime compartilhados:

- `kangen-rpg` consome a infraestrutura e os tipos do kangen (`kangen-core` e
  `kangen-shared`) e o núcleo de UI/estado do front (`@kangen/core`).
- O kangen consome o `kangen-rpg` como submodule em `vendor/kangen-rpg`, monta
  as rotas no roteador e importa as views na SPA.

Isso dá evolução independente do vertical sem pagar o custo de um serviço
separado. Se no futuro o RPG precisar de deploy próprio, a fronteira do
contrato permite promover para processo/banco separado (fase posterior, fora
deste plano).

## Linha de corte

### Núcleo (fica no kangen)

- Projetos e campanhas como entidade base: `projects` (com `profile`), seções.
- Cards: `tasks`, `categories`, `task_categories`, `checklist_items`,
  `comments`.
- Agenda: `ics`, recorrência, datas.
- `journal` (diário e sessões; o RPG usa sessões, mas o modelo é compartilhado).
- `canvas`, `plantas`, `cultivos`, `uploads`.
- Auth (`APP_TOKEN`), WebSocket, eventos de mudança.

### RPG (vai para `kangen-rpg`)

- Catálogos: `dnd_classes`, `dnd_species`, `dnd_backgrounds`, `dnd_feats`,
  `dnd_items`.
- Fichas e criaturas: `characters`, `character_entries`, `npc_sheets`,
  `npc_sheet_spells`.
- Bestiário e magias: `monsters`, `monster_spells`, `spells`.
- Combate e loot: `combats`, `combatants`, `encounter_monsters`, `loot_items`.
- Tradução (`translate.rs`, `translation` dos catálogos).
- Frontend: componentes e libs do perfil `dnd` (CharacterModal, NpcSheet, Mesa,
  CombatPanel, Bestiary, Cards/Modais de catálogo, `sheet/*`, `dnd.ts`,
  `classes.ts`, `species.ts`, `feats.ts`, `spells.ts`, `items.ts`,
  `backgrounds.ts`, `bestiary.ts`, `combat.ts`, `npc.ts`, `mesa.ts`).

## Contrato

Dois artefatos atravessam a fronteira. Tudo que só um lado usa fica do lado
dele.

### `kangen-core` + `kangen-shared` (crates Rust)

- `kangen-shared`: tipos de domínio e eventos (`Project`, `Task`,
  `ChangeEvent`, combat). Não depende de axum/tokio.
- `kangen-core`: infraestrutura de handler que os dois lados precisam —
  `AppState`, `AppError`, `Config`/`TranslateConfig` e os helpers de banco
  (`ensure_project`, `project_of_task`, `push_translation`, ...).

Regra: nada de regra de negócio de um vertical. `kangen-rpg` depende dos dois
por path; o `kangen-server` também.

### `@kangen/core` (pacote npm)

Superfície que os componentes do RPG importam hoje de `frontend/src/lib`:

- `store` (estado e ações de núcleo),
- `api` (cliente HTTP),
- `types` (tipos de núcleo),
- primitivos de UI: `Icon`, `Select`, `FuzzySelect`, `FuzzyField`, `NumberField`,
  `DateField`, `Portrait`, `ImageCropper`, `NoteEditor`, `TaskCard`,
- utilitários: `actions`, `escape`, `fuzzy`, `content`, `noteTokens`.

## Mecânica de acoplagem

- **Submodule**: `vendor/kangen-rpg` aponta para este repo.
- **Build**: `scripts/build.sh` faz `git submodule update --init --recursive`
  antes do `npm run build` e do `cargo build`. O `scripts/update-all.sh`
  aproveita o mesmo caminho.
- **Cargo**: `vendor/kangen-rpg` é um workspace próprio, excluído do workspace
  do kangen (`exclude`). O `kangen-server` depende do crate `api/` por path
  (`../../vendor/kangen-rpg/api`), e o `api/` depende de `kangen-core` e
  `kangen-shared` por path relativo (`../../../crates/...`). O `Cargo.lock` do
  kangen resolve tudo junto.
- **Rotas**: `kangen-server` faz `.merge(kangen_rpg::router())` no router de
  `/api/v1`, antes do fallback e do guard de auth, então o `APP_TOKEN` e o body
  limit valem para as rotas do RPG.
- **Migrações**: por ora o histórico continua em `crates/server/migrations`
  (as tabelas do RPG têm FKs para `projects`/`tasks`, então separar o passado é
  caro). O schema `rpg` + `rpg._sqlx_migrations` para migrações futuras é a
  fase 1b.
- **Frontend**: o Vite continua com um build só. `frontend/vite.config.ts`
  resolve `vendor/kangen-rpg/web/src` como fonte; o kangen importa as views do
  perfil `dnd` de `@kangen/rpg`.

## Fases

1. **Contrato e esqueleto** (feito): branch `feat/extrair-rpg`,
   `docs/RPG-MODULE.md`, repo `kangen-rpg` com `api/` e `web/`.
2. **Backend** (feito): 14 módulos de rota + tradução movidos para `api/`,
   `kangen-core` extraído, `kangen-server` faz `merge(kangen_rpg::router())`.
   Rotas verificadas (núcleo e RPG respondendo 200).
2b. **Migrações do RPG** (pendente): schema `rpg` + `rpg._sqlx_migrations` e
   `kangen_rpg::migrate(&pool)` no boot, para as migrações *futuras*.
3. **Frontend**: criar `@kangen/core`, mover o vertical para `web/`, importar
   as views no kangen, build único.
4. **Acoplagem**: submodule, ajuste de build/deploy, README.
5. **Endurecer**: versionar contrato/core, CI nos dois repos.

## Pontos de atenção

- **`store` monolítico** (~4.1k linhas): hoje mistura núcleo e RPG. A fase 3
  precisa partir as ações do perfil `dnd` para um store do `@kangen/rpg`, sem
  quebrar o `store` de núcleo.
- **`journal` compartilhado**: sessões de campanha vivem em tabela de núcleo.
  Na fase 1, o RPG lê via contrato; não mover a tabela.
- **`TaskCard` compartilhado**: a Mesa usa o card de núcleo. Fica no
  `@kangen/core`, não no pacote do RPG.
- **Migrações**: o histórico antigo fica no kangen; a numeração própria e o
  schema `rpg` (`rpg._sqlx_migrations`) valem para as migrações futuras (fase
  1b), sem tentar reescrever o passado.
- **Deploy**: continua um só (`scripts/update-all.sh`). Não muda o caminho de
  publicação para navegador, Tailscale, desktop, Android ou PWA.
