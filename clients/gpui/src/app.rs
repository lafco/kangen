//! Estado e ações do cliente: o que a tela mostra e o que ela faz.
//!
//! Todo o tráfego passa por `net::spawn` (runtime tokio) e volta ao gpui por um
//! `oneshot`, então nenhuma chamada de rede bloqueia o frame. Os carregamentos
//! são coalescidos: se chegar evento de WebSocket no meio de um `GET`, o
//! cliente refaz a leitura uma vez só.

use futures::StreamExt as _;
use gpui::prelude::*;
use gpui::{
    App, Context, FocusHandle, Focusable, IntoElement, KeyDownEvent, Render, SharedString, Window,
    div, px,
};

use crate::api::Api;
use crate::config::Config;
use crate::model::{
    Category, ChangeEvent, ChecklistItem, Project, Section, Task, TaskCategory, TaskPatch,
};
use crate::net;
use crate::theme;
use crate::ui::board;
use crate::ui::editor::{self, Editor};
use crate::ui::sidebar;

/// Payload arrastado entre colunas.
#[derive(Debug, Clone)]
pub struct DraggedCard {
    pub task_id: String,
}

/// Dados de um projeto carregados de uma vez.
struct ProjectData {
    sections: Vec<Section>,
    tasks: Vec<Task>,
    categories: Vec<Category>,
    task_categories: Vec<TaskCategory>,
    checklist: Vec<ChecklistItem>,
}

pub struct KangenApp {
    pub(crate) config: Config,
    pub(crate) api: Api,
    focus_handle: FocusHandle,
    pub(crate) projects: Vec<Project>,
    pub(crate) selected: Option<usize>,
    pub(crate) sections: Vec<Section>,
    pub(crate) tasks: Vec<Task>,
    pub(crate) categories: Vec<Category>,
    pub(crate) task_categories: Vec<TaskCategory>,
    pub(crate) checklist: Vec<ChecklistItem>,
    pub(crate) editor: Option<Editor>,
    /// Cartão sob o cursor durante um arraste (`(id, soltar depois)`).
    pub(crate) drag_hint: Option<(String, bool)>,
    pub(crate) loading: bool,
    dirty: bool,
    pub(crate) error: Option<String>,
    /// Cartão focado pelo teclado (`j`/`k`).
    pub(crate) focused_task: Option<String>,
    /// Pede o foco do board no próximo frame (depois de fechar a modal).
    refocus: bool,
    /// Já pediu o foco da janela pelo menos uma vez.
    focused_once: bool,
}

impl Focusable for KangenApp {
    fn focus_handle(&self, _cx: &App) -> FocusHandle {
        self.focus_handle.clone()
    }
}

impl KangenApp {
    pub fn new(config: Config, cx: &mut Context<Self>) -> Self {
        let api = Api::new(&config);
        let mut app = Self {
            api: api.clone(),
            config,
            focus_handle: cx.focus_handle(),
            projects: Vec::new(),
            selected: None,
            sections: Vec::new(),
            tasks: Vec::new(),
            categories: Vec::new(),
            task_categories: Vec::new(),
            checklist: Vec::new(),
            editor: None,
            drag_hint: None,
            loading: false,
            dirty: false,
            error: None,
            focused_task: None,
            refocus: false,
            focused_once: false,
        };
        app.load_projects(cx);
        app.watch_changes(cx);
        app
    }

    /// Projeto aberto, se houver.
    pub fn current_project(&self) -> Option<&Project> {
        self.selected.and_then(|index| self.projects.get(index))
    }

    pub fn current_project_id(&self) -> Option<String> {
        self.current_project().map(|project| project.id.clone())
    }

    fn load_projects(&mut self, cx: &mut Context<Self>) {
        let api = self.api.clone();
        let request = net::spawn(async move { api.list_projects().await });
        cx.spawn(async move |this, cx| {
            let result = request.await;
            this.update(cx, |app, cx| match result {
                Ok(Ok(projects)) => {
                    app.projects = projects;
                    // Abre o primeiro projeto que não é interno, para a tela
                    // nunca começar vazia.
                    if app.selected.is_none() && !app.projects.is_empty() {
                        let index = app
                            .projects
                            .iter()
                            .position(|project| !project.is_journal && !project.is_mesa)
                            .unwrap_or(0);
                        app.select_project(Some(index), cx);
                    } else {
                        cx.notify();
                    }
                }
                Ok(Err(error)) => {
                    app.error = Some(format!("não carregou os projetos: {error}"));
                    cx.notify();
                }
                Err(_) => {
                    app.error = Some("pedido de projetos cancelado".to_string());
                    cx.notify();
                }
            })
            .ok();
        })
        .detach();
    }

