# Plano: Mobile offline — fase 4 fechada e diagnóstico persistente de sincronização

Spec: `SPEC.md` (brief em `docs/kanbot/brief.md`)

## Visão geral

Persistir no IndexedDB os avisos de sincronização hoje só em memória
(conflitos LWW do pull e recusas 4xx do flush), reidratá-los antes do `mount`
da Agenda e manter os banners atuais funcionando sem bloqueio de tela. Fechar
a documentação da fase 4 e cobrir persistência, limpeza, deduplicação,
robustez e regressão com vitest, sem dependências novas e sem tocar no
desktop nem no servidor.

## Decisões de arquitetura

- **Onde persistir:** usar o store `meta` já existente com duas chaves
  dedicadas (ex.: `sync_conflicts` e `sync_discards`). Evita bump de versão
  do IndexedDB e preserva `saveBundle` (que só escreve `schema_version` e
  `server_time` em `meta`), bundle, fila e metadados. Alternativa de store
  dedicado fica descartada por exigir upgrade sem ganho observável.
- **Dados persistidos:** conflitos como
  `{ entity, entityId, fields, values? }`, com `values[field] = { local, server }`
  somente nos conflitos de comparação por campo; conflito de `delete` grava
  `fields: []` sem `values`. Recusas como lista append-only de
  `{ reason, at }` (ISO), derivando `discarded = length` e
  `lastDiscard = último.reason`.
- **Serialização:** todas as gravações/limpezas de avisos passam por uma
  corrente de promises em `db.ts`, na ordem das chamadas, para que um write
  anterior nunca sobrescreva uma limpeza concluída (R4.4). Falha de IndexedDB
  é capturada com `console.warn` e vira no-op, sem rejeitar para a UI.
- **Deduplicação:** o conjunto `reported` de `status.svelte.ts` continua de
  sessão. Na hidratação ele é semeado com as chaves
  `entity:entityId:fields.join(',')` dos conflitos persistidos;
  `clearConflicts()` limpa UI e persistido mas não o `reported`.
- **Ciclo de vida:** `installOffline()` aguarda a hidratação (junto do
  `loadCache()`) antes de `mount`; `pull()` continua chamando
  `noteConflicts(detectConflicts(...))` com o bundle cru e `flush()` continua
  chamando `discardNote(...)` só no descarte real de 4xx.
- **UI:** `MobileApp.svelte` não ganha bloco novo nem muda o texto principal;
  apenas passa a chamar as limpezas assíncronas com `void` e pode expor os
  valores conflitantes no `title` quando presentes.

## Lista de tarefas

### Fase 1 — Persistência e estado

- [ ] **t1** — Camada de persistência dos avisos em `db.ts`
- [ ] **t2** — Conflitos com valores e estado persistente/hidratado em `status.svelte.ts` e `outbox.ts`

### Checkpoint: persistência unitária

- [ ] `npm --prefix frontend test` passa com testes de `db` e `status` cobrindo gravação/leitura/limpeza e falha de IndexedDB.

### Fase 2 — Integração e UI

- [ ] **t3** — Hidratação no boot e wiring de pull/flush em `sync.ts`/`index.ts`
- [ ] **t4** — Ajuste mínimo dos banners em `MobileApp.svelte`

### Checkpoint: fluxo completo

- [ ] Testes de `sync` cobrem reload com conflito/recusa pendente, dedup entre pulls, limpeza sem ressurreição e regressão de fila/retry/LWW.
- [ ] `npm --prefix frontend run check` passa.

### Fase 3 — Documentação e verificação

- [ ] **t5** — Atualizar `docs/PLANO-MOBILE-OFFLINE.md` e `docs/MOBILE.md`
- [ ] **t6** — Verificação completa e checagem de limites

### Checkpoint final

- [ ] `npm --prefix frontend test`, `npm --prefix frontend run check` e `bash scripts/check.sh` passam.
- [ ] Sem dependências novas, sem mudança de servidor/schema e desktop inalterado.

---

## Tarefa t1 — Camada de persistência dos avisos em `db.ts`

