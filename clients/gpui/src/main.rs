//! Cliente nativo do kangen em gpui (spike de migração).
//!
//! Fala com o `kangen-server` que já existe: REST para ler e escrever, e o
//! WebSocket de eventos para recarregar quando algo muda em outro cliente.
//!
//! ```sh
//! nix-shell --run 'cargo run'          # no Linux/NixOS (libs de wayland/x11/vulkan)
//! KANGEN_URL=https://host cargo run    # aponta para outro servidor
//! ```

mod api;
mod app;
mod config;
mod model;
mod net;
mod theme;
mod ui;

use gpui::{
    App, Application, Bounds, Focusable as _, TitlebarOptions, WindowBounds, WindowOptions, px,
    size,
};

use app::KangenApp;
use config::Config;
use gpui::prelude::*;

fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "kangen_gpui=info".into()),
        )
        .init();

    let config = Config::from_env();
    tracing::info!(url = %config.base_url, "abrindo o kangen");

    Application::new().run(move |cx: &mut App| {
        // Teclas do campo de texto. Os atalhos do board (`n`, `r`, `j`, `k`,
        // `Esc`) são tratados no `on_key_down` da raiz, que só os aplica quando
        // a modal está fechada.
        cx.bind_keys(ui::text_input::key_bindings());
        cx.activate(true);

        let options = WindowOptions {
            window_bounds: Some(WindowBounds::Windowed(Bounds::new(
                gpui::point(px(60.), px(60.)),
                size(px(1440.), px(900.)),
            ))),
            titlebar: Some(TitlebarOptions {
                title: Some("kangen".into()),
                ..Default::default()
            }),
            ..Default::default()
        };

        let config = config.clone();
        cx.open_window(options, move |window, cx| {
            let app = cx.new(|cx| KangenApp::new(config, cx));
            let focus = app.read(cx).focus_handle(cx);
            window.focus(&focus);
            app
        })
        .expect("janela do kangen");
    });
}
