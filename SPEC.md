# Spec Delta: Diagnóstico persistente de sincronização no `/mobile` (fase 4)

Status: proposto

## Objetivo

Fechar a fase 4 de `docs/PLANO-MOBILE-OFFLINE.md` e fazer os avisos de
sincronização do `/mobile` — conflitos de last-write-wins detectados no pull e
recusas 4xx do servidor — sobreviverem a fechar/abrir a PWA.

Hoje a base offline (fases 0–3) já existe: cache IndexedDB, fila persistente e
pull de `/api/v1/sync/bundle`. Conflitos e recusas, porém, vivem só em memória
de sessão e desaparecem ao recarregar. Esta mudança persiste esses avisos,
reidrata-os antes da primeira renderização útil e mantém a UI atual sem
bloqueio, sem alterar a escrita otimista, a fila, o retry ou o desktop.

Este delta herda o contexto de `docs/PLANO-MOBILE-OFFLINE.md` e
`docs/MOBILE.md`; o restante do comportamento offline descrito lá permanece.

## Comandos

```bash
# Testes unitários (vitest, ambiente node, fake-indexeddb)
npm --prefix frontend test

# Checagem de tipos/Svelte
npm --prefix frontend run check

# Checagem completa do repositório
bash scripts/check.sh
```

## Estrutura

```
frontend/src/lib/offline/
  db.ts              persistência IndexedDB (stores existentes + avisos)
  status.svelte.ts   estado reativo e operações de conflito/recusa
  sync.ts            pull/flush; chama noteConflicts e discardNote
  outbox.ts          detecção de conflitos (inalterada na regra LWW)
  index.ts           instalação do modo offline antes do mount
  *.test.ts          testes vitest com fake-indexeddb
frontend/src/
  mobile.ts          boot: instala offline antes do mount
  MobileApp.svelte   banners existentes (sem bloqueio de tela)
docs/
  PLANO-MOBILE-OFFLINE.md  fase 4 fechada, medição e fase 5 adiada
  MOBILE.md                diagnóstico e comportamento atualizados
```

A persistência nova fica em `frontend/src/lib/offline/`; o desktop (`/`) não
passa por esses módulos.

## Estilo e contrato de dados

- TypeScript estrito, módulos ESM, aspas simples, ponto e vírgula, `2` espaços.
- Comentários em português explicando o porquê, no padrão dos arquivos atuais.
- Operações de persistência são tolerantes a falha: nunca rejeitam para a UI,
  registram aviso no console e preservam o estado em memória.
- Contrato lógico de um conflito persistido (a forma física pode usar `meta` ou
  store dedicado, desde que legível/limpável pelo mesmo módulo):

```ts
interface PersistedConflict {
  entity: 'task' | 'checklist' | 'task_category' | 'planta';
  entityId: string;
  fields: string[];
  /** Por campo conflitante: valor da fila local e valor do bundle cru. */
  values?: Record<string, { local: unknown; server: unknown }>;
}
```

- Registro persistido de recusa: motivo textual e data/hora ISO de quando o
  servidor recusou a alteração.

## Requisitos

### R1 — Documentação

- **R1.1** `docs/PLANO-MOBILE-OFFLINE.md` marca a fase 4 como **feita** e
  mantém a fase 5 como **pendente**.
- **R1.2** O plano registra a medição atual do bundle: **~581 KB cru, ~122 KB
  com gzip**, e que a fase 5 permanece adiada pelo gatilho explícito de bundle
  acima de **~2 MB**.
- **R1.3** O plano reflete que conflitos e recusas são persistidos no
  IndexedDB e removidos tanto da UI quanto do persistido por
  `clearConflicts()`/`clearDiscards()`.
- **R1.4** `docs/MOBILE.md` informa, no comportamento e na tabela de
  diagnóstico, que avisos de conflito e de recusa continuam visíveis depois de
  fechar/reabrir a PWA e podem ser dispensados pelo botão `ok`.

### R2 — Persistência de conflitos

- **R2.1** Todo conflito retornado por `detectConflicts()` no pull é registrado
  no IndexedDB com `entity`, `entityId` e `fields`.
- **R2.2** Quando o conflito vem da comparação por campo, o registro persistido
  contém, para cada campo listado em `fields`, o valor local enviado pela fila
  e o valor correspondente do bundle **cru** do servidor. Campos não
  conflitantes não entram em `fields` nem em `values`.
- **R2.3** Conflito de remoção (`delete` na fila contra card alterado no
  servidor) é persistido com `fields: []` e sem `values`.
- **R2.4** A hidratação lê os conflitos persistidos e os expõe em
  `offlineStatus.conflicts` antes da primeira renderização útil da Agenda.
- **R2.5** A deduplicação de sessão continua usando a chave
  `entity:entityId:fields.join(',')`. Ao hidratar, essa chave é semeada com os
  conflitos ainda persistidos, de modo que pulls repetidos — inclusive depois
  de recarregar — não acrescentam uma segunda entrada para o mesmo conflito.
