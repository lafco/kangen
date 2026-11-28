//! Peças pequenas de interface reaproveitadas pelas telas.

use gpui::prelude::*;
use gpui::{Div, ElementId, SharedString, Stateful, div};

use crate::theme::{self, metrics};

/// Botão neutro (equivalente ao `button` da SPA).
pub fn button(id: impl Into<ElementId>, label: impl Into<SharedString>) -> Stateful<Div> {
    div()
        .id(id)
        .flex()
        .items_center()
        .justify_center()
        .gap_1()
        .px_3()
        .py_1()
        .rounded_md()
        .border_1()
        .border_color(theme::border())
        .bg(theme::panel_2())
        .text_color(theme::text())
        .text_size(metrics::font_small())
        .cursor_pointer()
        .hover(|style| style.bg(theme::border()).border_color(theme::muted()))
        .child(label.into())
}

/// Botão de destaque (ação principal da tela).
pub fn primary_button(id: impl Into<ElementId>, label: impl Into<SharedString>) -> Stateful<Div> {
    div()
        .id(id)
        .flex()
        .items_center()
        .justify_center()
        .px_3()
        .py_1()
        .rounded_md()
        .bg(theme::accent())
        .text_color(gpui::white())
        .text_size(metrics::font_small())
        .cursor_pointer()
        .hover(|style| style.opacity(0.9))
        .child(label.into())
}

/// Botão sem fundo (fechar, cancelar).
pub fn ghost_button(id: impl Into<ElementId>, label: impl Into<SharedString>) -> Stateful<Div> {
    div()
        .id(id)
        .flex()
        .items_center()
        .px_2()
        .py_1()
        .rounded_md()
        .text_color(theme::muted())
        .text_size(metrics::font_small())
        .cursor_pointer()
        .hover(|style| style.bg(theme::panel_2()).text_color(theme::text()))
        .child(label.into())
}

/// Balão de metadado do cartão (data, checklist, filhos).
pub fn badge(text: impl Into<SharedString>, color: gpui::Rgba) -> Div {
    div()
        .flex()
        .items_center()
        .px_1()
        .rounded_full()
        .border_1()
        .border_color(color)
        .text_color(color)
        .text_size(metrics::font_tiny())
        .child(text.into())
}
