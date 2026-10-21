//! Shell desktop do kangen.
//!
//! Abre uma janela nativa apontando para o SPA servido pelo `kangen-server`
//! (por padrão `http://127.0.0.1:8787`). O endereço pode ser trocado com a
//! variável de ambiente `KANGEN_URL` — útil para apontar para o host do Tailscale.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::{WebviewUrl, WebviewWindowBuilder};

const DEFAULT_URL: &str = "http://127.0.0.1:8787";

/// Tamanho padrão da janela ao abrir (medido na janela atual: 1546×968).
const DEFAULT_WIDTH: f64 = 1546.0;
const DEFAULT_HEIGHT: f64 = 968.0;
/// Tamanho mínimo para o layout de duas colunas não quebrar.
const MIN_WIDTH: f64 = 800.0;
const MIN_HEIGHT: f64 = 600.0;

fn main() {
    let url = std::env::var("KANGEN_URL").unwrap_or_else(|_| DEFAULT_URL.to_string());

    tauri::Builder::default()
        .setup(move |app| {
            let mut parsed: tauri::Url = url.parse().expect("KANGEN_URL inválida");
            // Sinaliza ao SPA que a página está rodando dentro do app desktop.
            parsed.query_pairs_mut().append_pair("desktop", "1");

            // `decorations(false)` remove a barra de título do GNOME. A janela é
            // movida pela faixa de arraste do SPA (`data-tauri-drag-region`).
            let mut builder = WebviewWindowBuilder::new(app, "main", WebviewUrl::External(parsed))
                .title("kangen")
                .inner_size(DEFAULT_WIDTH, DEFAULT_HEIGHT)
                .min_inner_size(MIN_WIDTH, MIN_HEIGHT)
                .center()
                .decorations(false);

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
