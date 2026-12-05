//! Janela própria do kangen.
//!
//! É o mesmo SPA que o servidor entrega, dentro do webview do sistema
//! (WebKitGTK no Linux, WebView2 no Windows, WKWebView no macOS) — por isso não
//! existe uma segunda interface para manter. O servidor sobe numa thread
//! própria e avisa por canal quando está escutando; a main thread fica com o
//! laço de eventos, que é onde o GTK/Cocoa/Win32 querem rodar.
//!
//! Fechar a janela encerra o processo. Com o `kangen-server.service` no ar, a
//! porta já está ocupada e a janela é só um cliente do servidor do systemd.
//!
//! A janela não tem a barra do sistema: quem move é o grip fino no topo do SPA
//! e quem redimensiona são as bordas de 6 px, os dois por IPC (ver `PONTE_JS`).

use std::sync::mpsc;
use std::time::Duration;

use anyhow::{Context as _, Result, anyhow};
use tao::dpi::{LogicalPosition, LogicalSize};
use tao::event::{Event, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoop, EventLoopBuilder, EventLoopProxy};
use tao::window::{ResizeDirection, Window, WindowBuilder};
use wry::WebViewBuilder;

use crate::config::Config;
use crate::{Abertura, servidor};

/// Tamanho padrão da janela (medido na janela do shell anterior: 1546x968).
const LARGURA: f64 = 1546.0;
const ALTURA: f64 = 968.0;
/// Abaixo disto o layout de duas colunas quebra.
const LARGURA_MINIMA: f64 = 800.0;
const ALTURA_MINIMA: f64 = 600.0;
/// Fundo da janela antes do SPA pintar — o mesmo `--bg` do tema, para não
/// piscar branco no boot.
const FUNDO: wry::RGBA = (0x1b, 0x1d, 0x21, 0xff);
/// App id usado pelo `.desktop` e anunciado à sessão gráfica. Em C, porque vai
/// por `g_set_prgname`/`gdk_set_program_class`.
#[cfg(target_os = "linux")]
const APP_ID: &std::ffi::CStr = c"dev.lafco.kangen";
/// Bridge do SPA para a janela, instalada antes de a página carregar. Existe só
/// no modo janela: o SPA descobre por ela que roda dentro do app.
const PONTE_JS: &str = r#"
window.kangen = Object.freeze({
  mover() { window.ipc.postMessage('mover'); },
  maximizar() { window.ipc.postMessage('maximizar'); },
  redimensionar(direcao) { window.ipc.postMessage('redimensionar:' + direcao); },
});
"#;

/// Evento entregue ao laço por outra thread.
enum Evento {
    /// Ctrl-C ou SIGTERM: fecha a janela e sai.
    Encerrar,
    /// Arraste pedido pelo grip do SPA.
    Mover,
    /// Duplo clique no grip.
    AlternarMaximizado,
    /// Redimensionamento pedido por uma das bordas.
    Redimensionar(ResizeDirection),
}

/// Comando vindo do SPA por `window.ipc.postMessage`. O que não é reconhecido
/// é ignorado: a ponte é a única entrada, mas não vale derrubar a janela por
/// uma mensagem estranha.
fn evento_do_ipc(mensagem: &str) -> Option<Evento> {
    match mensagem {
        "mover" => Some(Evento::Mover),
        "maximizar" => Some(Evento::AlternarMaximizado),
        _ => mensagem
            .strip_prefix("redimensionar:")
            .and_then(direcao_de_redimensionamento)
            .map(Evento::Redimensionar),
    }
}

fn direcao_de_redimensionamento(nome: &str) -> Option<ResizeDirection> {
    Some(match nome {
        "n" => ResizeDirection::North,
        "s" => ResizeDirection::South,
        "e" => ResizeDirection::East,
        "w" => ResizeDirection::West,
        "ne" => ResizeDirection::NorthEast,
        "nw" => ResizeDirection::NorthWest,
        "se" => ResizeDirection::SouthEast,
        "sw" => ResizeDirection::SouthWest,
        _ => return None,
    })
}

