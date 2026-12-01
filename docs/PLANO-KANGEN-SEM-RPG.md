# Plano: kangen sem RPG + instaladores Linux/Windows

Metadados: branch `feat/kangen-sem-rpg` (worktree `/home/lafco/Projects/kangen-sem-rpg`),
base `92c8e5b` (ponta de `feat/extrair-rpg`). O checkout principal
`/home/lafco/Projects/kangen` fica livre para a sessão que constrói o produto RPG.

## Decisões fechadas

1. O RPG sai do kangen por completo, sem perfil residual: nada de `dnd`, Mesa,
   bestiário, ficha, encontro, combate, campanha ou `@` de catálogo na SPA. O
   vertical vira produto separado, em repo próprio, sem vínculo de código com o
   kangen.
2. O kangen que fica é o planejador: Agenda, Board/projetos, Notas, Canvas,
   Plantas, ICS, `/baixar`.
3. Instalador desta rodada: `zip` no Windows e `tar.gz` + `install.sh` no Linux.
   Instalador com UI (Inno/NSIS/.deb/AppImage) fica para depois.
4. As tabelas `dnd_*` continuam no schema e os dados de RPG continuam no banco.
   Nada é dropado nesta rodada. Só depois de provar que o produto RPG lê os
   mesmos dados é que se decide a limpeza (fora deste plano).

Não há migração de banco a fazer: o kangen já roda em SQLite
(`crates/server/migrations-sqlite/0001_init.sql`), com o arquivo em
`${XDG_DATA_HOME:-~/.local/share}/kangen/kangen.db`.

## Fase 0 - Congelar o RPG antes de cortar

Objetivo: nenhum arquivo, dado ou script do RPG se perde quando sair do kangen.

1. Bundle do submodule, fora do kangen:

   ```sh
   git -C vendor/hrpg bundle create ~/hrpg-$(git -C vendor/hrpg rev-parse --short HEAD).bundle --all
   git -C vendor/hrpg rev-parse HEAD > ~/hrpg-HEAD.txt
   ```

2. Copiar para `~/kangen-rpg-handoff/` (fora do repo), com `sha256sum`:

   - `crates/server/seed/catalogo.sql` (3,8 MB)
   - `crates/shared/src/combat.rs` e os tipos `Dnd*`/`Combat*`/`Npc*`/`Loot*` de
     `crates/shared/src/lib.rs` (linhas ~647 a ~1070 e ~2370 em diante)
   - `frontend/src/lib/`: `dnd.ts`, `mesa.ts`, `bestiary.ts`, `classes.ts`,
     `classes.test.ts`, `species.ts`, `backgrounds.ts`, `feats.ts`, `items.ts`,
     `spells.ts`, `combat.ts`, `npc.ts`
   - `scripts/`: `dnd5e.py`, `import-*.py` (19 arquivos), `translate-*.py`,
     `rpg-smoke.sh`, `make-tauri-icons.py`
   - `tools/`: `rpg-flow.py`, `export-acervo.py`
   - `docs/`: `RPG-MODULE.md`, `FICHA.md`, `SELF-HOST.md`
   - `acervo/` (dados exportados de sessões/notas)
   - `deploy/kangen-hrpg.service`

3. Fotografar o banco de produção, para comparar depois:

   ```sh
   sqlite3 ~/.local/share/kangen/kangen.db \
     "SELECT 'dnd_classes',COUNT(*) FROM dnd_classes UNION ALL
      SELECT 'dnd_monsters',COUNT(*) FROM dnd_monsters UNION ALL
      SELECT 'dnd_spells',COUNT(*) FROM dnd_spells UNION ALL
      SELECT 'dnd_items',COUNT(*) FROM dnd_items UNION ALL
      SELECT 'characters',COUNT(*) FROM characters UNION ALL
      SELECT 'combats',COUNT(*) FROM combats UNION ALL
      SELECT 'npcs',COUNT(*) FROM npcs;" > ~/kangen-rpg-handoff/contagem-antes.txt
   ```

   Repetir com `CONTAGEM=$(mktemp)` e um `diff` no fim da fase 2 do plano.

Pronto quando: bundle + cópia + contagem existem e o `sha256sum -c` passa.

## Fase 1 - Backend sem `hrpg`

O acoplamento de Rust é pequeno e cirúrgico.

