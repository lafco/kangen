# Agenda offline no celular, com sincronização ao voltar a rede

Hoje a PWA em `/mobile` só abre sem rede porque o service worker guarda o
shell: os dados dependem do servidor. O objetivo é o calendário funcionar
offline — abrir, navegar e marcar/concluir/criar cards — e sincronizar com o
banco quando a rede voltar.

## O que já existe

| Peça | Estado |
|---|---|
| `frontend/public/mobile/sw.js` | cache só do shell (navegação + assets com hash). `/api` passa direto |
| `frontend/src/lib/store.svelte.ts` | guarda tudo em memória e chama `api.*` direto em ~50 pontos |
| `frontend/src/lib/api.ts` | `fetch` com timeout de 15 s, sem retry nem cache |
| `crates/server/src/routes/` | gera `Uuid::new_v4()` no insert; `DELETE` idempotente e o client trata 404 como sucesso |
| `crates/server/src/ws.rs` | broadcast de `ChangeEvent`; o store reagenda `refresh()` a cada evento |
| `frontend/src/mobile.ts` | recarrega a página ao voltar do background (>10 s) |

Medido no banco local: 446 cards, e o conjunto que o mobile precisa
(projects, sections, tasks, checklist, categories, task_categories, plantas,
fases, cultivos) ocupa ~400 KB em linhas cruas — ~80 KB com gzip.

Medição atual (fase 4): o bundle está em ~581 KB cru / ~122 KB com gzip.
Ainda fica bem abaixo do gatilho de ~2 MB que adia a fase 5.

## As três decisões

### 1. Cache em IndexedDB, não SQLite WASM nem Cache API

IndexedDB espelhando as entidades, mais uma fila de saída e uma tabela de
metadados. O store já mantém tudo em memória (`calendarTasks`, `tasks`,
`checklistItems`…), então hidratar do IndexedDB no boot é reusar a forma atual
sem reescrever a UI.

Descartado: SQLite WASM/OPFS (daria o mesmo schema e as mesmas queries, mas
custa ~1 MB de wasm, exige worker com `OPFS` e ainda precisaria do motor de
sync); Cache API (chaveia por URL, e as listagens têm filtros `?q=` e
`?completed=` — a chave explode e a invalidação fica ambígua).

### 2. Pull do bundle completo, não delta incremental

`GET /api/v1/sync/bundle` devolve tudo que o mobile usa de uma vez. Com 400 KB
(hoje ~581 KB cru / ~122 KB com gzip) não há ganho em delta, e delta hoje
exigiria um log de remoções: as linhas
apagadas somem do banco (`ON DELETE CASCADE`) e o `updated_at` é gravado com
`CURRENT_TIMESTAMP` — formato `YYYY-MM-DD HH:MM:SS`, diferente do `created_at`
(`%Y-%m-%dT%H:%M:%f+00:00`) e com resolução de segundo, o que perde duas
mudanças no mesmo segundo com `>`.

O limite é medido, não estimado: quando o bundle passar de ~2 MB (≈ 4 mil
cards), a fase 5 troca por delta com tabela de log. Até lá, bundle.

### 3. Escrita por fila, com id gerado no cliente

Criar um card offline exige identidade antes do servidor responder. Duas
saídas: id temporário (`tmp_…`) com mapa para o id real depois, ou id definitivo
gerado no cliente. A primeira obriga a reescrever toda referência pendente
(`parent_id`, `task_id` do checklist, `plant_id`) e a remapear a fila inteira.

Escolhido: UUID no cliente (`crypto.randomUUID()`) e `id` opcional nos payloads
de criação. O replay fica idempotente — reenviar o mesmo create devolve a linha
existente, não duplica — e a fila não precisa de remapeamento nenhum.

## Escopo da primeira versão

| Operação offline | Fase |
|---|---|
| abrir, navegar mês/dia, trocar perfil, abrir o card | 1 (feito) |
| concluir/reabrir card | 2 (feito) |
| mover card de dia (arrastar) | 2 (feito) |
| criar card | 2 (feito) |
| editar card no `TaskModal` (título, notas, checklist, categorias) | 3 (feito) |
| criar planta, card de cultivo | 3 (feito) |
| apagar card (com a janela de desfazer) | 3 (feito) |

O que a fase 2 já faz de sobra: coalescência (criar + editar antes de
sincronizar vira um só envio), reenvio idempotente pelo id do cliente, ordem
pai → filho, backoff de rede e descarte de recusa 4xx.