**Descrição:** Adicionar em `frontend/src/lib/offline/db.ts` (e tipos
associados no mesmo módulo) funções tolerantes a falha para ler, gravar e
limpar os avisos persistidos no store `meta` já existente, usando chaves
dedicadas para conflitos e recusas. Serializar mutações numa fila interna
para respeitar a ordem das chamadas e impedir que um write atrasado reviva
um aviso já limpo. Não alterar `DB_VERSION`, não recriar/limpar o banco e não
mudar `saveBundle`/`readSnapshot` além do necessário.

**Critérios de aceite:**
- Existem operações para ler conflitos, gravar a lista de conflitos, ler recusas, gravar a lista de recusas (ou equivalentes append/clear) e limpar cada chave, todas sobre `kangen-offline`/`meta`, sem bump de versão e preservando bundle/fila/schema_version/server_time.
- Conflito persistido contém `entity`, `entityId`, `fields` e `values` opcional por campo; recusa contém motivo e data/hora ISO.
- Falha de IndexedDB (indisponível ou transação com erro) não rejeita: retorna vazio/false e avisa no console, sem lançar para o chamador.
- Mutações concorrentes são executadas em ordem; depois de uma limpeza concluída, nenhum write anterior a sobrescreve.
- Testes novos em `db.test.ts` (sem remover/afrouxar os existentes) cobrem ida e volta, limpeza, preservação de bundle/fila na mesma base e falha de IndexedDB.

**Validação:** `npm --prefix frontend test -- db.test.ts` (ou suíte completa) e `npm --prefix frontend run check`.

**Dependências:** nenhuma.

**Arquivos prováveis:** `frontend/src/lib/offline/db.ts`, `frontend/src/lib/offline/db.test.ts`, possivelmente `frontend/src/lib/offline/types.ts` (apenas tipos).

**Escopo estimado:** M (2–3 arquivos).

---

## Tarefa t2 — Conflitos com valores e estado persistente/hidratado

**Descrição:** Evoluir `Conflict`/`detectConflicts` em `outbox.ts` para
incluir, quando o conflito vier da comparação por campo, `values` com
`{ local: valor da fila, server: valor do bundle cru }` apenas dos campos em
`fields` (conflito de `delete` continua `fields: []` e sem `values`). Em
`status.svelte.ts`, fazer `noteConflicts()` persistir cada conflito novo e
`discardNote(reason)` persistir uma entrada `{ reason, at }`; adicionar rotina
de hidratação que lê o persistido, restaura `conflicts`, `discarded` e
`lastDiscard`, semeia `reported` com as chaves persistidas e zera para
`0`/`null`/`[]` quando não há nada. `clearConflicts()` e `clearDiscards()`
limpam UI e persistido (retornando Promise aguardável), sem limpar `reported`.

**Critérios de aceite:**
- `detectConflicts` retorna `values` só para campos conflitantes comparados por valor, com local vindo do payload da fila e server do bundle cru; `delete` retorna `fields: []` e sem `values`; LWW por campo e o restante da detecção não mudam.
- `noteConflicts` deduplica pela chave `entity:entityId:fields.join(',')`; conflito repetido não aumenta `offlineStatus.conflicts` nem o persistido.
- `discardNote` acrescenta entrada persistida (motivo + ISO) sem sobrescrever anteriores; `offlineStatus.discarded` e `lastDiscard` refletem as entradas.
- `hydrateOfflineStatus()` (nome a critério) restaura conflitos e recusas do IndexedDB, semeia a deduplicação e trata ausência de dados como estado vazio; pode ser chamada antes do mount sem lançar.
- `clearConflicts()`/`clearDiscards()` zeram UI e removem do IndexedDB; após limpar, nova hidratação sem novo evento resulta em vazio; na mesma sessão o mesmo conflito continua suprimido pelo `reported`.
- Testes unitários novos em `status.test.ts` (e cobertura de `values` em `outbox.test.ts` se útil), incluindo simulação de novo boot (ex.: `vi.resetModules()` + import dinâmico), falha de IndexedDB mantendo estado em memória, e sem remover/afrouxar testes existentes.

**Validação:** `npm --prefix frontend test` e `npm --prefix frontend run check`.

**Dependências:** t1.