| Arquivo | Ação |
|---|---|
| `crates/server/Cargo.toml:17` | remover `hrpg = { path = "../../vendor/hrpg/api" }` |
| `crates/server/src/routes/mod.rs:186-187` | remover o bloco `// Vertical do RPG` e `.merge(hrpg::router())` |
| `crates/server/src/main.rs:8` | remover `mod seed;` |
| `crates/server/src/main.rs:116` | remover a chamada `seed::aplicar_se_preciso(&pool)` e o `.context` dela |
| `crates/server/src/seed.rs` + `crates/server/seed/` | apagar (3,8 MB de catálogo) |
| `crates/core/src/config.rs` | remover `AppMode` (`Full`/`Hrpg`), `KANGEN_MODE`, `TranslateConfig`/`TRANSLATE_*` e o campo `mode`; manter `mode` fixo em `full` na resposta `/api/v1/config` por compatibilidade da SPA |
| `crates/shared/src/combat.rs` | apagar (1088 linhas, só RPG) |
| `crates/shared/src/lib.rs` | remover `EncounterMonster*`, `Loot*`, `Combat*`, `Combatant*`, `CombatCondition`, `NpcSheet`, `Dnd*` (~700 linhas). Manter `Task`, `Project`, `JournalLink` com os campos atuais: as colunas continuam no banco e remover campo de struct só criaria divergência |
| `crates/server/src/routes/journal.rs` | **não mexer**. Os `LEFT JOIN` em `dnd_*` (linhas 284+ e 372+) continuam funcionando com as tabelas vazias ou cheias |
| `Cargo.toml` (raiz) | remover `vendor/hrpg` do `exclude`; apagar `.gitmodules` e `git rm -r vendor/hrpg` |
| `crates/server/src/auth.rs`, `ws.rs`, `state.rs`, `error.rs` | sem mudança |

Pronto quando:

```sh
cargo check --workspace
cargo test --workspace
cargo build -p kangen-server --features embed    # com frontend/dist atual
```

passam num clone sem o submodule (`git submodule deinit --all && rm -rf vendor/hrpg`
num diretório de teste).

## Fase 2 - Frontend sem RPG

É a maior fatia, mas quase toda mecânica: ramos `profile === 'dnd'` que somem
com o `if` inteiro.

Apagar:

- `frontend/src/lib/`: `dnd.ts`, `mesa.ts`, `bestiary.ts`, `classes.ts`,
  `classes.test.ts`, `species.ts`, `backgrounds.ts`, `feats.ts`, `items.ts`,
  `spells.ts`, `combat.ts`, `npc.ts`
- `frontend/src/lib/components/`: `ClassCard.svelte`, `SpeciesCard.svelte`,
  `FeatCard.svelte`, `BackgroundCard.svelte` (e conferir `Portrait.svelte`,
  `ItemChips.svelte` - hoje só o RPG os usa)
- os 11 imports de `@hrpg/web/*` em `frontend/src/App.svelte` e o `NpcSheet` em
  `frontend/src/MobileApp.svelte`

Enxugar:

| Arquivo | Trabalho |
|---|---|
| `frontend/src/lib/types.ts` (1915 l.) | remover `Dnd*`, `Character*`, `Monster*`, `Spell*`, `Npc*`, `Combat*`, `Loot*`, `EncounterMonster*` (linhas ~819 a ~1200 e correlatos). `ProjectProfile` perde `'dnd'`. Manter `JournalLink` e os campos `*_id` de monstro/magia/item no vínculo de nota: o servidor continua devolvendo |
| `frontend/src/lib/api.ts` (433 l.) | remover ~200 linhas: `characters`, `characters/:id/entries`, `monsters`, `spells`, `items`, `classes`, `species`, `backgrounds`, `feats`, `combats`, `combatants`, `encounter-monsters`, `loot`, `npcs`, `translate` |
| `frontend/src/lib/store.svelte.ts` (4165 l.) | remover estado e ações da Mesa (linhas ~218-300) e do módulo Mesa/combate (~1067 a ~2403); remover `mode`/`hrpg`/`openMesa`/`campaigns`/`isMesaSection`/`npcsLinkedTo`; trocar os ~20 `if (profile === 'dnd')` pelo ramo positivo |
| `frontend/src/lib/noteTokens.ts` e `NoteEmbed.svelte` | manter o parser (notas antigas com `[[monstro:...]]` continuam legíveis). `NoteEmbed` perde só o ramo de render de catálogo; token sem destino vira texto simples |
| `App.svelte` | remover o ramo `store.showMesa`, os 10 modais de catálogo e o `CombatPanel` |
| `Sidebar.svelte`, `Shortcuts.svelte`, `TaskModal.svelte`, `Board.svelte`, `Column.svelte`, `TaskCard.svelte`, `ProjectContextMenu.svelte`, `Journal.svelte`, `MobileApp.svelte` | remover os ramos `'dnd'` / `show_catalogs` / `lean` / `rpg` (~40 pontos, todos condicionais) |
| `frontend/vite.config.ts` | remover os aliases `@kangen/core` (ou manter) e `@hrpg/web`; remover `'../vendor/hrpg/web/src/**/*.test.ts'` do `include` do vitest |
| `frontend/tsconfig.json` | remover path e include do `@hrpg/web` |