/// Abre a janela e roda até ela ser fechada. Não retorna: o laço de eventos do
/// sistema toma a main thread.
pub fn rodar(mut config: Config) -> Result<()> {
    // A janela só carrega loopback. O token não protege contra quem já está na
    // máquina, e mantê-lo ligado faria o SPA abrir com 401 — a menos que a build
    // tenha o `VITE_APP_TOKEN` embutido, que é o caso de quem usa token.
    config.app_token = None;

    let (envio, recepcao) = mpsc::channel::<String>();
    std::thread::Builder::new()
        .name("kangen-server".into())
        .spawn(move || {
            let runtime = crate::runtime();
            if let Err(erro) = runtime.block_on(servidor(config, Abertura::Janela(envio))) {
                tracing::error!("servidor parou: {erro:#}");
            }
        })
        .context("falha ao criar a thread do servidor")?;

    // A URL chega quando o servidor está escutando — ou, no caso normal com o
    // serviço do systemd no ar, quando ele encontra a porta ocupada.
    let url = recepcao
        .recv_timeout(Duration::from_secs(30))
        .map_err(|_| anyhow!("o servidor não subiu em 30 s; veja o log acima"))?;

    preparar_sistema();

    let event_loop = construir_event_loop();
    // O proxy é a única forma de falar com o laço de eventos de outra thread
    // (sinais e IPC); o `Window` em si não é clonável.
    let proxy = event_loop.create_proxy();
    // Quem escuta Ctrl-C/SIGTERM é o runtime tokio do servidor; sem esta
    // escuta a janela ficaria imune ao `systemctl stop`, ao `timeout` e ao
    // Ctrl-C do terminal.
    observar_sinais(event_loop.create_proxy());

    let janela = criar_janela(&event_loop)?;
    let webview = criar_webview(&janela, &url, proxy)?;

    tracing::info!("janela aberta em {url}");

    event_loop.run(move |evento, _, controle| {
        *controle = ControlFlow::Wait;
        match evento {
            Event::WindowEvent {
                event: WindowEvent::CloseRequested,
                ..
            }
            | Event::UserEvent(Evento::Encerrar) => *controle = ControlFlow::Exit,
            Event::UserEvent(Evento::Mover) => {
                // Sem decoração do sistema não existe arraste pela barra: quem
                // move é o grip do SPA, e a posição do ponteiro vem do GTK.
                if let Err(erro) = janela.drag_window() {
                    tracing::debug!("arraste indisponível: {erro}");
                }
            }
            Event::UserEvent(Evento::AlternarMaximizado) => {
                janela.set_maximized(!janela.is_maximized());
            }
            Event::UserEvent(Evento::Redimensionar(direcao)) => {
                if let Err(erro) = janela.drag_resize_window(direcao) {
                    tracing::debug!("redimensionamento indisponível: {erro}");
                }
            }
            _ => {}
        }
        // O webview precisa viver enquanto a janela existir.
        let _ = &webview;
    });
}

/// Fecha a janela quando chega Ctrl-C ou SIGTERM.
fn observar_sinais(proxy: EventLoopProxy<Evento>) {
    let _ = std::thread::Builder::new()
        .name("kangen-sinais".into())
        .spawn(move || {
            crate::runtime().block_on(async {
                #[cfg(unix)]
                {
                    let mut terminar = tokio::signal::unix::signal(
                        tokio::signal::unix::SignalKind::terminate(),
                    )
                    .ok();
                    tokio::select! {
                        _ = tokio::signal::ctrl_c() => {}
                        _ = async {
                            match terminar.as_mut() {
                                Some(sinal) => {
                                    sinal.recv().await;
                                }
                                None => std::future::pending().await,
                            }
                        } => {}
                    }
                }
                #[cfg(not(unix))]
                {
                    let _ = tokio::signal::ctrl_c().await;
                }
            });
            tracing::info!("sinal recebido, encerrando…");
            let _ = proxy.send_event(Evento::Encerrar);
        });
}