**Arquivos prováveis:** `frontend/src/lib/offline/outbox.ts`, `frontend/src/lib/offline/status.svelte.ts`, `frontend/src/lib/offline/status.test.ts`, `frontend/src/lib/offline/outbox.test.ts`.

**Escopo estimado:** M (3–4 arquivos).

---

## Tarefa t3 — Hidratação no boot e wiring de pull/flush

**Descrição:** Ligar a hidratação ao ciclo de boot em `index.ts`/`sync.ts`,
de modo que `installOffline()` aguarde a restauração dos avisos antes de
retornar (e portanto antes do `mount` em `mobile.ts`), mesmo quando não há
cache nem fila. Garantir que `pull()` continue registrando conflitos com o
bundle cru via `noteConflicts` (agora persistente) e que `flush()` só chame
`discardNote` no descarte 4xx real, sem recriar recusas no pull e sem alterar
fila, retry/backoff, descarte 4xx/408/429/5xx ou `setPullResult`/`setPending`.

**Critérios de aceite:**
- Boot/`loadCache` hidrata conflitos e recusas antes da primeira renderização útil, inclusive com cache vazio e fila vazia; falha de IndexedDB não impede o boot.
- `pull()` grava conflitos detectados no IndexedDB e, em pulls repetidos do mesmo conflito (inclusive com o primeiro estado reidratado após reload), mantém uma única entrada.
- `flush()` grava uma recusa por item 4xx descartado (motivo e data) e não registra recusa nem remove da fila em erro de rede, 5xx, 408 ou 429; `404`/create seguem removendo o otimista como antes.
- Testes em `sync.test.ts` cobrem: reload com conflito pendente mantém aviso; reload com recusa pendente mantém contagem/último motivo; `ok`/limpeza + reload sem novo evento não restaura; dois pulls iguais não crescem a lista; regressão de fila/pending, syncing/offline/lastError, retry e LWW por campo.
- Testes existentes de `sync`/`db`/`outbox`/`repo` continuam passando sem remoção ou afrouxamento.

**Validação:** `npm --prefix frontend test`, `npm --prefix frontend run check`.

**Dependências:** t2.

**Arquivos prováveis:** `frontend/src/lib/offline/sync.ts`, `frontend/src/lib/offline/index.ts`, `frontend/src/lib/offline/sync.test.ts`.

**Escopo estimado:** M (3 arquivos).

---

## Tarefa t4 — Ajuste mínimo dos banners em `MobileApp.svelte`

**Descrição:** Manter os banners atuais exatamente em textos, condições e
posicionamento, apenas adaptando os handlers do botão `ok` para chamar
`clearConflicts()`/`clearDiscards()` de forma compatível com o retorno
assíncrono (ex.: `onclick={() => void clearConflicts()}`) e, se desejado sem
mudar o texto principal, incluir os valores conflitantes disponíveis no
`title` do banner de conflitos. Não criar novos blocos visuais, não bloquear
a tela e não alterar `syncing`/`offline`/fila/`tentar agora`.

**Critérios de aceite:**
- Banner de conflitos aparece quando `offlineStatus.conflicts.length > 0` (estado hidratado) com o mesmo texto atual e botão `ok` limpando UI e IndexedDB.
- Banner de recusas aparece quando `offlineStatus.discarded > 0` com o mesmo texto atual e botão `ok` limpando UI e IndexedDB.
- Banner de `offline`/`syncing`/`N alterações na fila`/`tentar agora` permanece inalterado e não bloqueante.
- `npm --prefix frontend run check` passa sem erros de tipo/Svelte e o desktop (`/`, `App.svelte`) não é tocado.

**Validação:** `npm --prefix frontend run check` e inspeção do diff garantindo que nenhum arquivo do desktop/backend foi alterado.

**Dependências:** t3.

**Arquivos prováveis:** `frontend/src/MobileApp.svelte`.

**Escopo estimado:** XS/S (1 arquivo).

---

## Tarefa t5 — Atualizar documentação (`PLANO-MOBILE-OFFLINE.md` e `MOBILE.md`)