Pronto quando:

```sh
npm --prefix frontend run check     # svelte-check sem erros
npm --prefix frontend test          # vitest
npm --prefix frontend run build     # sem vendor/hrpg no disco
bash scripts/smoke.sh               # API sobe e responde
```

e a SPA abre em Agenda/Board/Notas/Canvas/Plantas sem nenhuma tela vazia nem
botão órfão.

## Fase 3 - Schema e dados (regra de ouro)

- `crates/server/migrations-sqlite/0001_init.sql` **não muda**. As 33 tabelas
  ficam, inclusive `dnd_*`, `characters`, `combats`, `npcs`, `loot_items`.
- `journal.rs` continua lendo `dnd_*` nos `LEFT JOIN`. Notas com vínculo a
  monstro/magia/item continuam abrindo (o vínculo aparece como texto).
- Nada de `DELETE`, `DROP` nem `VACUUM INTO` destrutivo nesta rodada.
- Fim da fase: repetir a contagem da Fase 0 e comparar com
  `contagem-antes.txt` - as 7 linhas têm de bater exatamente.
- Banco de produção intocado; testar sempre com `DATABASE_URL` temporário.

## Fase 4 - Portabilidade Windows

1. `crates/core/src/config.rs` `data_dir()`: hoje só entende `XDG_DATA_HOME` e
   `HOME`. Passar a aceitar, nesta ordem: `XDG_DATA_HOME`, `HOME`,
   `LOCALAPPDATA` (`%LOCALAPPDATA%\kangen`), `APPDATA`. Sem isso o primeiro run
   no Windows morre com "sem XDG_DATA_HOME nem HOME".
2. Console: manter o `.exe` como console nesta rodada (é onde o usuário vê log e
   erro). O atalho do zip roda com `-WindowStyle Hidden`, comportamento que já
   existe em `abrir_navegador()` (`cmd /C start`).
3. Testar no runner Windows: banco criado em `%LOCALAPPDATA%\kangen`, migração
   aplicada, upload de imagem em `media\`, `/health` e `/baixar`.
4. Backup: mover o `VACUUM INTO` para dentro do servidor (job diário em Rust,
   ~30 linhas, `BACKUP_DIR`/`KEEP` como hoje) resolve Linux e Windows sem
   depender de systemd nem de Task Scheduler. Alternativa mínima: documentar o
   comando `sqlite3` para Windows.

## Fase 5 - Empacotar (sem Rust nem Python na máquina de destino)

O binário Rust é autocontido: SPA embutida pela feature `embed`, SQLite compilado
junto (`libsqlite3-sys` com `cc`). Não é preciso Python em lugar nenhum;
PyInstaller não se aplica. Cross-compile de Linux para Windows existe
(`cargo-xwin`/mingw), mas o caminho barato é o runner `windows-latest`, que o
`app.yml` já usa.

### Windows - `kangen-<versao>-windows-x86_64.zip`

Conteúdo:

```
kangen.exe
kangen.bat            # @echo off + start /min kangen.exe
kangen.vbs            # alternativa sem janela de console
LEIA-ME.txt
```

`kangen.bat` roda `kangen.exe`; como o bind padrão é `127.0.0.1:8787` e o token
está vazio, o próprio binário abre o navegador. `LEIA-ME.txt` explica descompactar
em `%LOCALAPPDATA%\Programs\kangen`, criar atalho, onde ficam banco e imagens e
como usar `BIND_ADDR=0.0.0.0:8787 APP_TOKEN=...` para acessar do celular na
mesma rede.

### Linux - `kangen-<versao>-linux-x86_64.tar.gz`

```
kangen-linux-x86_64
install.sh
kangen.desktop
kangen-server.service   # unit systemd --user, copiada de deploy/
LEIA-ME.txt
```

`install.sh` (idempotente, sem sudo): copia o binário para `~/.local/bin`,
a unit para `~/.config/systemd/user`, o `.desktop` para
`~/.local/share/applications`, roda `daemon-reload` e `enable --now`. Aceita
`--no-service` para só instalar o binário.

Considerar target `-musl` se o glibc do `ubuntu-latest` incomodar em distros
antigas. Fica como follow-up junto com `.deb`/AppImage.

## Fase 6 - CI e release

Novo workflow `.github/workflows/planner.yml` (ou reescrever `app.yml`), matriz
`ubuntu-latest`/`windows-latest`/`macos-latest`, **sem** checkout de submodule e
**sem** `HRPG_TOKEN`:

1. `npm --prefix frontend ci && npm --prefix frontend run build`
2. `cargo build --release -p kangen-server --features embed` com `KANGEN_VERSION`
3. empacotar conforme Fase 5 e gerar `SHA256SUMS.txt`
4. publicar release `v*`

`scripts/check.sh` passa a rodar `cargo check --workspace`, `cargo test`, sem
`vendor/hrpg`, sem `rpg-smoke.sh`. `scripts/build.sh` perde o
`git submodule update`.

Distribuição: o repo é privado, então download de release exige login. Para
"instalar livremente" sem login, ou o repo de releases fica público, ou os
arquivos vão para o `/baixar` do servidor (`scripts/publish-binarios.sh` já faz
isso). Decidir antes de divulgar o link.

## Fase 7 - Tailscale fora dos defaults

- Servidor local já é `127.0.0.1`; LAN com `BIND_ADDR=0.0.0.0:8787` +
  `APP_TOKEN` já está documentado. Sem Tailscale.
- Remover a URL `https://daily.taildfed10.ts.net` dos defaults: workflow
  `windows-app.yml`, README e docs.