- **R2.6** `noteConflicts()` ignora conflito cuja chave já foi avisada na
  sessão; a quantidade de conflitos e o registro persistido não crescem nesse
  caso.
- **R2.7** `clearConflicts()` zera `offlineStatus.conflicts` e remove todos os
  conflitos persistidos. O conjunto de chaves já avisadas na mesma sessão não é
  limpo, então o mesmo conflito detectado de novo na mesma sessão continua
  suprimido, como hoje.
- **R2.8** Depois de `clearConflicts()` e um reload sem novo pull conflitante,
  nenhum aviso de conflito reaparece. Se a fila ainda contiver o conflito e um
  novo pull o detectar após o reload, ele pode ser registrado novamente, pois a
  deduplicação é de sessão.

### R3 — Persistência de recusas 4xx

- **R3.1** Cada recusa 4xx registrada por `discardNote()` cria uma entrada
  persistida com o motivo (`message`) e data/hora ISO do evento; uma nova
  recusa acrescenta uma nova entrada, sem sobrescrever as anteriores.
- **R3.2** `offlineStatus.discarded` reflete a quantidade de entradas de recusa
  e `offlineStatus.lastDiscard` reflete o motivo da entrada mais recente.
- **R3.3** A hidratação restaura `discarded` e `lastDiscard` a partir das
  entradas persistidas antes da primeira renderização útil. Sem entradas, os
  valores são `0` e `null`.
- **R3.4** `clearDiscards()` zera `discarded` e `lastDiscard` na UI e remove
  todas as entradas persistidas; recarregar em seguida não restaura nenhuma.
- **R3.5** O pull não recria recusas já removidas da fila; apenas o descarte
  real de um item no flush produz uma entrada.
- **R3.6** A classificação de falha permanece: 4xx (exceto 408/429) descarta e
  registra recusa; rede/5xx/408/429 mantém o item na fila para retry e não
  registra recusa.

### R4 — Robustez e ciclo de vida

- **R4.1** A leitura dos avisos persistidos ocorre no boot que antecede o
  `mount` (ou no carregamento do cache), de modo que o primeiro estado útil já
  contém conflitos e recusas pendentes.
- **R4.2** Falha de IndexedDB (indisponível, cota, modo privado, abertura ou
  transação com erro) não lança exceção para o app, não impede o boot e não
  impede registrar, exibir ou limpar avisos em memória; o erro é apenas avisado
  no console, seguindo o padrão de `db.ts`.
- **R4.3** A persistência preserva o banco `kangen-offline` e os stores já
  existentes; qualquer upgrade de versão mantém bundle, fila e metadados
  anteriores. Não há recriação ou limpeza destrutiva do banco.
- **R4.4** Operações concorrentes de registro/limpeza não reintroduzem um aviso
  já limpo: após a conclusão de `clearConflicts()`/`clearDiscards()`, o estado
  persistido reflete a limpeza mesmo que uma gravação anterior termine depois.

### R5 — Banner do mobile

- **R5.1** `MobileApp.svelte` mantém os banners atuais de
  `syncing`/`offline`/`N alteração(ões) na fila`/`tentar agora`, sem bloquear a
  tela e sem mudar o texto principal dos banners de conflito e recusa.
- **R5.2** Os banners de conflito (`N alteração(ões) sobrescreveu/sobrescreveram…`)
  e de recusa (`N alteração(ões) recusada(s) pelo servidor`) são alimentados
  pelo estado reativo hidratado, aparecendo após reload sem exigir novo evento
  de rede.
- **R5.3** O botão `ok` de cada banner chama `clearConflicts()` ou
  `clearDiscards()` e remove o aviso da UI e do IndexedDB. Os valores dos campos
  conflitantes não precisam de novo bloco visual; podem permanecer disponíveis
  no estado/título.
- **R5.4** O comportamento existente de atualização de status
  (`online`/`serverTime`/`lastError`/`pending`) e de fila não muda.

### R6 — Testes

- **R6.1** Os testes usam vitest no ambiente `node` atual e `fake-indexeddb` já
  presente; nenhuma dependência nova é adicionada.
- **R6.2** Há cobertura de: conflito de campo persistido com valores locais e
  do servidor e reidratado em um estado de "novo boot"; conflito de `delete`
  persistido com `fields: []` e sem valores; recusa 4xx persistida com motivo e
  data e reidratada em contagem/último motivo.
- **R6.3** Há cobertura de limpeza: `clearConflicts()` e `clearDiscards()`
  removem da UI e do IndexedDB, e uma nova hidratação sem novo evento não
  restaura os avisos.
- **R6.4** Há cobertura de deduplicação: dois pulls com o mesmo conflito
  pendente mantêm uma única entrada, inclusive quando o primeiro estado é
  reidratado do IndexedDB.
