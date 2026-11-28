//! Sidebar: perfil, projetos e o rodapé com o estado da conexão.

use gpui::prelude::*;
use gpui::{AnyElement, Context, ElementId, IntoElement, SharedString, div, px};

use crate::app::KangenApp;
use crate::theme::{self, metrics};

/// Rótulos dos perfis, como a SPA os chama.
fn profile_label(profile: &str) -> &'static str {
    match profile {
        "me" => "Lindo",
        "her" => "Linda",
        "shared" => "Compartilhado",
        "dnd" => "RPG",
        _ => "Outros",
    }
}

pub fn render(app: &KangenApp, cx: &mut Context<KangenApp>) -> AnyElement {
    let current_id = app.current_project_id();

    let mut list = div().flex().flex_col().gap_1().p_2();

    for profile in [None, Some("shared"), Some("me"), Some("her"), Some("dnd")] {
        let projects: Vec<_> = app
            .projects
            .iter()
            .filter(|project| match profile {
                Some(profile) => project.profile == profile,
                None => false,
            })
            .collect();

        if projects.is_empty() {
            continue;
        }

        list = list.child(
            div()
                .px_2()
                .pt_2()
                .text_size(metrics::font_tiny())
                .text_color(theme::muted())
                .child(SharedString::from(profile_label(profile.unwrap_or("")))),
        );

        for project in projects {
            let index = app
                .projects
                .iter()
                .position(|candidate| candidate.id == project.id);
            let is_current = current_id.as_deref() == Some(project.id.as_str());
            let color = theme::parse_hex(&project.color);
            let name = project.name.clone();
            let badge = if project.is_mesa {
                Some("mesa")
            } else if project.is_journal {
                Some("notas")
            } else {
                None
            };

            let mut row = div()
                .id(ElementId::Name(format!("project-{}", project.id).into()))
                .flex()
                .items_center()
                .gap_2()
                .px_2()
                .py_1()
                .rounded_md()
                .cursor_pointer()
                .text_size(metrics::font())
                .hover(|style| style.bg(theme::panel_2()))
                .child(
                    div()
                        .flex_none()
                        .w(px(8.))
                        .h(px(8.))
                        .rounded_full()
                        .bg(color),
                )
                .child(
                    div()
                        .flex_1()
                        .min_w_0()
                        .overflow_hidden()
                        .text_ellipsis()
                        .whitespace_nowrap()
                        .child(SharedString::from(name)),
                );

            if let Some(badge) = badge {
                row = row.child(
                    div()
                        .text_size(metrics::font_tiny())
                        .text_color(theme::muted())
                        .child(SharedString::from(badge)),
                );
            }

            if is_current {
                row = row.bg(theme::panel_2()).text_color(theme::accent());
            }

            list = list.child(row.on_click(cx.listener(move |app, _event, _window, cx| {
                app.select_project(index, cx);
            })));
        }
    }

    div()
        .flex()
        .flex_col()
        .flex_none()
        .w(metrics::sidebar_width())
        .h_full()
        .bg(theme::panel())
        .border_r_1()
        .border_color(theme::border())
        .child(
            div()
                .flex()
                .items_center()
                .justify_between()
                .px_3()
                .py_3()
                .child(
                    div()
                        .text_size(px(15.))
                        .text_color(theme::text())
                        .child("kangen"),
                )
                .child(
                    div()
                        .text_size(metrics::font_tiny())
                        .text_color(theme::muted())
                        .child("gpui"),
                ),
        )
        .child(
            div()
                .id("sidebar-projects")
                .flex_1()
                .min_h_0()
                .overflow_y_scroll()
                .child(list),
        )
        .child(footer(app))
        .into_any_element()
}

fn footer(app: &KangenApp) -> AnyElement {
    let total = app.tasks.len();
    let open = app.tasks.iter().filter(|task| !task.completed).count();
    div()
        .border_t_1()
        .border_color(theme::border())
        .px_3()
        .py_2()
        .text_size(metrics::font_tiny())
        .text_color(theme::muted())
        .child(SharedString::from(format!(
            "{open} abertos · {total} cards"
        )))
        .into_any_element()
}