- `frontend/src-tauri` (app desktop + Android/iOS) é shell que aponta para um
  servidor. Decidir se fica no kangen (apontando para `127.0.0.1`) ou vai para o
  produto RPG. Fora do caminho crítico do instalador.
- README e `docs/` reescritos: `SELF-HOST.md` (é do RPG) sai para o outro repo;
  kangen ganha um "baixar e rodar" próprio.

## Inventário de arquivos por destino

| Destino | Conteúdo |
|---|---|
| Sai do kangen (Fase 0/1/2) | `vendor/hrpg`, `.gitmodules`, `crates/shared/src/combat.rs`, tipos `Dnd*` de `crates/shared/src/lib.rs`, `crates/server/seed/`, 11 libs e 4 componentes de front, `scripts/dnd5e.py`, `scripts/import-*.py`, `scripts/translate-*.py`, `scripts/rpg-smoke.sh`, `tools/rpg-flow.py`, `tools/export-acervo.py`, `docs/RPG-MODULE.md`, `docs/FICHA.md`, `docs/SELF-HOST.md`, `deploy/kangen-hrpg.service`, `acervo/` |
| Fica intacto | `crates/server/migrations-sqlite/`, `crates/server/src/routes/journal.rs`, `crates/server/src/{auth,ws,state,error}.rs`, `frontend/src/lib/components/{Board,Calendar,Canvas,Journal,Plantas,TaskCard,TaskModal,Sidebar,Settings,Shortcuts}.svelte`, `scripts/{build,update-all,backup,maintenance,smoke,publish-binarios}.sh`, `deploy/kangen-{backup,maintenance}.*`, `tools/export-data.py`, `tools/pg2sqlite.py` |
| Decidir durante a execução | `frontend/src-tauri` (desktop/Android/iOS), `clients/gpui`, `docs/MOBILE.md`, `docs/OPERACAO.md`, `scripts/make-tauri-icons.py`, `scripts/publish-apk.sh`, `scripts/ws-check.mjs`, `scripts/ui-check.sh` |

## Riscos e mitigação

| Risco | Mitigação |
|---|---|
| Perder código do RPG que o outro repo precisa | Fase 0 obrigatória antes de qualquer `git rm`; bundle + cópia + checksums |
| Perder dados de RPG no banco | Zero `DROP`/`DELETE`; contagem de linhas antes/depois; banco de teste sempre |
| Notas antigas com `[[monstro:...]]` quebrarem | `noteTokens`/`NoteEmbed` degradam para texto; `journal.rs` intacto |
| Sessão paralela no repo principal conflitar | Todo o trabalho aqui, em `/home/lafco/Projects/kangen-sem-rpg`, branch `feat/kangen-sem-rpg` |
| Remoção do front virar um diff gigante e irrevisável | Commits por área: backend, types/api, store, componentes, configs, docs, CI |
| Windows sem `HOME` | Fase 4 item 1 antes de publicar o zip |