- **R6.5** Há cobertura de regressão de sincronização: fila e `pending`,
  `syncing`/`offline`/`lastError`, descarte 4xx, retry em rede/5xx e LWW por
  campo continuam como antes.
- **R6.6** Há cobertura de falha de IndexedDB sem quebra do estado em memória
  (registrar, hidratar como vazio e limpar continuam funcionando).
- **R6.7** Testes existentes não são removidos nem afrouxados.

### R7 — Não regressão e limites técnicos

- **R7.1** O desktop em `/` não muda de comportamento nem de aparência.
- **R7.2** Não há mudança de schema, endpoints ou payloads do servidor sem
  necessidade justificada.
- **R7.3** A resolução de conflito continua last-write-wins por campo; o
  formato da fila de saída permanece compatível com filas já gravadas.
- **R7.4** `frontend/package.json`, `Cargo.toml` e `Cargo.lock` não ganham
  dependências novas.

## Estratégia de teste

- Testes unitários em `frontend/src/lib/offline/*.test.ts`, sem DOM, usando
  `fake-indexeddb/auto` e o mesmo estilo de `db.test.ts`/`sync.test.ts`.
- Persistência e hidratação são exercitadas reproduzindo um novo boot
  (limpar estado de módulo/estado reativo e chamar a rotina de hidratação) com
  o IndexedDB preservado entre as etapas.
- Detecção/deduplicação são exercitadas via `pull()` com `fetch` falso,
  conferindo `offlineStatus.conflicts` e o conteúdo persistido após pulls
  repetidos.
- Recusas são exercitadas via `flush()` com respostas 4xx e 5xx/rede,
  conferindo fila, contagem, último motivo e registro persistido.
- Falha de IndexedDB é simulada derrubando/negando a abertura e conferindo que
  as operações de estado em memória continuam funcionando sem exceção.
- A verificação final são os três comandos da seção **Comandos**.

## Critérios de sucesso

1. Recarregar a PWA com conflito ou recusa pendente mantém o aviso no banner.
2. `ok` remove o aviso da UI e do IndexedDB; um reload sem novo evento não o
   traz de volta.
3. Pulls repetidos do mesmo conflito não aumentam a lista de conflitos.
4. Conflito de campo persiste valores local/servidor quando disponíveis;
   conflito de remoção persiste sem valores.
5. `docs/PLANO-MOBILE-OFFLINE.md` e `docs/MOBILE.md` estão atualizados com fase
   4 feita, medição (~581 KB cru / ~122 KB gzip) e fase 5 adiada pelo gatilho
   >2 MB.
6. `npm --prefix frontend test`, `npm --prefix frontend run check` e
   `bash scripts/check.sh` passam.
7. Desktop inalterado, LWW por campo preservado, sem dependências novas e sem
   mudança de servidor.

## Limites

- **Sempre:** manter a lógica nova em `frontend/src/lib/offline/` e o estado
  reativo em `status.svelte.ts`; manter escrita otimista, fila, retry/backoff e
  descarte 4xx; tratar IndexedDB como camada opcional e tolerante a falha;
  atualizar os dois documentos e cobrir o comportamento com testes.
- **Perguntar antes:** mudar schema, endpoints ou payloads do servidor; adicionar
  qualquer dependência; alterar a resolução de conflito (LWW por campo) ou o
  formato da fila de forma incompatível com filas já gravadas; mudar o desktop
  ou transformar o banner em algo que bloqueie a tela; fazer migração
  destrutiva do IndexedDB.
- **Nunca:** apagar ou recriar o banco offline sem preservar bundle e fila;
  fazer um aviso reaparecer depois de `ok` + reload sem novo evento real;
  crescer a lista a cada pull do mesmo conflito; quebrar o modo offline quando
  o IndexedDB falhar; remover ou afrouxar testes existentes.

## Fora de escopo (adiado)

- **Fase 5 — delta com log de mudanças:** adiada até o bundle passar de ~2 MB;
  a medição atual (~581 KB cru / ~122 KB gzip) não justifica.
- **Resolução manual de conflitos lado a lado:** o local continua vencendo;
  apenas o aviso é registrado.
- **Novo bloco visual com os valores conflitantes:** os valores ficam no
  registro persistido/estado; a UI mantém o banner atual.
- **Testes de DOM do banner:** sem infraestrutura de DOM no vitest atual; a
  regressão é coberta pelo estado reativo e pelo sync que o banner consome.
- **Criptografia do IndexedDB:** o conteúdo é o mesmo já disponível no servidor;
  fica para uma fase futura, se necessária.
- **Mudanças no servidor, schema ou endpoints:** desnecessárias para este
  escopo.

## Questões abertas

Nenhuma. Store em `meta` ou dedicado permanece como escolha de implementação,
desde que preserve os stores existentes e permita limpeza completa pelos
mesmos `clearConflicts()`/`clearDiscards()`.
