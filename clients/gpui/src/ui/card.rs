//! O cartão do board.

use gpui::prelude::*;
use gpui::{
    AnyElement, Context, ElementId, IntoElement, MouseButton, Render, SharedString, Window, div, px,
};

use crate::app::{DraggedCard, KangenApp};
use crate::model::Task;
use crate::theme::{self, metrics};
use crate::ui::widgets::badge;

/// Cartão em voo (o que o gpui desenha sob o cursor durante o arraste).
pub struct DragPreview {
    title: SharedString,
}

impl Render for DragPreview {
    fn render(&mut self, _window: &mut Window, _cx: &mut Context<Self>) -> impl IntoElement {
        div()
            .px_3()
            .py_2()
            .rounded_md()
            .bg(theme::panel_2())
            .border_1()
            .border_color(theme::accent())
            .text_color(theme::text())
            .text_size(metrics::font())
            .opacity(0.95)
            .child(self.title.clone())
    }
}

/// Data de hoje em `AAAA-MM-DD` (o servidor usa datas civis).
pub fn today() -> String {
    let seconds = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_secs())
        .unwrap_or(0) as i64;
    let days = seconds.div_euclid(86_400);
    // civil_from_days (Hinnant), o inverso do que o modelo usa.
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = if month <= 2 { y + 1 } else { y };
    format!("{year:04}-{month:02}-{day:02}")
}

pub fn render(app: &KangenApp, task: &Task, cx: &mut Context<KangenApp>) -> AnyElement {
    let today = today();
    let focused = app.focused_task.as_deref() == Some(task.id.as_str());
    let completed = task.completed;

    // Título.
    let mut title = div()
        .flex_1()
        .min_w_0()
        .text_size(metrics::font())
        .text_color(if completed {
            theme::muted()
        } else {
            theme::text()
        })
        .child(SharedString::from(task.title.clone()));
    if completed {
        title = title.line_through();
    }

    // Caixa de conclusão (clicável sem abrir o cartão).
    let check_color = if completed {
        theme::ok()
    } else {
        theme::muted()
    };
    let task_id_check = task.id.clone();
    let check_style = div()
        .flex_none()
        .w(px(14.))
        .h(px(14.))
        .rounded_full()
        .border_1()
        .border_color(check_color)
        .bg(if completed {
            theme::ok()
        } else {
            theme::panel()
        })
        .on_mouse_down(
            MouseButton::Left,
            cx.listener(move |app, _event, _window, cx| {
                cx.stop_propagation();
                app.toggle_task(&task_id_check, cx);
            }),
        );

    let mut content = div().flex().flex_col().gap_1().child(
        div()
            .flex()
            .items_start()
            .gap_2()
            .child(check_style)
            .child(title),
    );

    // Primeira linha da nota, sem a referência do livro.
    if let Some(preview) = task.notes_preview() {
        let single_line = preview.replace('\n', " ");
        content = content.child(
            div()
                .pl(px(22.))
                .text_size(metrics::font_small())
                .text_color(theme::muted())
                .overflow_hidden()
                .whitespace_nowrap()
                .text_ellipsis()
                .child(SharedString::from(single_line)),
        );
    }

    // Balões: data, checklist, filhos, encontro.
    let (done_items, total_items) = app.checklist_of(&task.id);
    let children = app.children_of(&task.id);
    let mut meta = div().flex().items_center().flex_wrap().gap_1().pl(px(22.));

    if let Some(label) = task.due_label() {
        let color = match task.days_until_due(&today) {
            Some(days) if days < 0 => theme::danger(),
            Some(0) => theme::accent(),
            _ => theme::warn(),
        };
        meta = meta.child(badge(label, color));
    }
    if total_items > 0 {
        meta = meta.child(badge(
            format!("{done_items}/{total_items}"),
            theme::accent(),
        ));
    }
    if children > 0 {
        meta = meta.child(badge(format!("{children} filhos"), theme::muted()));
    }
    if task.monster_count > 0 {
        let label = if task.encounter_summary.is_empty() {
            format!("{} monstros", task.monster_count)
        } else {
            task.encounter_summary.clone()
        };
        meta = meta.child(badge(label, theme::danger()));
    }
    if task.loot_gold > 0 {
        meta = meta.child(badge(format!("{} po", task.loot_gold), theme::warn()));
    }

    for category in app.categories_of(&task.id) {
        let color = theme::parse_hex(&category.color);
        meta = meta.child(
            div()
                .px_1()
                .rounded_full()
                .border_1()
                .border_color(color)
                .text_color(color)
                .text_size(metrics::font_tiny())
                .child(SharedString::from(category.name.clone())),
        );
    }

    content = content.child(meta);

    // Cor do projeto na borda esquerda, como a SPA faz.
    let project_color = app
        .projects
        .iter()
        .find(|project| project.id == task.project_id)
        .map(|project| theme::parse_hex(&project.color))
        .unwrap_or_else(theme::accent);

    let border = if focused {
        theme::accent()
    } else {
        theme::border()
    };

    let task_for_drag = task.id.clone();
    let title_for_drag: SharedString = task.title.clone().into();
    let task_for_hint = task.id.clone();
    let task_for_click = task.id.clone();

    div()
        .id(ElementId::Name(format!("card-{}", task.id).into()))
        .flex()
        .flex_col()
        .p_2()
        .rounded_md()
        .bg(theme::panel_2())
        .border_1()
        .border_color(border)
        .border_l_2()
        .cursor_pointer()
        .opacity(if completed { 0.65 } else { 1.0 })
        .hover(|style| style.bg(theme::border()))
        .child(
            div()
                .flex()
                .flex_row()
                .gap_2()
                .child(div().flex_none().w(px(3.)).rounded_full().bg(project_color))
                .child(content),
        )
        // Abrir a modal.
        .on_click(cx.listener(move |app, _event, window, cx| {
            cx.stop_propagation();
            app.open_task(&task_for_click, window, cx);
        }))
        // Arrastar entre colunas.
        .on_drag::<DraggedCard, DragPreview>(
            DraggedCard {
                task_id: task_for_drag,
            },
            move |_card, _offset, _window, cx| {
                let title = title_for_drag.clone();
                cx.new(|_| DragPreview { title })
            },
        )
        // Onde o cursor está dentro deste cartão (antes/depois do meio).
        .on_drag_move::<DraggedCard>(cx.listener(
            move |app, event: &gpui::DragMoveEvent<DraggedCard>, _window, cx| {
                let after = event.event.position.y > event.bounds.center().y;
                app.note_drag_hint(&task_for_hint, after, cx);
            },
        ))
        .into_any_element()
}
