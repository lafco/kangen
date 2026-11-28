# kangen no gpui (cliente nativo)

Cliente nativo do kangen escrito em [gpui](https://gpui.rs), o framework de UI
do Zed. É o spike da migração avaliada em
[`~/epics/kangen-gpui/plano.md`](file:///home/lafco/epics/kangen-gpui/plano.md):
fala com o `kangen-server` que já existe (REST + WebSocket), sem mudar nada no
backend.

Não substitui a SPA. Web, PWA, Android e o app Windows continuam servidos por
`frontend/`.

## O que já funciona

- Janela única, tema Grafite igual ao da SPA.
- Sidebar com os projetos da API, agrupados por perfil, com cor e badge de
  `mesa`/`notas`.
- Board com colunas por seção (Inbox primeiro), cartões na ordem de `position`.
- Cartão com título, preview da nota, balão de data (atrasado/hoje/futuro),
  checklist, filhos, encontro, ouro, chips de categoria e cor do projeto.
- Arrastar cartão entre colunas e reordenar dentro da coluna (`PATCH /tasks/{id}`
  com `section_id` + `position` fracionária).
- Modal de tarefa: criar, editar título/notas/vencimento, concluir/reabrir,
  apagar.
- WebSocket: recarrega o projeto aberto quando algo muda em outro cliente.
- Atalhos: `n` nova tarefa, `j`/`k` percorre cartões, `Enter` abre/salva,
  `Espaço` conclui, `Ctrl/Cmd + ←/→` muda o cartão de coluna, `Tab` anda entre
  os campos da modal, `Esc` fecha, `r` recarrega.

## O que não tem (de propósito)

Agenda/calendário, canvas, plantas, journal, o vertical do RPG (fichas, Mesa,
bestiário, combate), edição rica de notas (o campo é texto puro, sem markdown),
acessibilidade e instalador.

## Rodar

```sh
# Linux/NixOS: o shell.nix traz wayland/x11/xkbcommon/vulkan.
cd clients/gpui
nix-shell --run 'cargo run'

# fora do NixOS:
cargo run
```

Variáveis de ambiente:

| Variável | Padrão | Descrição |
|---|---|---|
| `KANGEN_URL` | `http://127.0.0.1:8787` | servidor (o WebSocket sai daqui) |
| `KANGEN_TOKEN` | — | token do `APP_TOKEN`, se o servidor exigir |
| `RUST_LOG` | `kangen_gpui=info` | log |

## Testes

```sh
cargo test          # 11 testes de lógica (posições, datas, preview de nota)
cargo clippy --all-targets
```

## Por que um workspace separado

O gpui arrasta ~700 crates (blade, cosmic-text, taffy, resvg…). Este diretório
tem `Cargo.lock` próprio e está no `exclude` do workspace da raiz, como
`frontend/src-tauri`: o build do servidor não paga esse custo.

Dois ajustes são obrigatórios para compilar com o gpui 0.2.2:

1. `vendor/xattr` — o `xattr 0.2.3` (via `zed-async-tar` → `gpui_http_client`)
   usa `libc::ENOATTR`, que o libc moderno removeu no Linux. A cópia local
   troca por `ENODATA` e entra por `[patch.crates-io]`.
2. `gpui_platform` (que o README do gpui manda usar) não está publicado: a
   entrada é `gpui::Application::new().run(...)`, a API do crate publicado.

## Limitações conhecidas

- **Troca de foco + digitação imediata.** O gpui registra o handler de texto
  durante o *paint*; quando o foco muda, o handler só troca no frame seguinte.
  Aqui o campo carrega um id que muda com o foco (`titulo-on` / `titulo-off`)
  justamente para forçar o repaint do elemento. Mesmo assim, um texto enviado
  no mesmo milissegundo da troca pode cair no campo anterior — em uso normal
  (teclado) não aparece.
- **Sem IME testado.** Acentos e cedilha digitados direto funcionam; composição
  por IME (japonês, coreano, teclas mortas) não foi exercitada.
- **Teste de mouse/arraste só por unidade.** O sandbox de desenvolvimento
  (sway headless + lavapipe) não entrega eventos de ponteiro ao gpui, então o
  arraste foi validado pela matemática (`drop_index`, `position_between`) e o
  caminho de clique pelos atalhos equivalentes. Testar com mouse na sessão real.
- **Sem scroll horizontal de teclado** e sem barra de rolagem visível (a SPA
  também esconde as barras).