## Fora de escopo

- Limpeza das tabelas `dnd_*` (só depois de validar o produto RPG lendo os dados).
- Instalador com UI no Windows, `.deb`/AppImage/Flatpak no Linux.
- Assinatura de código (SmartScreen vai avisar; documentar).
- Migrar Notas/Canvas para fora do banco único.

## Ordem de execução

1. Fase 0 congelar
2. Fase 1 backend compila sem submodule
3. Fase 2 frontend sem RPG
4. Fase 3 conferência de dados
5. Fase 4 Windows
6. Fase 5 pacotes
7. Fase 6 CI/release
8. Fase 7 docs e defaults

## Registro de execução

### Fase 0 - concluída

- Bundle do submodule: `~/hrpg-31abd27.bundle` (8 commits, 74 arquivos, 1,4 MB),
  conferido com um clone de teste.
- Cópia com checksums em `~/kangen-rpg-handoff/`: `files/` (200 arquivos, 12 MB),
  `sha256sum-files.txt`, `sha256sum-bundle.txt`, `hrpg-HEAD.txt`.
- Contagem de referência das 34 tabelas do banco em
  `~/kangen-rpg-handoff/contagem-antes.txt`.

### Fase 1 - concluída (`83ffd1b`)

`cargo check`/`cargo test` do workspace e `cargo check -p kangen-server
--features embed` passam num worktree sem `vendor/hrpg` no disco.

### Fase 2 - concluída (`5de34e3`)

`svelte-check`: 0 erro e 0 aviso. `npm run build`, `npm test` (6 testes) e
`scripts/smoke.sh` passam.

### Fase 3 - concluída

Teste com cópia do banco de produção (`/tmp/kangen-fase3.db`): servidor sobe,
`/health`, `/api/v1/config`, `/api/v1/projects`, `/api/v1/journal` e
`/api/v1/journal-links` (60 vínculos) respondem. Contagem das 34 tabelas
idêntica à de referência, na cópia e no banco original.

### Fase 4 - concluída (`c200722`)

`data_dir()` cai para `%LOCALAPPDATA%`/`%APPDATA%\Local` quando não há `HOME`
nem `XDG_DATA_HOME`; testado com `HOME` removido: banco, `media/` e `backups/`
nascem no diretório do Windows simulado. Backup diário virou job do servidor
(`VACUUM INTO`, `BACKUP_DIR`/`BACKUP_KEEP`/`KANGEN_NO_BACKUP`), com poda
conferida (21 arquivos -> 3).

### Fase 5 - concluída (`096b557`)

`scripts/package.sh linux-x86_64` gera um `.tar.gz` de 3,5 MB com binário,
`install.sh`, unit, `.desktop`, LEIA-ME e checksum. `install.sh --no-service`
testado num `HOME` falso: binário em `~/.local/bin` e atalho com caminho
absoluto. `scripts/install-windows.ps1` reescrito para o zip (extração em
`%LOCALAPPDATA%\Programs\kangen`, atalhos, autostart, `-Uninstall`).

### Fase 6 - concluída (`d1ab306`)

`ci.yml` sem submodule e sem `HRPG_TOKEN`; `release.yml` (no lugar de
`app.yml`) builda os três alvos, roda `scripts/package.sh`, faz smoke do
binário no Linux e publica os três pacotes com `SHA256SUMS.txt`.

### Fase 7 - concluída (`0cd9009`)

README e `docs/OPERACAO.md` reescritos; `SELF-HOST.md`, `RPG-MODULE.md`,
`FICHA.md` e os scripts de importação/smoke do vertical saíram (estão no
handoff); shells passam a compilar `http://127.0.0.1:8787`; `.env.example`
sem `KANGEN_MODE`/`TRANSLATE_*`.

### Verificação final

Binário `--features embed` com cópia do banco de produção: `/`, `/mobile`,
`/health`, `/agenda.ics`, `/api/v1/{config,projects,tasks,journal-links,canvases,plantas}`
respondem 200; `/api/v1/{monsters,characters,spells,combats,classes}` respondem
404; 446 cards e os 60 vínculos de nota aparecem; as tabelas `dnd_*` seguem com
573 monstros, 393 magias, 22 fichas de NPC e 117 monstros de encontro.

