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
- Frontend (telas): CharacterModal, CharacterEntryGroup, EquipmentChips,
  NpcSheet, Mesa, CombatPanel, CombatStrip, Bestiary, MonsterModal, SpellModal,
  Spells, ClassModal, SpeciesModal, BackgroundModal, FeatModal, ItemModal,
  Items, SessionBlock, SessionPicker, `sheet/*` e `autofill.ts`.
- Ficam no `@kangen/core` (usados por UI de núcleo): os helpers de domínio
  `dnd.ts`, `classes.ts`, `species.ts`, `feats.ts`, `spells.ts`, `items.ts`,
  `backgrounds.ts`, `bestiary.ts`, `combat.ts`, `npc.ts`, `mesa.ts`, os cards
  `ClassCard`/`SpeciesCard`/`BackgroundCard`/`FeatCard` e `ItemChips`
  (consumidos por `Column`/`TaskModal`). `TaskCard` também é núcleo.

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

- **Submodule**: `vendor/kangen-rpg` aponta para `lafco/kangen-rpg` (privado).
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
- **Migrações**: o histórico antigo continua em `crates/server/migrations`
  (as tabelas do RPG têm FKs para `projects`/`tasks`). Migrações novas do RPG
  vivem em `vendor/kangen-rpg/api/migrations` e são aplicadas por
  `kangen_rpg::migrate` no boot, com schema `rpg` e `rpg._sqlx_migrations`.
- **Frontend**: enquanto a fase 2 não vira pacote npm, `frontend/vite.config.ts`
  e `frontend/tsconfig.json` definem os aliases `@kangen/core`
  (`frontend/src/lib`) e `@kangen/rpg` (`vendor/kangen-rpg/web/src/lib`).
  `App`/`MobileApp`/`Mesa` importam as telas do RPG do pacote; o resto do
  núcleo não depende do RPG. Os testes do pacote entram no `vitest` por
  `../vendor/kangen-rpg/web/src/**/*.test.ts`.

## Fases

1. **Contrato e esqueleto** (feito): branch `feat/extrair-rpg`,
   `docs/RPG-MODULE.md`, repo `kangen-rpg` com `api/` e `web/`.
2. **Backend** (feito): 14 módulos de rota + tradução movidos para `api/`,
   `kangen-core` extraído, `kangen-server` faz `merge(kangen_rpg::router())`.
   Rotas verificadas (núcleo e RPG respondendo 200).
2b. **Migrações do RPG** (feito): `vendor/kangen-rpg/api/migrations`,
   schema `rpg` + `rpg._sqlx_migrations`, aplicadas por
   `kangen_rpg::migrate(&pool)` no boot. O histórico antigo não foi reescrito.
3. **Frontend** (feito): aliases `@kangen/core`/`@kangen/rpg`; ficha + Mesa +
   modais de catálogo + bestiário + combate + NPC + sessões movidos para
   `web/`, com `App`/`MobileApp` importando do pacote. Build, 160 testes e
   `svelte-check` verdes. O `store` fica no núcleo (decisão A, abaixo).
4. **Acoplagem** (feito): submodule `lafco/kangen-rpg` (privado) em
   `vendor/kangen-rpg`; `scripts/build.sh` atualiza o submodule; README e
   `.gitmodules` versionados.
5. **Endurecer** (feito): guard de versão (o workspace do RPG exige
   `kangen-core`/`kangen-shared` 0.1; o `kangen-server` exige `kangen-rpg` 0.1),
   `scripts/check.sh` e CI nos dois repos. O CI do kangen precisa do secret
   `KANGEN_RPG_TOKEN`; o do RPG, de `KANGEN_TOKEN`.

## Pontos de atenção

- **Frontend entrelaçado**: `Journal`, `Column`, `NoteEmbed`, `CommandPalette`
  e `TaskModal` consomem os helpers de domínio do RPG. Por isso eles ficam no
  `@kangen/core`; só as telas vão para o `@kangen/rpg`.
- **`store` fica no núcleo (decisão A)**: catálogos, sessões e fichas são
  lidos por `Column`, `Journal`, `NoteEmbed`, `CommandPalette`, `TaskModal` e
  `TaskCard`. Por isso o `store` permanece em `@kangen/core` como camada de
  estado compartilhada; o `@kangen/rpg` fica com telas, ficha e backend.
  Dividir `coreStore`/`rpgStore` faria o núcleo depender do RPG para estado.
- **`journal` compartilhado**: sessões de campanha vivem em tabela de núcleo.
  Na fase 1, o RPG lê via contrato; não mover a tabela.
- **`TaskCard` compartilhado**: a Mesa usa o card de núcleo. Fica no
  `@kangen/core`, não no pacote do RPG.
- **Migrações**: o histórico antigo fica no kangen; migrações novas do RPG vão
  em `vendor/kangen-rpg/api/migrations` e são aplicadas em
  `rpg._sqlx_migrations`, sem reescrever o passado.
- **Deploy**: continua um só (`scripts/update-all.sh`). Não muda o caminho de
  publicação para navegador, Tailscale, desktop, Android ou PWA.
