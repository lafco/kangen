//! Board: cabeçalho do projeto e as colunas (Inbox + seções).

use gpui::prelude::*;
use gpui::{AnyElement, Context, ElementId, IntoElement, SharedString, div, px};

use crate::app::{DraggedCard, KangenApp};
use crate::model::Task;
use crate::theme::{self, metrics};
use crate::ui::card;
use crate::ui::widgets::{button, ghost_button, primary_button};

pub fn render(app: &KangenApp, cx: &mut Context<KangenApp>) -> AnyElement {
    let Some(project) = app.current_project() else {
        return div()
            .flex_1()
            .h_full()
            .flex()
            .items_center()
            .justify_center()
            .text_color(theme::muted())
            .child("escolha um projeto na barra da esquerda")
            .into_any_element();
    };

    let project_name = project.name.clone();
    let project_description = project.description.clone();
    let columns = app.ordered_columns();
    let total: usize = columns.iter().map(|(_, tasks)| tasks.len()).sum();

    let header = div()
        .flex()
        .items_center()
        .justify_between()
        .px_4()
        .py_3()
        .border_b_1()
        .border_color(theme::border())
        .child(
            div()
                .flex()
                .flex_col()
                .gap_0p5()
                .child(
                    div()
                        .flex()
                        .items_center()
                        .gap_2()
                        .child(
                            div()
                                .text_size(px(18.))
                                .text_color(theme::text())
                                .child(SharedString::from(project_name)),
                        )
                        .child(
                            div()
                                .text_size(metrics::font_small())
                                .text_color(theme::muted())
                                .child(SharedString::from(format!("{total} cards"))),
                        ),
                )
                .child(
                    div()
                        .text_size(metrics::font_small())
                        .text_color(theme::muted())
                        .child(SharedString::from(project_description)),
                ),
        )
        .child(
            div()
                .flex()
                .items_center()
                .gap_2()
                .child(button("reload", "recarregar").on_click(cx.listener(
                    |app, _event, _window, cx| {
                        app.refresh(cx);
                    },
                )))
                .child(
                    primary_button("new-task", "nova tarefa").on_click(cx.listener(
                        |app, _event, window, cx| {
                            app.new_task(None, window, cx);
                        },
                    )),
                ),
        );

    let mut board = div()
        .id(ElementId::Name("board-columns".into()))
        .flex()
        .flex_row()
        .items_start()
        .gap_3()
        .p_4()
        .flex_1()
        .min_h_0()
        .overflow_x_scroll();

    if columns.is_empty() {
        board = board.child(
            div()
                .text_color(theme::muted())
                .child("este projeto não tem colunas nem cards"),
        );
    }

    for (section, tasks) in columns {
        board = board.child(column(app, section, tasks, cx));
    }

    div()
        .flex()
        .flex_col()
        .flex_1()
        .h_full()
        .min_w_0()
        .child(header)
        .child(board)
        .into_any_element()
}

fn column(
    app: &KangenApp,
    section: Option<crate::model::Section>,
    tasks: Vec<Task>,
    cx: &mut Context<KangenApp>,
) -> AnyElement {
    let title = section
        .as_ref()
        .map(|section| section.name.clone())
        .unwrap_or_else(|| "Inbox".to_string());
    let section_id = section.as_ref().map(|section| section.id.clone());
    let drop_section = section_id.clone();
    let new_section = section_id.clone();
    let count = tasks.len();

    // A coluna acende quando um cartão está sendo arrastado por cima dela.
    let is_drop_target = app
        .drag_hint
        .as_ref()
        .map(|(card_id, _)| tasks.iter().any(|task| &task.id == card_id))
        .unwrap_or(false);

    let header = div()
        .flex()
        .items_center()
        .justify_between()
        .px_2()
        .py_1()
        .child(
            div()
                .flex()
                .items_center()
                .gap_2()
                .child(
                    div()
                        .text_size(metrics::font_small())
                        .text_color(theme::muted())
                        .child(SharedString::from(title)),
                )
                .child(
                    div()
                        .text_size(metrics::font_tiny())
                        .text_color(theme::muted())
                        .child(SharedString::from(count.to_string())),
                ),
        )
        .child(
            ghost_button(
                ElementId::Name(
                    format!("new-in-{}", section_id.clone().unwrap_or_default()).into(),
                ),
                "+",
            )
            .on_click(cx.listener(move |app, _event, window, cx| {
                app.new_task(new_section.clone(), window, cx);
            })),
        );

    let mut body = div()
        .id(ElementId::Name(
            format!("column-{}", section_id.clone().unwrap_or_default()).into(),
        ))
        .flex()
        .flex_col()
        .gap_2()
        .p_2()
        .flex_1()
        .min_h_0()
        .overflow_y_scroll()
        // Soltar na coluna: se o cursor estava sobre um cartão, entra ali;
        // senão, vai para o fim.
        .on_drop::<DraggedCard>(cx.listener(move |app, dragged: &DraggedCard, _window, cx| {
            let tasks: Vec<Task> = tasks_for_column(app, &drop_section)
                .into_iter()
                .filter(|task| task.id != dragged.task_id)
                .collect();
            let index = drop_index(&tasks, app.drag_hint.as_ref());
            app.reset_drag_hint(cx);
            app.move_task(&dragged.task_id, drop_section.clone(), index, cx);
        }))
        .drag_over::<DraggedCard>(|style, _dragged, _window, _cx| {
            style.border_color(theme::accent()).bg(theme::panel_2())
        });

    if tasks.is_empty() {
        body = body.child(
            div()
                .py_4()
                .flex()
                .justify_center()
                .text_size(metrics::font_small())
                .text_color(theme::muted())
                .child("vazio"),
        );
    }

    for task in &tasks {
        body = body.child(card::render(app, task, cx));
    }

    div()
        .flex()
        .flex_col()
        .flex_none()
        .w(metrics::column_width())
        .h_full()
        .max_h_full()
        .rounded_md()
        .bg(theme::panel())
        .border_1()
        .border_color(if is_drop_target {
            theme::accent()
        } else {
            theme::border()
        })
        .child(header)
        .child(body)
        .into_any_element()
}