    pub fn select_project(&mut self, index: Option<usize>, cx: &mut Context<Self>) {
        if index == self.selected {
            return;
        }
        self.selected = index;
        self.sections.clear();
        self.tasks.clear();
        self.categories.clear();
        self.checklist.clear();
        self.focused_task = None;
        self.error = None;
        self.refresh(cx);
    }

    /// Recarrega o projeto aberto. Chamado na troca de projeto, no WebSocket e
    /// depois de cada escrita.
    pub fn refresh(&mut self, cx: &mut Context<Self>) {
        let Some(project_id) = self.current_project_id() else {
            return;
        };
        if self.loading {
            self.dirty = true;
            return;
        }
        self.loading = true;
        let api = self.api.clone();
        let request = net::spawn(async move {
            let sections = api.list_sections(&project_id).await?;
            let tasks = api.list_tasks(&project_id).await?;
            let categories = api.list_categories(&project_id).await?;
            let task_categories = api.list_task_categories().await?;
            let checklist = api.list_checklist(&project_id).await?;
            Ok(ProjectData {
                sections,
                tasks,
                categories,
                task_categories,
                checklist,
            })
        });

        cx.spawn(async move |this, cx| {
            let result = request.await;
            this.update(cx, |app, cx| {
                app.loading = false;
                match result {
                    Ok(Ok(data)) => {
                        app.sections = data.sections;
                        app.tasks = data.tasks;
                        app.categories = data.categories;
                        app.task_categories = data.task_categories;
                        app.checklist = data.checklist;
                        app.error = None;
                        if let Some(focused) = app.focused_task.clone()
                            && !app.tasks.iter().any(|task| task.id == focused)
                        {
                            app.focused_task = None;
                        }
                    }
                    Ok(Err(error)) => app.error = Some(format!("não carregou: {error}")),
                    Err(_) => {}
                }
                cx.notify();
                if app.dirty {
                    app.dirty = false;
                    app.refresh(cx);
                }
            })
            .ok();
        })
        .detach();
    }

    /// Escuta o WebSocket e recarrega o projeto aberto quando algo muda.
    fn watch_changes(&mut self, cx: &mut Context<Self>) {
        let (sender, mut receiver) = futures::channel::mpsc::unbounded();
        let config = self.config.clone();
        net::runtime().spawn(async move { Api::stream_changes(&config, sender).await });

        cx.spawn(async move |this, cx| {
            while let Some(event) = receiver.next().await {
                this.update(cx, |app, cx| app.apply_change(event, cx)).ok();
            }
        })
        .detach();
    }

    fn apply_change(&mut self, event: ChangeEvent, cx: &mut Context<Self>) {
        // Evento de outro projeto não interessa; sem projeto, pode ser qualquer
        // coisa e vale recarregar.
        if let Some(project_id) = event.project_id.as_ref()
            && self.current_project_id().as_ref() != Some(project_id)
        {
            return;
        }
        if event.project_id.is_none()
            && !matches!(event.entity.as_str(), "project" | "task" | "section")
        {
            return;
        }

        // A escrita local já mexeu no estado; recarregar aqui só alinha com o
        // que o servidor gravou (recorrência, posições, checklist).
        self.refresh(cx);
    }