### Pendências decididas fora deste plano

- `frontend/src-tauri`, `clients/gpui`, `docs/MOBILE.md`, `scripts/publish-apk.sh`
  e `scripts/make-tauri-icons.py` continuam no repositório: são shells/clientes
  do kangen, não do RPG. O padrão de URL deles já é `127.0.0.1:8787`.
- Instalador com UI (Inno/NSIS), `.deb`/AppImage, assinatura de código e a
  limpeza das tabelas `dnd_*` ficam para depois.
- Para download sem login, a release precisa de repositório público ou de
  `scripts/publish-binarios.sh` servindo os arquivos em `/baixar`.

## Publicação e reinstalação (fora das fases)

Repositório tornado público, `main` publicada e releases geradas pelo workflow
`Release (binário único)`:

| Tag | O que trouxe |
|---|---|
| v0.3.0 | primeira release sem o RPG (três pacotes) |
| v0.3.1 | `SHA256SUMS.txt` com os três pacotes (o 0.3.0 ficou só com o do Windows) |
| v0.3.2 | `/health` reporta a versão do binário; smoke isolado do banco real |
| v0.3.3 | `install.sh` reinicia o serviço na atualização |

Três defeitos apareceram só no caminho real de instalação e estão corrigidos:
o `cargo check` do CI não deixava binário para o smoke; o `merge-multiple` do
upload sobrescrevia o arquivo de checksum de mesmo nome; e `enable --now` não
reinicia serviço que já está rodando (atualização continuava servindo o binário
antigo). Os dois smokes também passaram a usar banco/imagens em `mktemp` com
`KANGEN_NO_BACKUP=1` — antes escreviam backup no diretório de dados real e o
`canvas-smoke.sh` rodava contra o banco padrão.

Reinstalação feita nesta máquina: serviço antigo parado e desabilitado, dados
movidos para `~/.local/share/kangen/` (banco copiado de um `VACUUM INTO` em
`~/kangen-backup-antes-0.3.1.db`, 446 cards; imagens de `data/uploads` para
`media/`), e o `install.sh` do pacote v0.3.3 instalou binário, atalho e unit.
Conferido depois: `kangen --version` e `/health` em 0.3.3, 446 cards, 14
projetos, 60 vínculos de nota, imagem em `/media` respondendo, backup do dia
gerado, SPA sem nenhuma menção a ficha, encontro, combate ou bestiário.

## v0.4.0 — fim da separação (limpeza do banco e instaladores)

A pendência que este plano deixava em aberto (*limpeza das tabelas `dnd_*`*)
foi fechada depois de validar o acervo no produto RPG (4 campanhas, 194 cards,
60 vínculos de nota, 22 fichas de NPC, 117 monstros de encontro, 2 canvas e o
catálogo completo importados no `hrpg`).

- **Migração `0002_sem_rpg.sql`**: recria `journal_links` só com `task_id`
  (o único alvo que a SPA ainda cria) e remove as 16 tabelas do vertical
  (`dnd_*`, `characters`, `character_entries`, `npc_sheets`,
  `npc_sheet_spells`, `monsters`, `monster_spells`, `spells`, `combats`,
  `combatants`, `encounter_monsters`, `loot_items`). `0001_init.sql` não foi
  reescrita: o histórico continua, e instalações novas aplicam as duas.
- **Código**: `JournalLink`/`CreateJournalLink` perdem os alvos do RPG no Rust
  e no TypeScript; `journal.rs` perde os `LEFT JOIN` em `dnd_*`. O parser de
  tokens (`[[monstro:…]]`, `[[magia:…]]`) continua igual: notas antigas seguem
  legíveis pelo rótulo gravado no texto, sem vínculo novo.
- **Instaladores**: zip/tar.gz passam a levar ícone (SVG para o menu do
  Linux, `.ico` para o atalho do Windows) e `.desktop` que executa o binário
  (abre o navegador se já houver servidor). O `package.sh` passou a manter a
  pasta do pacote na raiz do zip — os zips até a v0.3.4 vinham com os arquivos
  soltos e o `install-windows.ps1` falhava com "Zip inesperado"; o instalador
  agora aceita os dois formatos.
- **Atalho com o serviço no ar**: o binário faz o bind antes de abrir o banco;
  quando a porta já está ocupada, abre o navegador no servidor existente e sai
  com zero, sem rodar migração nem backup em cima do banco vivo.