fn tasks_for_column(app: &KangenApp, section_id: &Option<String>) -> Vec<Task> {
    let mut tasks: Vec<Task> = app
        .tasks
        .iter()
        .filter(|task| &task.section_id == section_id)
        .cloned()
        .collect();
    tasks.sort_by(|a, b| a.position.total_cmp(&b.position));
    tasks
}

/// Índice onde o cartão arrastado entra na coluna de destino.
///
/// `hint` é o cartão sob o cursor e se o drop acontece depois dele (metade de
/// baixo). Sem hint (coluna vazia ou cursor fora de um cartão), entra no fim.
fn drop_index(tasks: &[Task], hint: Option<&(String, bool)>) -> usize {
    match hint {
        Some((card_id, after)) => tasks
            .iter()
            .position(|task| &task.id == card_id)
            .map(|index| index + usize::from(*after))
            .unwrap_or(tasks.len()),
        None => tasks.len(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::Task;

    fn task(id: &str, position: f64) -> Task {
        Task {
            id: id.to_string(),
            project_id: "p".into(),
            campaign_id: None,
            section_id: Some("s".into()),
            title: id.to_string(),
            notes: String::new(),
            completed: false,
            due_date: None,
            recurrence_freq: None,
            recurrence_interval: 1,
            parent_id: None,
            plant_id: None,
            plant_origin: "cuidado".into(),
            position,
            monster_count: 0,
            encounter_summary: String::new(),
            place_id: None,
            loot_gold: 0,
            loot_count: 0,
            due_position: 0.0,
            done_position: 0.0,
            created_at: String::new(),
            updated_at: String::new(),
        }
    }

    #[test]
    fn sem_hint_o_cartao_vai_para_o_fim() {
        let tasks = vec![task("a", 1.0), task("b", 2.0)];
        assert_eq!(drop_index(&tasks, None), 2);
    }

    #[test]
    fn hint_antes_do_cartao_ocupa_o_lugar_dele() {
        let tasks = vec![task("a", 1.0), task("b", 2.0), task("c", 3.0)];
        let hint = ("b".to_string(), false);
        assert_eq!(drop_index(&tasks, Some(&hint)), 1);
    }

    #[test]
    fn hint_depois_do_cartao_entra_uma_casa_abaixo() {
        let tasks = vec![task("a", 1.0), task("b", 2.0), task("c", 3.0)];
        let hint = ("b".to_string(), true);
        assert_eq!(drop_index(&tasks, Some(&hint)), 2);
    }

    #[test]
    fn hint_depois_do_ultimo_cai_no_fim() {
        let tasks = vec![task("a", 1.0), task("b", 2.0)];
        let hint = ("b".to_string(), true);
        assert_eq!(drop_index(&tasks, Some(&hint)), 2);
    }

    #[test]
    fn hint_de_outra_coluna_nao_quebra() {
        let tasks = vec![task("a", 1.0)];
        let hint = ("zzz".to_string(), false);
        assert_eq!(drop_index(&tasks, Some(&hint)), 1);
    }
}
