//! Shell desktop do kangen.
//!
//! Abre uma janela nativa apontando para o SPA servido pelo `kangen-server`.
//! O endereço em tempo de execução pode ser trocado com `KANGEN_URL`.
//!
//! Em builds de release (ex.: instalador do Windows gerado no CI), `KANGEN_URL`
//! também é lido em tempo de compilação para virar o endereço padrão. Assim o
//! app instalado abre direto no host do Tailscale, sem precisar de atalho com
//! variável de ambiente.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::{WebviewUrl, WebviewWindowBuilder};

const DEFAULT_URL: &str = match option_env!("KANGEN_URL") {
    Some(url) => url,
    None => "http://127.0.0.1:8787",
};

/// Id usado pelo `.desktop` (`dev.lafco.kangen.desktop`) e anunciado à sessão
/// gráfica, para o GNOME associar janela, nome e ícone.
const APP_ID: &str = "dev.lafco.kangen";

/// Tamanho padrão da janela ao abrir (medido na janela atual: 1546×968).
const DEFAULT_WIDTH: f64 = 1546.0;
const DEFAULT_HEIGHT: f64 = 968.0;
/// Tamanho mínimo para o layout de duas colunas não quebrar.
const MIN_WIDTH: f64 = 800.0;
const MIN_HEIGHT: f64 = 600.0;

fn main() {
    // O GTK deriva o `app_id` da janela no Wayland do nome do processo
    // (`g_get_prgname`, por padrão o nome do binário: `kangen-desktop`) e o
    // `WM_CLASS` no X11 do program class. Sem apontar os dois para `APP_ID` o
    // GNOME não encontra o `.desktop` e mostra o app sem nome/ícone corretos.
    #[cfg(target_os = "linux")]
    {
        gtk::glib::set_prgname(Some(APP_ID));
        gtk::init().expect("falha ao inicializar o GTK");
        gdk::set_program_class(APP_ID);
    }

    let url = std::env::var("KANGEN_URL").unwrap_or_else(|_| DEFAULT_URL.to_string());

    tauri::Builder::default()
        .setup(move |app| {
            let mut parsed: tauri::Url = url.parse().expect("KANGEN_URL inválida");
            // No Linux a janela não tem decoração nativa: o SPA mostra a faixa de
            // arraste quando recebe `?desktop=1`. No Windows a barra nativa já
            // resolve isso, então não ativamos a faixa.
            if !cfg!(target_os = "windows") {
                parsed.query_pairs_mut().append_pair("desktop", "1");
            }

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
            let mut builder = WebviewWindowBuilder::new(app, "main", WebviewUrl::External(parsed))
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
        })
        .run(tauri::generate_context!())
        .expect("erro ao rodar o kangen");
}