**Descrição:** Em `docs/PLANO-MOBILE-OFFLINE.md`, marcar a fase 4 como
`feito`, manter a fase 5 como `pendente` e registrar a medição atual do
bundle (~581 KB cru, ~122 KB gzip) junto ao gatilho de ~2 MB que adia a fase
5; atualizar a descrição de conflitos/recusas para refletir persistência no
IndexedDB e limpeza por `clearConflicts()`/`clearDiscards()`. Em
`docs/MOBILE.md`, atualizar comportamento e tabela de diagnóstico para dizer
que avisos de conflito e de recusa continuam visíveis após fechar/reabrir a
PWA e são dispensados pelo botão `ok`.

**Critérios de aceite:**
- `docs/PLANO-MOBILE-OFFLINE.md` mostra fase 4 como feita, fase 5 pendente, medição ~581 KB cru / ~122 KB gzip e gatilho >2 MB para a fase 5.
- O plano descreve que conflitos e recusas são persistidos no IndexedDB e removidos da UI e do persistido por `clearConflicts()`/`clearDiscards()` (sem contradizer a descrição anterior de `meta`).
- `docs/MOBILE.md` menciona, no comportamento e na tabela de diagnóstico, a persistência dos avisos entre reloads e o botão `ok` para dispensá-los.
- Nenhum outro conteúdo dos documentos é removido ou contradito por engano.

**Validação:** `grep`/leitura dos trechos alterados e `git diff -- docs/PLANO-MOBILE-OFFLINE.md docs/MOBILE.md`.

**Dependências:** t4 (para documentar o comportamento entregue).

**Arquivos prováveis:** `docs/PLANO-MOBILE-OFFLINE.md`, `docs/MOBILE.md`.

**Escopo estimado:** S (2 arquivos).

---

## Tarefa t6 — Verificação completa e limites

**Descrição:** Rodar a verificação completa do repositório e auditar o diff
contra os limites da spec: sem dependências novas em
`frontend/package.json`/`Cargo.toml`/`Cargo.lock`, sem mudança de
schema/endpoints/payloads do servidor, desktop (`/`) inalterado, LWW por
campo e formato da fila preservados, nenhum teste removido/afrouxado e o
banco `kangen-offline` preservando stores existentes. Corrigir qualquer
falha encontrada dentro do escopo das tarefas anteriores (sem pedir exceção
aos limites).

**Critérios de aceite:**
- `npm --prefix frontend test` passa.
- `npm --prefix frontend run check` passa.
- `bash scripts/check.sh` passa (incluindo cargo, build e smoke).
- `git diff --stat`/inspeção confirma ausência de alterações no desktop, em `Cargo.toml`/`Cargo.lock`/`package.json` de dependências, em rotas/schema do servidor e em testes existentes removidos/afrouxados.

**Validação:** os três comandos acima e revisão do diff.

**Dependências:** t5 (e, transitivamente, t1–t4).

**Arquivos prováveis:** nenhum arquivo novo esperado; apenas correções pontuais se a verificação apontar algo dentro do escopo.

**Escopo estimado:** S (verificação).

## Riscos e mitigações

| Risco | Impacto | Mitigação |
|---|---|---|
| Write atrasado de aviso ressuscitar aviso limpo | Alto | Serializar mutações em `db.ts` na ordem das chamadas e testar limpeza concorrente. |
| Bump de versão do IndexedDB perder cache/fila em aparelho existente | Alto | Usar `meta` existente com chaves novas; não alterar `DB_VERSION`. |
| Deduplicação não sobreviver ao reload | Médio | Semear `reported` com chaves persistidas na hidratação e testar dois pulls após "novo boot". |
| Falha de IndexedDB quebrar boot/banner | Médio | Helper tolerante a falha (no-op + `console.warn`) e testes derrubando `indexedDB`. |
| `clearConflicts`/`clearDiscards` assíncronos quebrarem UI | Baixo | Manter funções chamáveis do `onclick` (`void`), testar estado em memória imediato e persistido após await. |
| Documentação divergir do comportamento | Baixo | Atualizar após a UI integrada e conferir por diff/grep na t6. |

## Questões abertas

Nenhuma. A escolha entre `meta` e store dedicado foi resolvida por `meta` (preserva o banco sem upgrade); a UI não mostra os valores conflitantes em bloco novo, apenas os mantém no estado/persistido (e opcionalmente no `title`).