Fora do escopo: upload de imagem, canvas e notas — o mobile não tem essas
telas, e o desktop continua 100% online (a troca de backend só acontece em
`mobile.ts`).

## Modelo local

Banco `kangen-offline`, versão 1.

| Store | Conteúdo |
|---|---|
| `projects` `sections` `tasks` `checklist` `categories` `task_categories` `plantas` `fases` `cultivos` | espelho 1:1 do servidor, chave = id |
| `outbox` | `{ id, entity, action, entityId, payload, baseUpdatedAt, attempts, lastError, createdAt }` |
| `meta` | `serverTime`, `bundleAt`, `schemaVersion`, `deviceId`, `pendingCount`, `conflicts` (avisos de conflito e de recusa persistidos) |

`navigator.storage.persist()` no primeiro boot: sem isso o Safari pode despejar
o IndexedDB de uma PWA parada há dias.

Conflitos e recusas 4xx são persistidos no IndexedDB e reidratados no boot,
antes da primeira renderização: fechar e reabrir a PWA mantém os avisos
visíveis no banner. O botão `ok` de cada banner chama `clearConflicts()` ou
`clearDiscards()`, que limpam tanto o estado em memória quanto o registro
persistido.

## Leitura

```
boot → hidrata do IndexedDB (funciona offline, render imediato)
     → pull /api/v1/sync/bundle em segundo plano
     → grava no IndexedDB, atualiza meta.bundleAt e serverTime
     → store reaplica em memória (mesmo caminho do refresh atual)
```

Sem rede, o passo 3 falha e a tela fica com o cache, mostrando
`offline · dados de <hora>`. Não existe tela de erro bloqueando o app.

## Escrita

```
op → repo.apply() otimista (estado local + IndexedDB) → outbox.push() → flush() se online
```

Regras da fila:

- coalescência: `create`+`patch` do mesmo id viram um `create` com o payload
  final; dois `patch` no mesmo campo ficam só com o último; `create`+`delete`
  descartam os dois
- ordem: por dependência (`project` → `section` → card pai → card filho →
  `checklist` → `task_category`); dentro do mesmo nível, por `createdAt`
- retry: rede/5xx → backoff exponencial (2 s, 4 s, 8 s… teto 60 s);
  400/403/409 → item marcado `failed`, sai da fila ativa e aparece no banner
  com o motivo, sem retentar para sempre; a recusa fica persistida no
  IndexedDB até ser dispensada pelo botão `ok` (`clearDiscards()`)

## Conflito: last-write-wins por campo

O `PATCH` já é parcial e sempre manda valor absoluto (`{completed: true}`,
nunca toggle), então campo diferente não conflita: o desktop renomeia o card
enquanto o celular marca concluído e os dois sobrevivem.

Cada item da fila carrega `baseUpdatedAt` (o `updated_at` da cópia local no
momento da edição). No pull seguinte, se a linha local no servidor é mais nova
que o base **e** o campo também mudou localmente, é conflito: o local vence,
registra em `meta.conflicts` e o banner avisa
"N alterações sobrescreveram mudanças de outro aparelho".

Remoção vence patch: se o card já não existe no servidor, o patch é descartado
(o cascade já apagou filhos e checklist), com aviso.

Os conflitos também ficam persistidos no IndexedDB e são reidratados ao abrir
a PWA, então o aviso continua visível depois de fechar/reabrir. O botão `ok`
do banner chama `clearConflicts()`, limpando a lista em memória e o registro
persistido. As recusas 4xx seguem o mesmo padrão, com `clearDiscards()`.

Resolução manual (escolher lado a lado) fica para depois, se aparecer conflito
real no uso.

## Mudanças no servidor

| Mudança | Onde | Tamanho |
|---|---|---|
| `GET /api/v1/sync/bundle` → `{ server_time, projects, sections, tasks, checklist_items, categories, task_categories, plantas, planta_fases, planta_cultivos }` | `crates/server/src/routes/sync.rs` (novo) + `mod.rs` | ~80 linhas, 9 `SELECT` |
| `id` opcional em `CreateTask`, `CreateProject`, `CreateSection`, `CreateChecklistItem`, `CreatePlanta`, `CreatePlantaFase`, `CreatePlantaCultivo`; create com id existente devolve a linha (200) em vez de duplicar; id de outra entidade → 409 | `crates/shared/src/lib.rs` + handlers | ~10 linhas por handler |
| gzip (`tower-http` com `compression-gzip`) | `Cargo.toml` + layer no router | pequeno |

