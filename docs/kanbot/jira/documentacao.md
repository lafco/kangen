# Documentação Jira — c-bljai2a6

## Rascunho de issue nova

**Tipo:** Feature  
**Título:** Mobile offline: fechar fase 4 e persistir avisos de sincronização (conflitos e recusas)

### Descrição

Fechar a fase 4 do plano offline da Agenda mobile (`/mobile`) e fazer os avisos de sincronização sobreviverem a fechar/abrir a PWA.

**Contexto:** a base offline das fases 0–3 já está no repositório (commit `d23271a`): cache em IndexedDB, fila de saída persistente e pull de `/api/v1/sync/bundle`. Hoje os avisos de conflitos de last-write-wins e de recusas 4xx vivem apenas em memória de sessão.

**Escopo:**
- Atualizar `docs/PLANO-MOBILE-OFFLINE.md` e `docs/MOBILE.md`, marcando a fase 4 como feita, registrando a medição atual do bundle (~581 KB cru / ~122 KB gzip) e mantendo a fase 5 pendente com gatilho >2 MB.
- Persistir no IndexedDB (`meta`) os avisos de sincronização: conflitos detectados no pull (entidade, id, campos e valores local/servidor por campo quando disponíveis; conflito de `delete` com `fields: []`) e recusas 4xx (motivo e data/hora).
- Hidratar os avisos antes da primeira renderização útil, semear a deduplicação por conflito na sessão e fazer `clearConflicts`/`clearDiscards` limparem UI e IndexedDB.
- Manter o banner do mobile sem bloquear a tela e o comportamento atual de `syncing`/offline/fila, permitindo limpar os avisos pelo botão `ok`.
- Cobrir persistência, limpeza, deduplicação, concorrência e regressão de sync/banner com testes vitest, sem dependências novas.

**Critérios de aceite:**
- Recarregar a PWA com conflito ou recusa pendente mantém o aviso no banner.
- O botão `ok` remove o aviso da UI e do IndexedDB; recarregar depois não o traz de volta.
- Pulls repetidos não aumentam a lista de conflitos para o mesmo conflito.
- `docs/PLANO-MOBILE-OFFLINE.md` e `docs/MOBILE.md` atualizados com fase 4 feita, medição (~581 KB cru / ~122 KB gzip) e fase 5 adiada pelo gatilho >2 MB.
- `npm --prefix frontend test`, `npm --prefix frontend run check` e `bash scripts/check.sh` passam.
- Desktop (`/`) inalterado; LWW por campo preservado; sem mudança de schema/endpoints do servidor; sem dependências novas.

## Comentário de encerramento (pronto para colar)

Fase 4 do plano offline mobile fechada e avisos de sincronização persistidos no IndexedDB.

**O que foi feito**
- **Documentação:** `docs/PLANO-MOBILE-OFFLINE.md` marca a fase 4 como feita, registra a medição atual do bundle (~581 KB cru / ~122 KB gzip) e mantém a fase 5 pendente com gatilho >2 MB. `docs/MOBILE.md` descreve os avisos persistidos e o botão `ok` de dispensa.
- **Persistência dos avisos:** conflitos e recusas 4xx são gravados no store `meta` do IndexedDB (`kangen-offline`) nas chaves `offline_conflicts` e `offline_discards`, com leitura/escrita tolerantes a falha (`readMeta`/`writeMeta` em `db.ts`) e fila serializada de escritas em `status.svelte.ts`.
- **Conflitos:** `detectConflicts`/`noteConflicts` persistem `entity`, `entityId`, `fields` e, quando disponíveis, os valores local (payload da fila) e servidor (bundle) por campo em conflito; conflito de `delete` persiste com `fields: []` e sem valores. A deduplicação por `entity:entityId:fields` é semeada na hidratação para que pulls repetidos, inclusive após reload, não aumentem a lista.
- **Recusas 4xx:** cada recusa persiste motivo e data/hora (ISO); o banner continua derivando contagem e último motivo dessas entradas.
- **Ciclo de vida:** os avisos são hidratados no boot antes do `mount`; `clearConflicts`/`clearDiscards` limpam UI e IndexedDB e preservam o conjunto de conflitos já avisados na sessão. A hidratação faz merge e normaliza entradas corrompidas, sem derrubar o boot.
- **Banner mobile:** texto e estrutura atuais mantidos (`syncing`/offline/fila, conflitos e recusas), sem bloquear a tela; o botão `ok` chama os handlers assíncronos de limpeza.
- **Testes:** novos casos em `db.test.ts`, `outbox.test.ts`, `status.test.ts` e `sync.test.ts` cobrindo persistência, reidratação em novo boot, limpeza, deduplicação, concorrência no caminho vivo, dados corrompidos e regressão de sync/banner.
- Sem novas dependências, sem alteração de schema/endpoints do servidor e sem mudança no desktop; LWW por campo preservado.

**Como validar**
```bash
npm --prefix frontend test        # 114/114 testes em 9 arquivos
npm --prefix frontend run check   # 0 erros, 0 warnings
bash scripts/check.sh             # OK: crates + SPA verificados
```
Validação manual na PWA mobile: gerar um conflito ou recusa 4xx, recarregar a página e confirmar que o banner aparece preenchido; tocar em `ok` e recarregar novamente para confirmar que o aviso não volta.

**Commits / PR**
- Branch: `kanbot/c-bljai2a6`, commits sobre a base `d23271a` até `f28c5e6`.
- PR ainda não aberto; publicação (push/PR/deploy) não foi executada.

**Riscos e pendências**
- **Fase 5** (delta com log de mudanças): adiada pelo gatilho >2 MB; bundle atual ~581 KB cru / ~122 KB gzip.
- Exibição dos valores campo-a-campo na UI não foi adicionada; os valores ficam persistidos no registro de conflito e os banners mantêm texto e estrutura atuais.
- Rollback simples: redeploy de `d23271a` ou `git revert` de `f28c5e6`, sem migração de banco/servidor; o IndexedDB só ganha chaves em `meta`, compatíveis com cache/fila existentes.