    pub(crate) fn on_key_down(
        &mut self,
        event: &KeyDownEvent,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let key = event.keystroke.key.as_str();
        let secondary = event.keystroke.modifiers.secondary();

        // Com a modal aberta, o teclado é do campo de texto; só `Esc` fecha e
        // `Enter` salva (nas notas, `Enter` quebra a linha).
        if let Some(editor) = self.editor.as_ref() {
            let fields = [
                editor.title.clone(),
                editor.notes.clone(),
                editor.due.clone(),
            ];
            let focused = fields
                .iter()
                .position(|field| field.read(cx).focus_handle(cx).is_focused(window));
            let notes_focused = focused == Some(1);
            let saving = editor.saving;
            // `Tab`/`Shift-Tab` andam entre título, notas e vencimento.
            if key == "tab" {
                let step = if event.keystroke.modifiers.shift {
                    fields.len() - 1
                } else {
                    1
                };
                let next = (focused.unwrap_or(0) + step) % fields.len();
                fields[next].update(cx, |input, cx| input.focus_only(window, cx));
                cx.stop_propagation();
                return;
            }
            if key == "escape" && !saving {
                self.close_editor(cx);
                cx.stop_propagation();
            } else if key == "enter" && !event.keystroke.modifiers.modified() && !saving {
                if notes_focused {
                    let notes = editor.notes.clone();
                    notes.update(cx, |input, cx| input.insert_newline(cx));
                } else {
                    self.save_editor(cx);
                }
                cx.stop_propagation();
            }
            return;
        }

        match (key, secondary) {
            ("n", false) => {
                self.new_task(None, window, cx);
                cx.stop_propagation();
            }
            ("r", false) => {
                self.refresh(cx);
                cx.stop_propagation();
            }
            ("j", false) => {
                self.focus_next_task(1, cx);
                cx.stop_propagation();
            }
            ("k", false) => {
                self.focus_next_task(-1, cx);
                cx.stop_propagation();
            }
            ("enter", false) => {
                if let Some(task_id) = self.focused_task.clone() {
                    self.open_task(&task_id, window, cx);
                }
                cx.stop_propagation();
            }
            ("space", false) => {
                if let Some(task_id) = self.focused_task.clone() {
                    self.toggle_task(&task_id, cx);
                }
                cx.stop_propagation();
            }
            // `Ctrl/Cmd + ←/→` muda o cartão focado de coluna (o mesmo caminho
            // do arraste, sem mouse).
            ("left", true) => {
                self.move_focused_task(-1, cx);
                cx.stop_propagation();
            }
            ("right", true) => {
                self.move_focused_task(1, cx);
                cx.stop_propagation();
            }
            ("escape", false) => {
                cx.notify();
            }
            _ => {}
        }
    }

    /// `j`/`k`: anda pela lista de cartões da coluna a coluna.
    fn focus_next_task(&mut self, direction: i32, cx: &mut Context<Self>) {
        let ordered: Vec<String> = self
            .ordered_columns()
            .into_iter()
            .flat_map(|(_, tasks)| tasks.into_iter().map(|task| task.id))
            .collect();
        if ordered.is_empty() {
            return;
        }
        let current = self
            .focused_task
            .as_ref()
            .and_then(|id| ordered.iter().position(|task_id| task_id == id));
        let next = match current {
            Some(index) => {
                let index = index as i32 + direction;
                index.clamp(0, ordered.len() as i32 - 1) as usize
            }
            None => {
                if direction > 0 {
                    0
                } else {
                    ordered.len() - 1
                }
            }
        };
        self.focused_task = Some(ordered[next].clone());
        cx.notify();
    }

    /// Colunas do board na ordem da tela: Inbox primeiro, depois as seções.
    pub(crate) fn ordered_columns(&self) -> Vec<(Option<Section>, Vec<Task>)> {
        let mut columns: Vec<(Option<Section>, Vec<Task>)> = Vec::new();
        let inbox: Vec<Task> = self
            .tasks
            .iter()
            .filter(|task| task.section_id.is_none())
            .cloned()
            .collect();
        if !inbox.is_empty() || self.sections.is_empty() {
            columns.push((None, inbox));
        }
        let mut sections = self.sections.clone();
        sections.sort_by(|a, b| a.position.total_cmp(&b.position));
        for section in sections {
            let tasks = self
                .tasks
                .iter()
                .filter(|task| task.section_id.as_deref() == Some(section.id.as_str()))
                .cloned()
                .collect();
            columns.push((Some(section), tasks));
        }
        columns
    }

    pub(crate) fn categories_of(&self, task_id: &str) -> Vec<&Category> {
        self.task_categories
            .iter()
            .filter(|link| link.task_id == task_id)
            .filter_map(|link| {
                self.categories
                    .iter()
                    .find(|category| category.id == link.category_id)
            })
            .collect()
    }