Sem migração de banco. Nenhum comportamento antigo muda: quem não manda `id`
continua recebendo 201 com id gerado no servidor.

## Mudanças no frontend

| Arquivo | Papel |
|---|---|
| `frontend/src/lib/offline/db.ts` | wrapper de IndexedDB (open, get all, put, bulk, meta) |
| `frontend/src/lib/offline/repo.ts` | mesma forma de `api`, mas lê do IndexedDB e enfileira escritas |
| `frontend/src/lib/offline/outbox.ts` | fila pura: coalescência, ordem, classificação de erro (testável sem DOM) |
| `frontend/src/lib/offline/sync.ts` | pull do bundle, flush, probe de online (`/health`, timeout 3 s), listeners `online`/`visibilitychange` |
| `frontend/src/lib/api.ts` | `setBackend(repo)`: o store segue chamando `api.*`, só o mobile troca a implementação |
| `frontend/src/mobile.ts` | instala o backend offline antes do `mount`; service worker continua só no shell |
| `frontend/src/MobileApp.svelte` | banner: `offline`, `N pendentes`, `atualizado há X`, `tentar agora` |
| `frontend/src/lib/store.svelte.ts` | `initialize()` hidrata do cache antes da rede; `syncFromServer` também grava no IndexedDB |

## Fases

| Fase | Entrega | Critério de aceite | Estado |
|---|---|---|---|
| 0 | `sync.rs`, `id` opcional, gzip | `scripts/smoke.sh` cria com id fixo, reenvia, e o banco continua com 1 linha | feito |
| 1 | `db.ts` + `sync.ts` (pull e leitura do cache) | modo avião: a Agenda abre, mostra os cards e navega o calendário | feito |
| 2 | `outbox.ts` + escrita otimista das 3 operações do calendário | modo avião: conclui, move e cria; ao voltar online o desktop recebe tudo | feito |
| 3 | restante do que o mobile expõe (`TaskModal`, checklist, categorias, plantas, apagar com desfazer) | idem, mais apagar offline preservando o undo | feito |
| 4 | conflitos visíveis, `storage.persist()`, testes de vitest | teste de coalescência/ordem/retry; doc `docs/MOBILE.md` atualizado | feito |
| 5 | delta com log de mudanças, **só** se o bundle passar de ~2 MB | medido, não preventivo; medição atual ~581 KB cru / ~122 KB gzip, então segue adiada | pendente |

## Testes

- vitest (`environment: 'node'`, como hoje): `outbox.ts` puro — coalescência,
  ordem topológica, 4xx vs 5xx; `db.ts` com `fake-indexeddb`
- Rust: create repetido com o mesmo id devolve a mesma linha; id de outra
  entidade responde 409
- `scripts/smoke.sh`: bloco novo (bundle completo + create com id + replay)
- manual: DevTools → Network offline → marcar/criar/arrastar → online → conferir
  no desktop

## Riscos

| Risco | Mitigação |
|---|---|
| Safari despeja o IndexedDB de PWA inativa | `storage.persist()` + pull no boot; pior caso é reler do servidor |
| Bundle cresce | medição no smoke (tamanho da resposta); fase 5 quando passar de 2 MB |
| LWW sobrescreve mudança do desktop | contagem visível de sobrescritas no banner |
| `store.svelte.ts` é um arquivo só, de 2416 linhas | lógica nova toda em `lib/offline/`; o store recebe só a troca de backend e a hidratação |
| IndexedDB em claro no aparelho | mesmo conteúdo que já está no servidor; se necessário, criptografar com chave derivada do token numa fase futura |

## Alternativas rejeitadas

- **SQLite WASM/OPFS**: mesmo schema e queries, +1 MB e worker, e mesmo assim
  faltaria o motor de sync. Reconsiderar se o mobile crescer para o board.
- **CRDT (Automerge/Yjs)**: resolve conflito bonito, mas é dependência pesada e
  reescrita do store. Para dois aparelhos de duas pessoas, LWW por campo basta.
- **Baixar o `kangen.db`**: não existe endpoint de export, e o WAL do servidor
  não é snapshot consistente sem `VACUUM INTO`.
