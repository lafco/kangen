# App com janela própria, sem segunda base de código

O kangen hoje só abre no navegador: o binário sobe o servidor e chama
`xdg-open`/`start`/`open` (ver `crates/server/src/main.rs`). O objetivo é ter
janela própria sem manter duas interfaces.

## Restrição que decide a rota

O requisito é **um código só, servindo porta e janela**. Isso elimina a
reescrita em gpui: o gpui (o spike em `clients/gpui`, ~3.5 mil linhas, só
board/card/editor/sidebar) não gera alvo web, então o navegador continuaria
dependendo do Svelte. Seriam duas UIs: ~22 mil linhas de Svelte (~24 mil com o
mobile) para manter em paralelo, e cada recurso novo feito duas vezes.

O único arranjo em que a janela e o navegador rodam o mesmo código é a janela
ser um webview carregando o mesmo SPA que o servidor já entrega. Foi o que o
shell Tauri fez até a versão 0.4 (commits `859fc48`, `617701a`, `e180e90`), e
ele foi removido em `b2a6139` junto com o app mobile do Tauri, não por falha de
arquitetura.

## Rota escolhida: wry + tao como feature do binário

`wry` é o webview que o Tauri embrulha; `tao` é o gerenciador de janela que ele
embrulha. Usados direto, dispensam tauri-cli, `tauri.conf.json`, um segundo
workspace Cargo e um `Cargo.lock` de 4 mil linhas. O que se perde é o
empacotamento do Tauri (NSIS/deb/AppImage, updater, tray), e isso o repositório
já resolve por outro caminho: `deploy/install.sh`, `scripts/package.sh`,
`scripts/install-windows.ps1` e `scripts/update-all.sh`.

| | agora | com a feature `janela` |
|---|---|---|
| `kangen` | servidor + navegador | igual |
| `kangen --janela` | não existe | servidor + janela nativa |

Um workspace, um `cargo build`, um binário. O SPA não muda.

### Como a janela se liga ao servidor

O recurso do WebSocket já obriga a existir um socket de verdade, então janela e
API falam pelo mesmo `127.0.0.1:8787`:

1. `--janela` tenta subir o servidor no processo (o caminho de boot de hoje).
2. Se a porta estiver ocupada — caso normal nesta máquina, com o
   `kangen-server.service` de pé — a janela apenas carrega
   `http://127.0.0.1:8787` e não toca no banco. Esse ramo já existe
   (`AddrInUse`) e hoje abre o navegador.
3. Fechar a janela encerra o processo; com o serviço do systemd no ar, nada cai.

`APP_TOKEN`: quando o processo sobe o próprio servidor em loopback no modo
janela, ele ignora o token (só loopback alcança). Quando se anexa a um servidor
que exige token, o SPA precisa do `VITE_APP_TOKEN` compilado — como já é hoje.

### O que a janela tem na fase 1

- Título `kangen`, 1546x968 (padrão medido na janela antiga), mínimo 800x600,
  centralizada, decoração nativa do sistema.
- `gtk::glib::set_prgname("dev.lafco.kangen")` e `gdk_set_program_class` antes
  do GTK subir: sem isso o GNOME não associa a janela ao `.desktop` e ela
  aparece sem nome e sem ícone (foi o bug de `617701a`).
- Schema do GTK 3 no `XDG_DATA_DIRS`, lido do próprio `/proc/self/maps` (de
  `e180e90`): sem ele, `<input type=file>` no canvas chamava `g_error` e
  **fechava o app inteiro** ao escolher imagem.

Fora da fase 1: janela sem decoração com faixa de arraste própria (`window.drag_window()`
via IPC; o SPA já tem a faixa pronta atrás de `?desktop=1`), lembrar tamanho e
posição, instância única focando a janela existente, Ctrl+Q, bandeja.

## Fases

| Fase | O que | Estado |
|---|---|---|
| 1 | feature `janela` + `janela.rs` + `shell.nix` + `--janela` | feito |
| 2 | empacotamento: `kangen.desktop` com `Exec=kangen --janela`, `build.sh --janela`, `update-all.sh`, lançadores do Windows | feito |
| 3 | janela sem decoração com arraste por IPC, tamanho lembrado, ícone no Windows/macOS, asset de release só da janela | opcional |
| 4 | Tauri de volta **só** se instalador nativo e auto-update entrarem no escopo | opcional |

### Release x build local

O binário publicado continua saindo **sem** a feature: com ela o executável
passa a exigir WebKitGTK no Linux, e o pacote hoje promete "nenhum requisito".
Quem quer a janela compila na própria máquina — `scripts/build.sh --release
--embed --janela` (entra no `nix-shell` sozinho) ou `scripts/update-all.sh`, que
usa a janela quando ela compila e cai para o navegador quando não. Um asset
separado por alvo resolve a distribuição disso na fase 3.

O pacote descobre se o binário tem a janela por `kangen --help`: a linha do
`--janela` só aparece na build que a tem. É isso que decide se o
`kangen.desktop`, o `kangen.bat` e o `kangen.vbs` chamam o app com ou sem a
flag — sem script duplicado por variante.

Na fase 1 o webview do Linux entra como widget GTK (`build_gtk` com o
`default_vbox` do tao): `WebViewBuilder::build(&window)` só aceita X11 e falha no
Wayland com *the window handle kind is not supported*.

Duas armadilhas custaram depuração e estão resolvidas assim:

- **app id por `GtkApplication` segfalha na segunda instância.** Com
  `EventLoopBuilder::with_app_id`, a primeira janela registra
  `dev.lafco.kangen` no DBus; a segunda vira aplicação "remota" e o GTK quebra
  em `gtk_application_impl_window_added` ao criar a janela. O app id vai por
  `g_set_prgname` + `gdk_set_program_class` (FFI, como no shell anterior) e o
  laço de eventos é um `EventLoop` comum, sem nome único — duas janelas
  convivem.
- **`--janela` ignorava Ctrl-C/SIGTERM.** Quem instala o handler desses sinais é
  o runtime tokio do servidor, então o laço do GTK nunca via nada: o processo
  ficava imune a `timeout`, `systemctl stop` e Ctrl-C. O modo janela agora
  escuta os dois sinais por conta própria e encerra o laço com código 0.

## Riscos conhecidos

- **NixOS**: o binário linka o webkit do store. Funciona enquanto o path existir
  (o tarball atual já assume isso). Compilar exige `nix-shell` na raiz.
- **WebKitGTK e composição**: `WEBKIT_DISABLE_COMPOSITING_MODE=1` no `shell.nix`;
  em NVIDIA pode precisar de `WEBKIT_DISABLE_DMABUF_RENDERER=1`.
- **CSS**: o store tem WebKitGTK 2.52, que entende `:has()`, `dialog` e popover.
  Não há `backdrop-filter`, `@container` nem view transitions no SPA.
- **gpui**: o spike em `clients/gpui` continua válido como experimento, fora do
  escopo deste plano.
