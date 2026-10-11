# kanb — Atalhos de teclado (keymaps)

Fluxos pensados para operar o app **só com o teclado**. As teclas "soltas" só
funcionam quando o foco **não** está num campo de digitação.

> O botão **⌨** no canto inferior direito (ou a tecla `?`) abre esta lista a
> qualquer momento.

## Regras de contexto

- Ignorados quando o foco está em `input`, `textarea`, `select` ou `contenteditable`.
- Ignorados com `Ctrl`/`Cmd`/`Alt` pressionados.
- Desativados enquanto o **modal de edição** está aberto (ele tem atalhos próprios).
- `Esc` fecha a sobreposição atual (command palette → ajuda → popover → modal).

## Global

| Tecla | Ação |
|---|---|
| `Ctrl/Cmd+K` | Abre/fecha o **command palette** |
| `?` | Abre/fecha a ajuda de atalhos |
| `/` | Foca a busca (troca para o Board se estiver no Calendário) |
| `b` | Visão **Board** |
| `c` | Visão **Calendário** |
| `n` | **Nova tarefa** (abre o composer no Inbox) |

## Cursor de card

Um card fica **selecionado** (borda destacada). Clicar ou navegar define o cursor.

| Tecla | Ação |
|---|---|
| `j` / `k` | Próximo / anterior card (no Calendário: por ordem de vencimento) |
| `h` / `l` | Coluna anterior / próxima (Board) |
| `Enter` | Abrir a tarefa |
| `x` | Concluir / reabrir |
| `t` | Abrir o checklist do card |
| `[` / `]` | Mover para a seção anterior / próxima |
| `Delete` / `Backspace` | Remover (com confirmação) |

> **Planejado:** `d` (vencimento) e `p` (prioridade), abrindo o modal já no campo.

## Compositores e modal (já implementado)

| Contexto | Tecla | Ação |
|---|---|---|
| Compositor (card / seção / projeto / dia) | `Enter` | Confirma |
| Compositor | `Shift+Enter` | Quebra de linha |
| Compositor | `Esc` | Cancela |
| Modal | `Enter` | Próximo campo de digitação |
| Modal | `Ctrl/Cmd+Enter` | Campo anterior |
| Modal | `Shift+Enter` (em `textarea`) | Quebra de linha |
| Modal | `Esc` | Salva (se alterado) e fecha |
| Popover do checklist | `Enter` | Adiciona item e mantém o foco |
| Popover do checklist | `Esc` | Fecha |