/// O laço de eventos precisa da main thread. Sem app id de `GtkApplication` de
/// propósito: com um app id único, uma segunda instância registra o nome no
/// DBus, vira "remota" e o GTK segfalha em `gtk_application_impl_window_added`
/// ao criar a janela. O app id chega à sessão por `g_set_prgname` /
/// `gdk_set_program_class` (ver `preparar_sistema`), como no shell anterior.
fn construir_event_loop() -> EventLoop<Evento> {
    EventLoopBuilder::<Evento>::with_user_event().build()
}

/// No Linux o webview entra como widget GTK dentro da janela: `build(&window)`
/// só aceita X11 e falha no Wayland com "the window handle kind is not
/// supported".
#[cfg(target_os = "linux")]
fn criar_webview(janela: &Window, url: &str, proxy: EventLoopProxy<Evento>) -> Result<wry::WebView> {
    use tao::platform::unix::WindowExtUnix as _;
    use wry::WebViewBuilderExtUnix as _;

    let container = janela
        .default_vbox()
        .context("janela GTK sem container para o webview")?;

    construir_webview(url, proxy)
        .build_gtk(container)
        .context("falha ao criar o webview")
}

#[cfg(not(target_os = "linux"))]
fn criar_webview(janela: &Window, url: &str, proxy: EventLoopProxy<Evento>) -> Result<wry::WebView> {
    construir_webview(url, proxy)
        .build(janela)
        .context("falha ao criar o webview")
}

/// Opções comuns do webview (Linux e demais plataformas): a ponte do SPA e o
/// fundo do tema.
fn construir_webview(url: &str, proxy: EventLoopProxy<Evento>) -> WebViewBuilder<'static> {
    WebViewBuilder::new()
        .with_url(url)
        .with_background_color(FUNDO)
        .with_initialization_script(PONTE_JS)
        .with_ipc_handler(move |pedido| {
            if let Some(evento) = evento_do_ipc(pedido.body()) {
                let _ = proxy.send_event(evento);
            }
        })
}

/// Constrói a janela: tamanho padrão (ou ~92% da tela, se ela for menor),
/// centralizada e com mínimo que não quebra o layout.
fn criar_janela(event_loop: &EventLoop<Evento>) -> Result<Window> {
    let mut largura = LARGURA;
    let mut altura = ALTURA;
    let mut centro = None;

    if let Some(monitor) = event_loop.primary_monitor() {
        let escala = monitor.scale_factor();
        let area = monitor.size().to_logical::<f64>(escala);
        largura = largura.min(area.width * 0.92);
        altura = altura.min(area.height * 0.92);

        let canto = monitor.position().to_logical::<f64>(escala);
        centro = Some(LogicalPosition::new(
            canto.x + (area.width - largura) / 2.0,
            canto.y + (area.height - altura) / 2.0,
        ));
    }

    let mut construtor = WindowBuilder::new()
        .with_title("kangen")
        .with_decorations(DECORACOES)
        .with_inner_size(LogicalSize::new(largura, altura))
        .with_min_inner_size(LogicalSize::new(LARGURA_MINIMA, ALTURA_MINIMA));
    if let Some(posicao) = centro {
        construtor = construtor.with_position(posicao);
    }

    construtor.build(event_loop).context("falha ao abrir a janela")
}

/// Barra do sistema na janela.
///
/// Não tem: quem move a janela é o grip fino do SPA e quem redimensiona são as
/// bordas, os dois por IPC (ver `PONTE_JS`). A exceção é o macOS, onde
/// `drag_resize_window` devolve `NotSupported` e a janela sem barra não seria
/// redimensionável.
const DECORACOES: bool = cfg!(target_os = "macos");