    pub(crate) fn checklist_of(&self, task_id: &str) -> (usize, usize) {
        let items: Vec<&ChecklistItem> = self
            .checklist
            .iter()
            .filter(|item| item.task_id == task_id)
            .collect();
        let done = items.iter().filter(|item| item.done).count();
        (done, items.len())
    }

    pub(crate) fn children_of(&self, task_id: &str) -> usize {
        self.tasks
            .iter()
            .filter(|task| task.parent_id.as_deref() == Some(task_id))
            .count()
    }

    pub(crate) fn saving(&self) -> bool {
        self.editor.as_ref().is_some_and(|editor| editor.saving)
    }

    // -- escrita -----------------------------------------------------------

    pub(crate) fn toggle_task(&mut self, task_id: &str, cx: &mut Context<Self>) {
        let Some(task) = self.tasks.iter().find(|task| task.id == task_id) else {
            return;
        };
        let completed = !task.completed;
        // Atualiza a tela antes da resposta (o servidor confirma em seguida).
        if let Some(task) = self.tasks.iter_mut().find(|task| task.id == task_id) {
            task.completed = completed;
        }
        cx.notify();

        let api = self.api.clone();
        let task_id = task_id.to_string();
        let patch = serde_json::json!({ "completed": completed });
        let request = net::spawn(async move { api.update_task(&task_id, patch).await });
        cx.spawn(async move |this, cx| {
            let result = request.await;
            this.update(cx, |app, cx| {
                if let Ok(Err(error)) = result {
                    app.error = Some(format!("não concluiu o card: {error}"));
                }
                app.refresh(cx);
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    /// Move um cartão para `section_id` (`None` = Inbox) na posição `index`
    /// da coluna de destino (contada sem o próprio cartão).
    pub(crate) fn move_task(
        &mut self,
        task_id: &str,
        section_id: Option<String>,
        index: usize,
        cx: &mut Context<Self>,
    ) {
        let mut target: Vec<Task> = self
            .tasks
            .iter()
            .filter(|task| task.section_id == section_id && task.id != task_id)
            .cloned()
            .collect();
        target.sort_by(|a, b| a.position.total_cmp(&b.position));

        let index = index.min(target.len());
        let before = index
            .checked_sub(1)
            .and_then(|before| target.get(before))
            .map(|task| task.position);
        let after = target.get(index).map(|task| task.position);
        let position = position_between(before, after);

        // Atualização otimista: o cartão vai para a coluna nova já neste frame.
        if let Some(task) = self.tasks.iter_mut().find(|task| task.id == task_id) {
            task.section_id = section_id.clone();
            task.position = position;
        }
        cx.notify();

        let api = self.api.clone();
        let task_id_owned = task_id.to_string();
        let request = net::spawn(async move {
            let patch = serde_json::json!({
                "section_id": section_id,
                "position": position,
            });
            api.update_task(&task_id_owned, patch).await
        });
        cx.spawn(async move |this, cx| {
            let result = request.await;
            this.update(cx, |app, cx| {
                if let Ok(Err(error)) = result {
                    app.error = Some(format!("não moveu o card: {error}"));
                }
                app.refresh(cx);
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    /// Move o cartão focado uma coluna para o lado (para o fim da coluna de
    /// destino). Mesmo `PATCH` do arraste.
    fn move_focused_task(&mut self, direction: i32, cx: &mut Context<Self>) {
        let Some(task_id) = self.focused_task.clone() else {
            return;
        };
        let Some(task) = self.tasks.iter().find(|task| task.id == task_id) else {
            return;
        };
        let columns: Vec<Option<String>> = self
            .ordered_columns()
            .into_iter()
            .map(|(section, _)| section.map(|section| section.id))
            .collect();
        let Some(current) = columns
            .iter()
            .position(|section_id| section_id == &task.section_id)
        else {
            return;
        };
        let target = current as i32 + direction;
        if target < 0 || target as usize >= columns.len() {
            return;
        }
        let destination = columns[target as usize].clone();
        self.move_task(&task_id, destination, usize::MAX, cx);
    }

    /// Guarda onde o cartão arrastado entraria (chamado no `on_drag_move`).
    pub(crate) fn note_drag_hint(&mut self, task_id: &str, after: bool, cx: &mut Context<Self>) {
        let hint = (task_id.to_string(), after);
        if self.drag_hint.as_ref() != Some(&hint) {
            self.drag_hint = Some(hint);
            cx.notify();
        }
    }

    pub(crate) fn reset_drag_hint(&mut self, cx: &mut Context<Self>) {
        if self.drag_hint.take().is_some() {
            cx.notify();
        }
    }

    pub(crate) fn delete_task(&mut self, task_id: &str, cx: &mut Context<Self>) {
        self.tasks.retain(|task| task.id != task_id);
        cx.notify();
        let api = self.api.clone();
        let task_id = task_id.to_string();
        let request = net::spawn(async move { api.delete_task(&task_id).await });
        cx.spawn(async move |this, cx| {
            let result = request.await;
            this.update(cx, |app, cx| {
                if let Ok(Err(error)) = result {
                    app.error = Some(format!("não apagou o card: {error}"));
                }
                app.refresh(cx);
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    // -- modal -------------------------------------------------------------

    pub(crate) fn new_task(
        &mut self,
        section_id: Option<String>,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let Some(project) = self.current_project() else {
            return;
        };
        let project_id = project.id.clone();
        self.editor = Some(Editor::new(
            None, project_id, section_id, "", "", "", false, cx,
        ));
        if let Some(editor) = self.editor.as_ref() {
            editor.title.clone().update(cx, |input, cx| {
                input.focus_end(window, cx);
            });
        }
        cx.notify();
    }

    pub(crate) fn open_task(&mut self, task_id: &str, window: &mut Window, cx: &mut Context<Self>) {
        let Some(task) = self.tasks.iter().find(|task| task.id == task_id).cloned() else {
            return;
        };
        self.editor = Some(Editor::new(
            Some(task.id.clone()),
            task.project_id.clone(),
            task.section_id.clone(),
            task.title.clone(),
            crate::model::strip_book_line(&task.notes),
            task.due_date.clone().unwrap_or_default(),
            task.completed,
            cx,
        ));
        if let Some(editor) = self.editor.as_ref() {
            editor.title.clone().update(cx, |input, cx| {
                input.focus_end(window, cx);
            });
        }
        cx.notify();
    }

    pub(crate) fn close_editor(&mut self, cx: &mut Context<Self>) {
        self.editor = None;
        self.refocus = true;
        cx.notify();
    }

    pub(crate) fn save_editor(&mut self, cx: &mut Context<Self>) {
        let Some(editor) = self.editor.as_ref() else {
            return;
        };
        if editor.saving {
            return;
        }
        let title = editor.title.read(cx).content().trim().to_string();
        if title.is_empty() {
            if let Some(editor) = self.editor.as_mut() {
                editor.error = Some("o título não pode ficar vazio".to_string());
            }
            cx.notify();
            return;
        }

        let notes = editor.notes.read(cx).content();
        let due = editor.due.read(cx).content().trim().to_string();
        let task_id = editor.task_id.clone();
        let project_id = editor.project_id.clone();
        let section_id = editor.section_id.clone();

        if let Some(editor) = self.editor.as_mut() {
            editor.saving = true;
            editor.error = None;
        }
        cx.notify();

        let api = self.api.clone();
        let request = net::spawn(async move {
            match task_id {
                Some(task_id) => {
                    let mut patch = TaskPatch {
                        title: Some(title),
                        notes: Some(notes),
                        ..Default::default()
                    };
                    // Data vazia limpa o vencimento (`null` explícito).
                    patch.due_date = Some(if due.is_empty() { None } else { Some(due) });
                    api.update_task(&task_id, serde_json::to_value(patch)?)
                        .await
                }
                None => {
                    let body = crate::model::NewTask {
                        title,
                        notes: (!notes.is_empty()).then_some(notes),
                        section_id,
                        due_date: (!due.is_empty()).then_some(due),
                        position: None,
                    };
                    api.create_task(&project_id, serde_json::to_value(body)?)
                        .await
                }
            }
        });

        cx.spawn(async move |this, cx| {
            let result = request.await;
            this.update(cx, |app, cx| {
                match result {
                    Ok(Ok(_)) => {
                        app.editor = None;
                        app.refocus = true;
                    }
                    Ok(Err(error)) => {
                        if let Some(editor) = app.editor.as_mut() {
                            editor.saving = false;
                            editor.error = Some(error.to_string());
                        }
                    }
                    Err(_) => {
                        if let Some(editor) = app.editor.as_mut() {
                            editor.saving = false;
                            editor.error = Some("pedido cancelado".to_string());
                        }
                    }
                }
                app.refresh(cx);
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    /// Concluir/reabrir pelo botão da modal, sem fechar.
    pub(crate) fn toggle_from_editor(&mut self, cx: &mut Context<Self>) {
        let Some(task_id) = self
            .editor
            .as_ref()
            .and_then(|editor| editor.task_id.clone())
        else {
            return;
        };
        self.toggle_task(&task_id, cx);
        if let Some(editor) = self.editor.as_mut() {
            editor.completed = !editor.completed;
        }
        cx.notify();
    }

    pub(crate) fn delete_from_editor(&mut self, cx: &mut Context<Self>) {
        let Some(task_id) = self
            .editor
            .as_ref()
            .and_then(|editor| editor.task_id.clone())
        else {
            return;
        };
        self.delete_task(&task_id, cx);
        self.close_editor(cx);
    }
}

impl Render for KangenApp {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        // O foco do board é pedido uma vez e retomado ao fechar a modal: sem
        // ele, os atalhos (n/r/j/k) não chegam no `on_key_down`. Com a modal
        // aberta o foco é dos campos de texto e não se mexe nele.
        let wants_focus = !self.focused_once || self.refocus;
        self.focused_once = true;
        self.refocus = false;
        if wants_focus && self.editor.is_none() && !self.focus_handle.is_focused(window) {
            window.focus(&self.focus_handle);
        }

        let mut root = div()
            .relative()
            .size_full()
            .bg(theme::bg())
            .text_color(theme::text())
            .text_size(theme::metrics::font())
            .flex()
            .flex_row()
            .track_focus(&self.focus_handle)
            .on_key_down(cx.listener(Self::on_key_down))
            .child(sidebar::render(self, cx))
            .child(board::render(self, cx));

        if let Some(overlay) = editor::render(self, window, cx) {
            root = root.child(overlay);
        }

        if let Some(error) = self.error.clone() {
            root = root.child(
                div()
                    .absolute()
                    .bottom(px(16.))
                    .left(px(16.))
                    .px_3()
                    .py_2()
                    .rounded_md()
                    .bg(theme::danger())
                    .text_color(gpui::white())
                    .text_sm()
                    .cursor_pointer()
                    // Clicar no aviso o dispensa.
                    .on_mouse_down(
                        gpui::MouseButton::Left,
                        cx.listener(|app, _event, _window, cx| {
                            app.error = None;
                            cx.notify();
                        }),
                    )
                    .child(SharedString::from(error)),
            );
        }

        root
    }
}

/// Posição entre dois vizinhos da coluna (índice fracionário, como a SPA usa).
///
/// `None` dos dois lados = coluna vazia. Um vizinho só = uma unidade antes ou
/// depois dele. Os dois = média.
pub(crate) fn position_between(before: Option<f64>, after: Option<f64>) -> f64 {
    match (before, after) {
        (Some(before), Some(after)) => (before + after) / 2.0,
        (Some(before), None) => before + 1.0,
        (None, Some(after)) => after - 1.0,
        (None, None) => 1.0,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn posicao_entre_vizinhos_usa_indice_fracionario() {
        // Coluna vazia.
        assert_eq!(position_between(None, None), 1.0);
        // Topo e fim.
        assert_eq!(position_between(None, Some(1.0)), 0.0);
        assert_eq!(position_between(Some(4.0), None), 5.0);
        // No meio: média.
        assert_eq!(position_between(Some(1.0), Some(2.0)), 1.5);
        assert_eq!(position_between(Some(1.0), Some(1.5)), 1.25);
    }

    #[test]
    fn nota_do_acervo_esconde_a_referencia_do_livro() {
        let notes = "Livro: Ghosts of Saltmarsh, p. 20.\n\nA estrada é patrulhada.";
        assert_eq!(
            crate::model::strip_book_line(notes),
            "A estrada é patrulhada."
        );
    }
}
