# Brief — Mobile offline: fechar fase 4 e diagnóstico persistente de sincronização

## Objetivo

Fechar a fase 4 de `docs/PLANO-MOBILE-OFFLINE.md` e fazer os avisos de
sincronização do `/mobile` (conflitos de last-write-wins e recusas 4xx)
sobreviverem a fechar/abrir a PWA, mantendo a UI sem bloqueio e o
comportamento atual de sincronização, offline e fila.

A base das fases 0–3 já está no repositório: cache IndexedDB (`db.ts`), fila
persistente (`outbox.ts`), pull/flush (`sync.ts`), status reativo
(`status.svelte.ts`) e banners em `MobileApp.svelte`.

## Escopo e contrato observável

### 1. Documentação

- `docs/PLANO-MOBILE-OFFLINE.md`:
  - marcar a fase 4 como **feita**;
  - registrar a medição atual do bundle: **~581 KB cru, ~122 KB com gzip**;
  - manter a fase 5 como **pendente**, com o gatilho explícito de >2 MB;
  - refletir que conflitos e recusas agora são persistidos no IndexedDB e
    limpos pelos mesmos `clearConflicts`/`clearDiscards`.
- `docs/MOBILE.md`:
  - atualizar a descrição do comportamento offline/diagnóstico: avisos de
    conflito e recusa continuam visíveis após reabrir a PWA e podem ser
    dispensados pelo botão `ok`.

### 2. Persistência dos avisos no IndexedDB

Banco `kangen-offline`, usando `meta` ou um store dedicado (escolha de
implementação; se criar store novo, o upgrade deve preservar os stores e o
cache já existentes).

**Conflitos detectados no pull** (`detectConflicts`/`noteConflicts`):
- persistir por conflito: `entity`, `entityId`, `fields` e, quando disponíveis,
  os valores em conflito (valor local da fila e valor do servidor por campo).
- conflito de `delete` (card apagado na fila depois de edição remota) não tem
  valores por campo; persiste com `fields: []`.
- manter a deduplicação por conflito (`entity:entityId:fields`) durante a
  sessão, como hoje. Ao carregar o estado persistido, semear a deduplicação com
  as chaves ainda persistidas, para que pulls repetidos depois de recarregar
  não aumentem a lista.
- `clearConflicts()` limpa a UI **e** o registro persistido, de modo que o
  aviso não volte ao recarregar. Dentro da mesma sessão, o conjunto de chaves
  já avisadas continua suprimindo reaviso do mesmo conflito, preservando o
  comportamento atual.

**Recusas 4xx**:
- persistir cada recusa como uma entrada com motivo (`message`) e data/hora
  (ISO), não apenas contador e último motivo em memória.
- o banner continua derivando contagem e último motivo dessas entradas.
- `clearDiscards()` limpa a UI **e** todas as entradas persistidas, de modo que
  nada volte ao recarregar.
- uma recusa nova acrescenta uma entrada; o pull não recria recusas já
  removidas da fila.

**Robustez**:
- falha de IndexedDB (indisponível, cota, modo privado) não pode derrubar o
  app nem impedir a UI de mostrar/limpar o estado em memória; seguir o padrão
  tolerante de `db.ts` (no-op com aviso no console).
- a hidratação dos avisos precisa acontecer antes da primeira renderização
  útil da Agenda (no boot que já antecede o `mount` ou no carregamento do
  cache), para o banner já aparecer preenchido após recarregar.

### 3. Banner do mobile

- `MobileApp.svelte` continua **sem bloquear a tela** e mantendo o banner atual
  de `syncing` / `offline` / `N alterações na fila` / `tentar agora`.
- Os banners de conflitos (`N alteração(ões) sobrescreveu/sobrescreveram...`) e
  de recusas (`N alteração(ões) recusada(s) pelo servidor`) continuam com o
  texto principal e o botão `ok` atuais, agora alimentados pelo estado
  hidratado do IndexedDB.
- Após recarregar com conflito ou recusa ainda pendente, o aviso
  correspondente aparece sem precisar de novo evento de rede.
- Os valores dos campos conflitantes ficam disponíveis no registro persistido;
  a UI não precisa criar novos blocos nem alterar o texto principal (podem
  aparecer apenas em `title`/detalhe, se já couber no padrão atual).
