//! Modal de tarefa: criar, editar, concluir e apagar um cartão.

use gpui::prelude::*;
use gpui::{AnyElement, Context, Entity, IntoElement, MouseButton, SharedString, Window, div, px};

use crate::app::KangenApp;
use crate::theme::{self, metrics};
use crate::ui::text_input::TextInput;
use crate::ui::widgets::{button, ghost_button, primary_button};

pub struct Editor {
    /// `None` = cartão novo.
    pub task_id: Option<String>,
    pub project_id: String,
    pub section_id: Option<String>,
    pub title: Entity<TextInput>,
    pub notes: Entity<TextInput>,
    pub due: Entity<TextInput>,
    pub completed: bool,
    pub saving: bool,
    pub error: Option<String>,
}

impl Editor {
    #[allow(clippy::too_many_arguments)]
    pub fn new(
        task_id: Option<String>,
        project_id: String,
        section_id: Option<String>,
        title: impl Into<SharedString>,
        notes: impl Into<SharedString>,
        due: impl Into<SharedString>,
        completed: bool,
        cx: &mut Context<KangenApp>,
    ) -> Self {
        Self {
            task_id,
            project_id,
            section_id,
            title: cx
                .new(|cx| TextInput::new("titulo", "o que precisa ser feito", title, false, cx)),
            notes: cx
                .new(|cx| TextInput::new("notas", "uma nota para você mesmo", notes, true, cx)),
            due: cx.new(|cx| TextInput::new("vencimento", "AAAA-MM-DD", due, false, cx)),
            completed,
            saving: false,
            error: None,
        }
    }
}

pub fn render(
    app: &KangenApp,
    _window: &mut Window,
    cx: &mut Context<KangenApp>,
) -> Option<AnyElement> {
    let editor = app.editor.as_ref()?;

    let is_new = editor.task_id.is_none();
    let heading = if is_new {
        "nova tarefa"
    } else {
        "editar tarefa"
    };
    let saving = editor.saving;

    let field = |label: &'static str, input: Entity<TextInput>, multiline: bool| {
        let mut box_style = div()
            .flex()
            .flex_col()
            .gap_1()
            .px_2()
            .py_1()
            .rounded_md()
            .bg(theme::panel_2())
            .border_1()
            .border_color(theme::border());

        if multiline {
            box_style = box_style.min_h(px(120.));
        }

        div()
            .flex()
            .flex_col()
            .gap_1()
            .child(
                div()
                    .text_size(metrics::font_tiny())
                    .text_color(theme::muted())
                    .child(label),
            )
            .child(box_style.child(input))
    };

    let mut actions = div()
        .flex()
        .items_center()
        .gap_2()
        .child(
            primary_button("save-task", if saving { "salvando…" } else { "salvar" }).on_click(
                cx.listener(|app, _event, _window, cx| {
                    app.save_editor(cx);
                }),
            ),
        )
        .child(
            ghost_button("cancel-task", "cancelar").on_click(cx.listener(
                |app, _event, _window, cx| {
                    app.close_editor(cx);
                },
            )),
        );

    if !is_new {
        let toggle_label = if editor.completed {
            "reabrir"
        } else {
            "concluir"
        };
        actions = actions
            .child(button("toggle-task", toggle_label).on_click(cx.listener(
                |app, _event, _window, cx| {
                    app.toggle_from_editor(cx);
                },
            )))
            .child(div().flex_1())
            .child(
                button("delete-task", "apagar")
                    .text_color(theme::danger())
                    .on_click(cx.listener(|app, _event, _window, cx| {
                        app.delete_from_editor(cx);
                    })),
            );
    }

    let footprint = editor
        .section_id
        .as_ref()
        .and_then(|section_id| {
            app.sections
                .iter()
                .find(|section| &section.id == section_id)
        })
        .map(|section| section.name.clone())
        .unwrap_or_else(|| "Inbox".to_string());

    let mut panel = div()
        .flex()
        .flex_col()
        .gap_3()
        .w(px(560.))
        .max_h(px(680.))
        .p_4()
        .rounded_lg()
        .bg(theme::panel())
        .border_1()
        .border_color(theme::border())
        .shadow_lg()
        // Clique dentro do painel não fecha a modal.
        .on_mouse_down(MouseButton::Left, |_event, _window, cx| {
            cx.stop_propagation();
        })
        .child(
            div()
                .flex()
                .items_center()
                .justify_between()
                .child(
                    div()
                        .text_size(px(16.))
                        .text_color(theme::text())
                        .child(SharedString::from(heading)),
                )
                .child(
                    div()
                        .text_size(metrics::font_tiny())
                        .text_color(theme::muted())
                        .child(SharedString::from(footprint)),
                ),
        )
        .child(field("título", editor.title.clone(), false))
        .child(field("notas", editor.notes.clone(), true))
        .child(
            div()
                .flex()
                .gap_3()
                .child(
                    div()
                        .flex_1()
                        .child(field("vencimento", editor.due.clone(), false)),
                )
                .child(
                    div()
                        .flex()
                        .flex_col()
                        .gap_1()
                        .child(
                            div()
                                .text_size(metrics::font_tiny())
                                .text_color(theme::muted())
                                .child("atalho"),
                        )
                        .child(button("today", "hoje").on_click(cx.listener(
                            |app, _event, window, cx| {
                                let today = crate::ui::card::today();
                                if let Some(editor) = app.editor.as_ref() {
                                    editor.due.clone().update(cx, |input, cx| {
                                        input.set_content(today, cx);
                                        input.focus_end(window, cx);
                                    });
                                }
                            },
                        ))),
                ),
        );

    if let Some(error) = editor.error.clone() {
        panel = panel.child(
            div()
                .px_2()
                .py_1()
                .rounded_md()
                .bg(theme::danger())
                .text_color(gpui::white())
                .text_size(metrics::font_small())
                .child(SharedString::from(error)),
        );
    }

    panel = panel.child(actions);

    Some(
        div()
            .absolute()
            .inset_0()
            .flex()
            .items_center()
            .justify_center()
            .bg(theme::overlay())
            .on_mouse_down(
                MouseButton::Left,
                cx.listener(|app, _event, _window, cx| {
                    if !app.saving() {
                        app.close_editor(cx);
                    }
                }),
            )
            .child(panel)
            .into_any_element(),
    )
}
