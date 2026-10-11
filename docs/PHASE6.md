# Fase 6 — Definição de escopo (a decidir)

> ⚠️ Esta fase estava **deferida de propósito**. Este documento é o *brainstorm*
> para decidirmos o que entra **antes** de implementar. Nada aqui deve ser
> codificado sem escolha explícita.

## Como decidir

Para cada item avaliamos **valor** (1–5, para uso pessoal no dia a dia) e
**esforço** (P ≈ pequeno, M ≈ médio, G ≈ grande). Também marcamos **dependências**
e **decisões em aberto**.

## Mapa de candidatos

### Visões
| Item | Valor | Esforço | Notas |
|---|---|---|---|
| **Lista** (flat, ordenável, agrupável) | 5 | P–M | Reaproveita a API de tasks; agrupar por seção/etiqueta/prioridade |
| **Calendário** (por `due_date`) | 4 | M | Vira base para feed iCal |
| **Swimlanes** no board | 3 | P–M | Faixas por etiqueta/prioridade |
| **Timeline / Gantt** | 3 | G | Precisa de data de **início** (hoje só `due_date`) |
| **Busca global** (cross-project) | 4 | P–M | Hoje a busca é por projeto |

### Organização e produtividade
| Item | Valor | Esforço | Notas |
|---|---|---|---|
| **Campos customizados** (texto, número, data, select, check, moeda) | 4 | G | `field_defs` + `field_values`; decidir se entram em filtros/cards |
| **Dependências** (bloqueia / bloqueado por) | 3 | M | Decidir se bloqueia conclusão de verdade |
| ✅ **Recorrência** (implementado) | 3 | M | Presets `daily/weekly/monthly/yearly` + intervalo; modelo **avança ao concluir**
| **Templates de projeto** | 3 | P–M | Salvar projeto como modelo e criar a partir dele |
| **Import/Export** (JSON, CSV) | 3 | P–M | Backup portável; talvez importar do Trello |
| **Time tracking** (estimativa + registros) | 2 | M | |
| **Ações em lote** (mover/concluir/etiquetar várias) | 3 | M | Seleção múltipla |
| **Arquivar / lixeira** de tasks | 3 | P | Hoje só remove de fato |
| **Duplicar** task/projeto | 3 | P | |

### Conforto / experiência
| Item | Valor | Esforço | Notas |
|---|---|---|---|
| **PWA instalável** (manifest + service worker) | 5 | P | Ótimo p/ celular via Tailscale sem app |
| **Renderizar markdown** nas notas | 4 | P | Notas já são markdown, hoje aparecem cru |
| **Lembretes/notificações** | 4 | M | Canal: in-app (WebSocket) vs **ntfy** vs e-mail |
| **Tema claro** | 2 | P | Hoje é dark fixo |
| **Atalhos de teclado / quick-add** | 3 | P–M | |
| **Feed iCal** (assinar no celular) | 3 | P–M | Depende do Calendário |
| **Feed de atividade global** | 2 | P | |
| **Undo** | 3 | M | |

### Ainda em aberto (decisão antiga)
- **Offline-first** (editar sem rede e sincronizar): G. Muda o design do cliente
  (fila de mutações + resolução de conflitos). Hoje é **online no tailnet**.

## Sequência sugerida

- **6a — Conforto diário (rápido, alto retorno):** PWA, markdown nas notas,
  busca global, arquivar/lixeira + duplicar, tema claro, atalhos básicos.
- **6b — Organização:** Visão **Lista** (agrupar/ordenar), swimlanes,
  **campos customizados**, **templates**, **import/export**.
- **6c — Tempo:** **Calendário** (+ feed iCal), **dependências**, **recorrência**,
  **lembretes**, **time tracking**.
- **6d — Grandes:** Timeline/Gantt, **anexos** completos, offline-first (se confirmado).

## Decisões tomadas

- **Recorrência** (implementada):
  - Modelo **"avança ao concluir"** — uma única tarefa cuja `due_date` é
    recalculada ao ser concluída (o card **não** fecha). Para encerrar, remova a
    recorrência e conclua.
  - Presets `daily` / `weekly` / `monthly` / `yearly` + **intervalo** ("a cada N").
  - Sem RRULE/BYDAY por ora (ex.: "toda segunda e quarta"); pode ser adicionado depois.
  - Sem geração de instâncias/histórico por ocorrência (modelo alternativo, se um dia fizer falta).

- **Calendário** (implementado):
  - Visão mensal (domingo primeiro) que reusa os **mesmos cards** do board.
  - Só entram tarefas com `due_date`.
  - Arrastar um card para um dia define a `due_date`; concluir/editar refletem em
    todas as visões (mesmo store). Base para o futuro feed iCal.

## Decisões que preciso de você

1. **Prioridade**: começamos pelo **6a** (recomendado) ou você quer puxar algo do 6b/6c primeiro?
2. **Anexos**: ainda entram? Se sim: disco local (padrão) + limite de tamanho e tipos?
3. **Notificações**: in-app (sino via WebSocket), **ntfy**, e-mail… qual canal?
4. **Recorrência**: presets simples (diária/semanal/mensal) ou RRULE completo?
5. **Dependências**: devem **bloquear** a conclusão da tarefa ou só sinalizar?
6. **Offline-first**: é requisito de verdade ou seguimos online-only?
7. **Timeline/Gantt**: entra? (exige adicionar data de **início** às tarefas)
