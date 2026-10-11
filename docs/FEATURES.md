# Catálogo de recursos (Asana × kanb)

Documento para avaliarmos **evoluções futuras**. A coluna de recursos lista o que
o **Asana** entrega (fonte: páginas oficiais `asana.com/features` e
`asana.com/features/project-management`, consultadas em 2026-10), cruzado com o
que o **kanb** já tem hoje.

> Este é um *catálogo de possibilidades*, não um plano. O que implementar e quando
> é decidido em [`PHASE6.md`](PHASE6.md).

## Legenda

| Símbolo | Significado |
|---|---|
| ✅ | kanb já tem |
| 🟡 | parcial / versão simples |
| ⬜ | candidato (não temos) |
| ➖ | **fora de escopo** no nosso contexto (single-user, local, Tailscale) |

## Nível de tarefa

| Recurso do Asana | kanb | Notas |
|---|---|---|
| Tarefas com prazo e dono | 🟡 | temos prazo/prioridade; "dono" não faz sentido single-user |
| Subtarefas | ➖ | removido; decomposição via **checklist** |
| Subtarefas aninhadas (vários níveis) | ➖ | não fazemos subtarefas |
| Comentários/conversa na tarefa | ✅ | |
| Checklist dentro da tarefa | ✅ | progresso no card, com popover para adicionar/marcar direto (board/calendário) |
| Anexos (arquivos/imagens) | ⬜ | decidir armazenamento (disco local) e limites |
| Histórico/atividade da tarefa | ➖ | removido; dados considerados desnecessários |
| Tarefas recorrentes | ✅ | `daily/weekly/monthly/yearly` + intervalo |
| Etiquetas (tags) | ✅ | |
| Campos personalizados na tarefa | ⬜ | Asana tem ~17 tipos e cores |
| Dependências (bloqueia / bloqueado por) | ⬜ | |
| Marcos (milestones) | ⬜ | |
| Aprovações | ⬜ | |
| Duplicar tarefa | ⬜ | |
| Arquivar (em vez de excluir) | 🟡 | temos exclusão; falta arquivar |
| Tarefa em vários projetos (até 20) | ⬜ | |
| Templates de tarefa | ⬜ | |
| Curtidas, seguidores, @menções | ➖ | dependem de multiusuário |

## Projetos e organização

| Recurso do Asana | kanb | Notas |
|---|---|---|
| Projetos | ✅ | |
| Seções (colunas) | ✅ | |
| Arquivar projeto | ✅ | |
| Etiquetas por projeto | ✅ | |
| Regras por coluna/seção | 🟡 | temos o board; sem automação |
| Campos personalizados de projeto | ⬜ | |
| Templates de projeto | ⬜ | |
| Bundles (processos reutilizáveis) | ⬜ | baixa relevância pessoal |
| Status updates (on track / at risk / …) | ⬜ | |
| Overview/Brief do projeto | 🟡 | temos `description` simples |
| Portfólios | ⬜ | baixa relevância single-user |
| Membros/equipes | ➖ | |

## Visões

| Visão do Asana | kanb | Notas |
|---|---|---|
| Board / Kanban | ✅ | |
| Lista | ⬜ | ordenar/agrupar |
| Calendário | ✅ | mensal por `due_date`; reusa os mesmos cards do board; base p/ feed iCal |
| Linha do tempo (Timeline) | ⬜ | exige data de início |
| Gantt | ⬜ | exige início + dependências |
| Dashboards | ⬜ | |
| Trocar de visão sem duplicar tarefas | 🟡 | Board + Calendário sobre as mesmas tarefas |

## Busca, filtros e organização do dia

| Recurso do Asana | kanb | Notas |
|---|---|---|
| Busca dentro do projeto | ✅ | full-text (tsvector) + substring |
| Busca global (todos os projetos) | ⬜ | |
| Filtros (prioridade, etiqueta, conclusão) | ✅ | |
| Filtros avançados (campos, prazo, etc.) | ⬜ | |
| Buscas/filtros salvos | ⬜ | |
| "Minhas tarefas" (cross-projeto) | ⬜ | útil mesmo single-user |
| Caixa de entrada (Inbox/notificações) | ⬜ | |
| Home (painel inicial) | ⬜ | |
| Quick Add (criação rápida) | ⬜ | |
| Atalhos de teclado | ✅ | soltas para navegar/operar; ver `docs/KEYMAPS.md` |
| Pomodoro / modo foco | ⬜ | Asana tem no app desktop |

## Colaboração e comunicação

| Recurso do Asana | kanb | Notas |
|---|---|---|
| Comentários | ✅ | |
| Anexos | ⬜ | |
| Aprovações | ⬜ | |
| Mensagens/chat, convidados | ➖ | multiusuário |

## Automação e workflows

| Recurso do Asana | kanb | Notas |
|---|---|---|
| Regras (gatilho + condição + ação) | ⬜ | alta complexidade |
| Formulários (intake de trabalho) | ⬜ | |
| Webhooks públicos | ⬜ | |
| API REST própria | 🟡 | temos; falta documentação/estabilidade |

## Relatórios e metas

| Recurso do Asana | kanb | Notas |
|---|---|---|
| Dashboards de relatórios | ⬜ | |
| Metas / OKR | ⬜ | baixa relevância pessoal |
| Workload (carga de trabalho) | ⬜ | |
| Capacidade e planejamento de recursos | ➖ | |
| Timesheets e orçamentos | ⬜ | |

## Apps e acesso

| Recurso do Asana | kanb | Notas |
|---|---|---|
| Web | ✅ | SPA servido pelo backend |
| Desktop (Mac/Windows) | ✅ | Tauri |
| Mobile nativo (iOS/Android) | ⬜ | candidatos: **PWA** ou Tauri mobile |
| Atualização em tempo real | ✅ | WebSocket |
| Integrações (270+) | ➖ | fora de escopo |
| Pomodoro no desktop | ⬜ | |

## Administração e segurança

| Recurso do Asana | kanb | Notas |
|---|---|---|
| Login / SSO / SAML | ➖ | Tailscale + `APP_TOKEN` |
| Papéis e permissões | ➖ | |
| Console de administração | ➖ | |
| Auditoria | ➖ | sem histórico por tarefa |
| Gestão de convidados | ➖ | |

## IA e automação inteligente

| Recurso do Asana | kanb | Notas |
|---|---|---|
| AI Teammates (agentes) | ⬜ | |
| AI Studio (workflows no-code) | ⬜ | |
| Asana Dash (assistente pessoal) | ⬜ | |
| Conectores de IA / MCP | ⬜ | |
| Resumo de projeto por IA | ⬜ | |

## Referência: divisão por planos do Asana

Útil para separar "essencial" de "avançado":

- **Personal:** projetos e tarefas com donos, prazos e **visões core**.
- **Starter:** **Timeline, Gantt, campos personalizados, formulários, regras e
  templates**.
- **Advanced/Enterprise:** **portfólios, metas, dashboards, orçamentos,
  controles de administração e planejamento de recursos**.

## Leitura rápida

- **Já cobrimos** o núcleo do plano *Personal* + etiquetas, comentários,
  checklist, recorrência, busca e tempo real — mais que o tier base.
- **Melhores candidatos** (custo/benefício, single-user): PWA instalável, markdown
  nas notas, busca global, visão **Lista**, **Calendário** + feed iCal,
  **dependências**, **campos personalizados**, **anexos**, "minhas tarefas".
- **Provavelmente não fazem sentido** aqui: SSO/permissões, portfólios, metas,
  convidados, integrações de terceiros, recursos de multiusuário.
