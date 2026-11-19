//! Shell do kangen.
//!
//! Abre uma janela nativa apontando para o SPA servido pelo `kangen-server`.
//! O endereço em tempo de execução pode ser trocado com `KANGEN_URL`.
//!
//! - Desktop: carrega a raiz (`/`) — o SPA completo.
//! - Mobile (Android/iOS): carrega `/mobile` — a interface da Agenda.
//!
//! Em builds de release (ex.: instalador do Windows gerado no CI), `KANGEN_URL`
//! também é lido em tempo de compilação para virar o endereço padrão. Assim o
//! app instalado abre direto no host do Tailscale, sem precisar de atalho com
//! variável de ambiente.

use std::path::Path;
use tauri::{WebviewUrl, WebviewWindowBuilder};

const DEFAULT_URL: &str = match option_env!("KANGEN_URL") {
    Some(url) => url,
    None => "http://127.0.0.1:8787",
};

/// Id usado pelo `.desktop` (`dev.lafco.kangen.desktop`) e anunciado à sessão
/// gráfica, para o GNOME associar janela, nome e ícone.
#[cfg(target_os = "linux")]
const APP_ID: &str = "dev.lafco.kangen";

/// Tamanho padrão da janela ao abrir (medido na janela atual: 1546×968).
#[cfg(not(any(target_os = "android", target_os = "ios")))]
const DEFAULT_WIDTH: f64 = 1546.0;
#[cfg(not(any(target_os = "android", target_os = "ios")))]
const DEFAULT_HEIGHT: f64 = 968.0;
/// Tamanho mínimo para o layout de duas colunas não quebrar.
#[cfg(not(any(target_os = "android", target_os = "ios")))]
const MIN_WIDTH: f64 = 800.0;
#[cfg(not(any(target_os = "android", target_os = "ios")))]
const MIN_HEIGHT: f64 = 600.0;