- O botão `ok` de cada banner limpa o aviso da UI e do IndexedDB.

### 4. Testes (vitest, sem DOM e sem dependências novas)

Cobrir, com `fake-indexeddb` como hoje:
- conflito detectado no pull é gravado no IndexedDB e reidratado em um estado
  "novo boot" (função de carga/limpeza de módulo ou equivalente);
- conflito com valores disponíveis persiste os valores; conflito de `delete`
  persiste sem valores;
- recusa 4xx persiste motivo e data, e reidrata contagem/último motivo;
- `clearConflicts()` e `clearDiscards()` removem da UI e do IndexedDB;
- deduplicação: dois pulls com o mesmo conflito pendente (inclusive após
  reidratar o persistido) mantêm uma única entrada;
- regressão de `sync`/status: fila, `syncing`/`offline`/`pending`, 4xx descarta
  e 5xx/rede mantém retry, sem alterar last-write-wins por campo;
- falha de IndexedDB não quebra o estado em memória (pode ser coberta por teste
  unitário do wrapper/status).

### 5. Critérios de aceite

1. Recarregar a PWA com conflito ou recusa pendente mantém o aviso no banner.
2. `ok` remove o aviso da UI e do IndexedDB; recarregar depois não o traz de
   volta.
3. Pulls repetidos não aumentam a lista de conflitos para o mesmo conflito.
4. `docs/PLANO-MOBILE-OFFLINE.md` e `docs/MOBILE.md` atualizados com fase 4
   feita, medição (~581 KB cru / ~122 KB gzip) e fase 5 adiada pelo gatilho
   >2 MB.
5. `npm --prefix frontend test`, `npm --prefix frontend run check` e
   `bash scripts/check.sh` passam.
6. Desktop (`/`) não muda; LWW por campo continua; schema e endpoints do
   servidor não mudam sem necessidade justificada; nenhuma dependência nova.

## Limites

### Sempre fazer
- Manter a lógica nova dentro de `frontend/src/lib/offline/` e o estado
  reativo em `status.svelte.ts`, sem acoplar o desktop ao IndexedDB.
- Manter a escrita otimista, a fila, o retry/backoff e o descarte 4xx como
  estão; apenas registrar e persistir os avisos.
- Atualizar os dois documentos e cobrir o comportamento com testes vitest.
- Tratar IndexedDB como camada opcional/tolerante a falha.

### Perguntar antes de
- Mudar schema, endpoints ou payloads do servidor.
- Adicionar qualquer dependência (`package.json`/`Cargo.toml`).
- Alterar a resolução de conflito (LWW por campo) ou o formato da fila de
  saída de forma incompatível com filas já gravadas no aparelho.
- Mudar o comportamento ou a aparência do desktop, ou transformar o banner em
  algo que bloqueie a tela.
- Introduzir migração destrutiva do IndexedDB que apague bundle/fila
  existentes.

### Nunca fazer
- Apagar ou recriar o banco offline sem preservar bundle e fila existentes.
- Fazer o aviso reaparecer depois de `ok` + reload sem um novo evento real.
- Crescer a lista de conflitos a cada pull do mesmo conflito.
- Quebrar o modo offline quando o IndexedDB falhar.
- Remover ou afrouxar testes existentes para fazer a suíte passar.

## Dúvidas resolvidas

- **Store `meta` ou dedicado?** O pedido aceita ambos; fica como escolha de
  implementação, desde que o cache/fila existentes sejam preservados e a
  limpeza remova o registro persistido.
- **Quais valores entram no conflito?** Os pares local (payload da fila) e
  servidor (bundle cru) por campo, quando o conflito vier da comparação de
  campos; conflito de remoção não tem valores.
- **Dedup após reload?** As chaves persistidas ainda não limpas entram no
  conjunto de deduplicação ao hidratar; avisos já limpos podem ser detectados
  de novo se o conflito continuar pendente na fila, pois a deduplicação é de
  sessão.
- **UI precisa mostrar os valores?** Não obrigatoriamente; o contrato é
  persistir os valores quando disponíveis. O texto principal e o botão `ok`
  dos banners permanecem como estão.
- **Testes de banner?** Sem infraestrutura de DOM no vitest atual; a regressão
  é coberta pelo estado reativo/status e pelo sync que o banner consome, sem
  adicionar dependências.
