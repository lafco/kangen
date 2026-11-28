//! Tema do cliente: a paleta Grafite de `frontend/src/app.css`.
//!
//! Os valores são os mesmos da SPA (`:root`), para o nativo e o navegador
//! ficarem lado a lado sem susto.

use gpui::{Pixels, Rgba, px, rgb};

pub fn bg() -> Rgba {
    rgb(0x101012)
}

pub fn panel() -> Rgba {
    rgb(0x18181b)
}

pub fn panel_2() -> Rgba {
    rgb(0x212126)
}

pub fn border() -> Rgba {
    rgb(0x2e2e34)
}

pub fn text() -> Rgba {
    rgb(0xe9e9ec)
}

pub fn muted() -> Rgba {
    rgb(0x8f8f98)
}

pub fn accent() -> Rgba {
    rgb(0xf97316)
}

pub fn danger() -> Rgba {
    rgb(0xff6b6b)
}

pub fn ok() -> Rgba {
    rgb(0x3ddc84)
}

pub fn warn() -> Rgba {
    rgb(0xffcc66)
}

/// Fundo por cima do conteúdo (modal, drag preview).
pub fn overlay() -> Rgba {
    gpui::rgba(0x0000008c)
}

/// Métricas da interface (as mesmas da SPA, em px).
pub mod metrics {
    use super::*;

    pub fn sidebar_width() -> Pixels {
        px(232.)
    }

    pub fn column_width() -> Pixels {
        px(300.)
    }

    pub fn font() -> Pixels {
        px(14.)
    }

    pub fn font_small() -> Pixels {
        px(12.)
    }

    pub fn font_tiny() -> Pixels {
        px(10.)
    }
}

/// Lê a cor que o servidor guarda (`#4f8cff`) e cai no acento se não der.
pub fn parse_hex(color: &str) -> Rgba {
    let hex = color.trim().trim_start_matches('#');
    match hex.len() {
        6 => u32::from_str_radix(hex, 16)
            .map(rgb)
            .unwrap_or_else(|_| accent()),
        3 => {
            let expanded: String = hex.chars().flat_map(|c| [c, c]).collect();
            u32::from_str_radix(&expanded, 16)
                .map(rgb)
                .unwrap_or_else(|_| accent())
        }
        _ => accent(),
    }
}