/// Ponto de entrada do shell. No desktop é chamado pelo binário (`main.rs`);
/// no mobile, o `mobile_entry_point` gera o entry point que o Gradle/Xcode
/// invocam (Android/iOS compilam este crate como biblioteca).
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // O GTK deriva o `app_id` da janela no Wayland do nome do processo
    // (`g_get_prgname`, por padrão o nome do binário: `kangen-desktop`) e o
    // `WM_CLASS` no X11 do program class. Sem apontar os dois para `APP_ID` o
    // GNOME não encontra o `.desktop` e mostra o app sem nome/ícone corretos.
    #[cfg(target_os = "linux")]
    {
        // Antes de qualquer coisa da GTK: o seletor de arquivos depende disto.
        ensure_gtk3_schema_dirs();
        gtk::glib::set_prgname(Some(APP_ID));
        gtk::init().expect("falha ao inicializar o GTK");
        gdk::set_program_class(APP_ID);
    }

    tauri::Builder::default()
        .setup(move |app| {
            build_window(app)?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("erro ao rodar o kangen");
}

/// Põe os schema dirs da GTK 3 no `XDG_DATA_DIRS`.
///
/// O `<input type="file">` do SPA abre o seletor de arquivos do GTK 3, que
/// monta as próprias GSettings com
/// `g_settings_new("org.gtk.Settings.FileChooser")`. Esse schema fica no pacote
/// da GTK 3, não no `gsettings-desktop-schemas`, e a sessão do GNOME só põe o
/// schema do GTK 4 no `XDG_DATA_DIRS`. Schema ausente em `g_settings_new` é
/// `g_error`, que aborta o processo: clicar em "Imagem" no canvas fechava o
/// app. Um binário Nix não tem wrapper que injete esses caminhos, então eles
/// entram aqui — a mesma coisa que o `scripts/kangen-desktop.sh` faz para quem
/// abre o app pelo atalho.
///
/// O prefixo vem do `libgtk-3.so.0` já mapeado no processo, então acompanha
/// troca de versão no store sem nenhum caminho cravado no código.
#[cfg(target_os = "linux")]
fn ensure_gtk3_schema_dirs() {
    let Some(dirs) = gtk3_schema_dirs() else {
        return;
    };

    let mut value = String::new();
    for dir in &dirs {
        value.push_str(&dir.to_string_lossy());
        value.push(':');
    }
    // Sem XDG_DATA_DIRS, o padrão da GLib é este.
    let fallback = "/usr/local/share:/usr/share";
    value.push_str(&std::env::var("XDG_DATA_DIRS").unwrap_or_else(|_| fallback.into()));

    std::env::set_var("XDG_DATA_DIRS", value);
}

/// Diretórios `share/gsettings-schemas/*` da GTK 3 carregada pelo processo.
#[cfg(target_os = "linux")]
fn gtk3_schema_dirs() -> Option<Vec<std::path::PathBuf>> {
    let maps = std::fs::read_to_string("/proc/self/maps").ok()?;
    // Linha do maps: `endereço perms offset dev inode caminho` — o caminho é o
    // último campo e já vem resolvido para o arquivo real no store.
    let lib = maps
        .lines()
        .filter_map(|line| line.split_whitespace().last())
        .find(|path| path.starts_with('/') && path.contains("/libgtk-3.so.0"))?;

    // `/nix/store/<pkg>/lib/libgtk-3.so.0.x` -> `/nix/store/<pkg>`.
    let prefix = Path::new(lib).parent()?.parent()?;

    let mut dirs: Vec<_> = std::fs::read_dir(prefix.join("share/gsettings-schemas"))
        .ok()?
        .filter_map(Result::ok)
        .map(|entry| entry.path())
        .filter(|dir| dir.join("glib-2.0/schemas/gschemas.compiled").is_file())
        .collect();
    dirs.sort();

    (!dirs.is_empty()).then_some(dirs)
}

/// URL carregada pelo shell, conforme a plataforma.
fn resolve_url() -> tauri::Url {
    let base = std::env::var("KANGEN_URL").unwrap_or_else(|_| DEFAULT_URL.to_string());
    let mut parsed: tauri::Url = base.parse().expect("KANGEN_URL inválida");

    if cfg!(any(target_os = "android", target_os = "ios")) {
        // A versão mobile abre direto na Agenda (em `/mobile`).
        return parsed.join("mobile").expect("KANGEN_URL inválida");
    }

    // Desktop: no Linux a janela não tem decoração nativa, então o SPA mostra
    // a faixa de arraste ao receber `?desktop=1`. No Windows a barra nativa já
    // resolve isso, então não ativamos a faixa.
    if !cfg!(target_os = "windows") {
        parsed.query_pairs_mut().append_pair("desktop", "1");
    }
    parsed
}

/// No mobile o tamanho é controlado pelo sistema; só abrimos a WebView.
#[cfg(any(target_os = "android", target_os = "ios"))]
fn build_window(app: &tauri::App) -> tauri::Result<()> {
    let url = resolve_url();

    WebviewWindowBuilder::new(app, "main", WebviewUrl::External(url))
        .title("kangen")
        .build()?;

    Ok(())
}

/// No desktop aplicamos tamanho, centralização e decoração conforme a plataforma.
#[cfg(not(any(target_os = "android", target_os = "ios")))]
fn build_window(app: &tauri::App) -> tauri::Result<()> {
    let url = resolve_url();

    // Em telas menores que o tamanho padrão, abre com ~92% do monitor
    // para a janela não nascer maior que a área útil.
    let mut width = DEFAULT_WIDTH;
    let mut height = DEFAULT_HEIGHT;
    if let Ok(Some(monitor)) = app.primary_monitor() {
        let scale = monitor.scale_factor();
        let available_width = f64::from(monitor.size().width) / scale;
        let available_height = f64::from(monitor.size().height) / scale;
        width = width.min(available_width * 0.92);
        height = height.min(available_height * 0.92);
    }

    // No Linux a janela não tem decoração nativa e é movida pela faixa
    // de arraste do SPA (`data-tauri-drag-region`). No Windows mantemos a
    // barra nativa, que é mais familiar para quem não é desenvolvedor.
    let mut builder = WebviewWindowBuilder::new(app, "main", WebviewUrl::External(url))
        .title("kangen")
        .inner_size(width, height)
        .min_inner_size(MIN_WIDTH, MIN_HEIGHT)
        .center()
        .decorations(cfg!(target_os = "windows"));

    // Usa explicitamente o ícone embutido (o mesmo do favicon/app).
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone())?;
    }

    builder.build()?;

    Ok(())
}