/// Ajustes que precisam acontecer antes de a janela existir.
#[cfg(target_os = "linux")]
fn preparar_sistema() {
    // O GNOME associa janela, nome e ícone pelo app id: no Wayland ele sai do
    // prgname do processo (o nome do binário por padrão) e no X11 do program
    // class. Sem apontar os dois, a janela aparece sem nome nem ícone.
    unsafe {
        g_set_prgname(APP_ID.as_ptr());
        gdk_set_program_class(APP_ID.as_ptr());
    }
    ensure_gtk3_schema_dirs();
}

#[cfg(not(target_os = "linux"))]
fn preparar_sistema() {}

/// Põe os schema dirs da GTK 3 na frente do `XDG_DATA_DIRS`.
///
/// O `<input type="file">` do SPA abre o seletor de arquivos do GTK 3, que monta
/// as próprias GSettings com
/// `g_settings_new("org.gtk.Settings.FileChooser")`. Esse schema mora no pacote
/// da GTK 3, não no `gsettings-desktop-schemas`, e a sessão do GNOME só põe o
/// schema do GTK 4 no `XDG_DATA_DIRS`. Schema ausente em `g_settings_new` é
/// `g_error`, que aborta o processo: clicar em "Imagem" no canvas fechava o app.
///
/// O prefixo vem do `libgtk-3.so.0` já mapeado no processo, então acompanha
/// troca de versão no store sem nenhum caminho cravado no código.
#[cfg(target_os = "linux")]
fn ensure_gtk3_schema_dirs() {
    let Some(dirs) = gtk3_schema_dirs() else {
        return;
    };

    let mut valor = String::new();
    for dir in &dirs {
        valor.push_str(&dir.to_string_lossy());
        valor.push(':');
    }
    // Sem XDG_DATA_DIRS, o padrão da GLib é este.
    valor.push_str(
        std::env::var("XDG_DATA_DIRS")
            .as_deref()
            .unwrap_or("/usr/local/share:/usr/share"),
    );

    // Seguro nesta thread: nada além da inicialização da GUI leu o ambiente.
    std::env::set_var("XDG_DATA_DIRS", valor);
}

/// Diretórios `share/gsettings-schemas/*` da GTK 3 carregada pelo processo.
#[cfg(target_os = "linux")]
fn gtk3_schema_dirs() -> Option<Vec<std::path::PathBuf>> {
    let mapas = std::fs::read_to_string("/proc/self/maps").ok()?;
    // Linha do maps: `endereço perms offset dev inode caminho` — o caminho é o
    // último campo e já vem resolvido para o arquivo real no store.
    let lib = mapas
        .lines()
        .filter_map(|linha| linha.split_whitespace().last())
        .find(|caminho| caminho.starts_with('/') && caminho.contains("/libgtk-3.so.0"))?;

    // `/nix/store/<pkg>/lib/libgtk-3.so.0.x` -> `/nix/store/<pkg>`.
    let prefixo = std::path::Path::new(lib).parent()?.parent()?;

    let mut dirs: Vec<_> = std::fs::read_dir(prefixo.join("share/gsettings-schemas"))
        .ok()?
        .filter_map(Result::ok)
        .map(|entrada| entrada.path())
        .filter(|dir| dir.join("glib-2.0/schemas/gschemas.compiled").is_file())
        .collect();
    dirs.sort();

    (!dirs.is_empty()).then_some(dirs)
}

// Símbolos da GLib/GDK por FFI em vez do crate `gtk` inteiro: as duas
// bibliotecas já vêm linkadas por `wry`/`tao` no Linux.
#[cfg(target_os = "linux")]
#[link(name = "glib-2.0")]
extern "C" {
    fn g_set_prgname(prgname: *const std::ffi::c_char);
}

#[cfg(target_os = "linux")]
#[link(name = "gdk-3")]
extern "C" {
    fn gdk_set_program_class(program_class: *const std::ffi::c_char);
}
