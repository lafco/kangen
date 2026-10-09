//! Shell desktop do kanb.
//!
//! Abre uma janela nativa apontando para o SPA servido pelo `kanb-server`
//! (por padrão `http://127.0.0.1:8787`). O endereço pode ser trocado com a
//! variável de ambiente `KANB_URL` — útil para apontar para o host do Tailscale.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::{WebviewUrl, WebviewWindowBuilder};

const DEFAULT_URL: &str = "http://127.0.0.1:8787";

fn main() {
    let url = std::env::var("KANB_URL").unwrap_or_else(|_| DEFAULT_URL.to_string());

    tauri::Builder::default()
        .setup(move |app| {
            let parsed: tauri::Url = url.parse().expect("KANB_URL inválida");

            WebviewWindowBuilder::new(app, "main", WebviewUrl::External(parsed))
                .title("kanb")
                .inner_size(1200.0, 800.0)
                .build()?;

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("erro ao rodar o kanb");
}
