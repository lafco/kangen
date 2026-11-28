//! Tipos que atravessam a API do kangen.
//!
//! Espelham o que o `kangen-server` serializa (`kangen-shared`), mas sem a
//! dependência do crate: o cliente nativo não precisa de `sqlx`. Só os campos
//! que a tela usa, e `String` no lugar de `Uuid` para chegar direto na URL.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Deserialize, PartialEq)]
pub struct Project {
    pub id: String,
    pub name: String,
    pub description: String,
    pub color: String,
    pub position: f64,
    pub archived: bool,
    pub is_journal: bool,
    pub is_mesa: bool,
    /// `me`, `her` ou `shared`.
    pub profile: String,
    pub show_catalogs: bool,
}

#[derive(Debug, Clone, Deserialize, PartialEq)]
pub struct Section {
    pub id: String,
    pub project_id: String,
    pub name: String,
    pub position: f64,
}

#[derive(Debug, Clone, Deserialize, PartialEq)]
pub struct Task {
    pub id: String,
    pub project_id: String,
    pub campaign_id: Option<String>,
    pub section_id: Option<String>,
    pub title: String,
    pub notes: String,
    pub completed: bool,
    /// `AAAA-MM-DD`.
    pub due_date: Option<String>,
    pub recurrence_freq: Option<String>,
    pub recurrence_interval: i32,
    pub parent_id: Option<String>,
    pub plant_id: Option<String>,
    pub plant_origin: String,
    pub position: f64,
    pub monster_count: i32,
    pub encounter_summary: String,
    pub place_id: Option<String>,
    pub loot_gold: i32,
    pub loot_count: i32,
    pub due_position: f64,
    pub done_position: f64,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize, PartialEq)]
pub struct Category {
    pub id: String,
    pub project_id: String,
    pub name: String,
    pub color: String,
}

#[derive(Debug, Clone, Deserialize, PartialEq)]
pub struct TaskCategory {
    pub task_id: String,
    pub category_id: String,
}

#[derive(Debug, Clone, Deserialize, PartialEq)]
pub struct ChecklistItem {
    pub id: String,
    pub task_id: String,
    pub content: String,
    pub done: bool,
    pub position: f64,
}

/// Evento de mudança publicado pelo servidor no WebSocket.
#[derive(Debug, Clone, Deserialize, PartialEq)]
pub struct ChangeEvent {
    /// `task`, `section`, `category`, `checklist_item`, `project`…
    pub entity: String,
    /// `created`, `updated`, `deleted`.
    pub action: String,
    pub project_id: Option<String>,
    pub id: String,
}

/// Corpo do `PATCH /tasks/{id}`.
#[derive(Debug, Clone, Default, Serialize)]
pub struct TaskPatch {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub notes: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub completed: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub position: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub due_date: Option<Option<String>>,
    /// Só viaja quando muda de coluna (`section_id` nulo = Inbox).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub section_id: Option<Option<String>>,
}

/// Corpo do `POST /projects/{id}/tasks`.
#[derive(Debug, Clone, Serialize)]
pub struct NewTask {
    pub title: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub notes: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub section_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub due_date: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub position: Option<f64>,
}

impl Task {
    /// `DD/MM` do vencimento, como o balão do card mostra.
    pub fn due_label(&self) -> Option<String> {
        let raw = self.due_date.as_deref()?;
        let mut parts = raw.split('-');
        let (year, month, day) = (parts.next()?, parts.next()?, parts.next()?);
        if year.len() != 4 || month.len() != 2 || day.len() != 2 {
            return Some(raw.to_string());
        }
        Some(format!("{day}/{month}"))
    }

    /// Dias até o vencimento em relação a `today` (`AAAA-MM-DD`). Negativo =
    /// atrasado.
    pub fn days_until_due(&self, today: &str) -> Option<i64> {
        let due = days_since_epoch(self.due_date.as_deref()?)?;
        let today = days_since_epoch(today)?;
        Some(due - today)
    }

    /// Primeira linha da nota, sem a referência do livro, como o board mostra.
    pub fn notes_preview(&self) -> Option<String> {
        let text = strip_book_line(&self.notes);
        let first = text
            .lines()
            .map(str::trim)
            .find(|line| !line.is_empty())?
            .to_string();
        if first.is_empty() { None } else { Some(first) }
    }
}

/// `Livro: …` é metadado do acervo, não descrição do card.
pub fn strip_book_line(notes: &str) -> String {
    let trimmed = notes.trim_start();
    if let Some(rest) = trimmed.strip_prefix("Livro:") {
        match rest.find('\n') {
            Some(index) => rest[index + 1..].trim_start().to_string(),
            None => String::new(),
        }
    } else {
        trimmed.to_string()
    }
}

/// Dias desde 1970-01-01 (algoritmo civil de Howard Hinnant), o suficiente
/// para comparar datas sem trazer o `chrono` para o cliente.
fn days_since_epoch(value: &str) -> Option<i64> {
    let mut parts = value.split('-');
    let year: i64 = parts.next()?.parse().ok()?;
    let month: i64 = parts.next()?.parse().ok()?;
    let day: i64 = parts.next()?.parse().ok()?;
    if !(1..=12).contains(&month) || !(1..=31).contains(&day) {
        return None;
    }
    let y = if month <= 2 { year - 1 } else { year };
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = y - era * 400;
    let mp = (month + 9) % 12;
    let doy = (153 * mp + 2) / 5 + day - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    Some(era * 146_097 + doe - 719_468)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn task_com(due: Option<&str>, notes: &str) -> Task {
        Task {
            id: "t".into(),
            project_id: "p".into(),
            campaign_id: None,
            section_id: None,
            title: "t".into(),
            notes: notes.into(),
            completed: false,
            due_date: due.map(str::to_string),
            recurrence_freq: None,
            recurrence_interval: 1,
            parent_id: None,
            plant_id: None,
            plant_origin: "cuidado".into(),
            position: 1.0,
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
    fn balao_de_data_usa_dia_e_mes() {
        assert_eq!(
            task_com(Some("2026-11-26"), "").due_label().unwrap(),
            "26/11"
        );
        assert!(task_com(None, "").due_label().is_none());
    }

    #[test]
    fn dias_ate_o_vencimento_conta_para_tras() {
        let tarefa = task_com(Some("2026-11-20"), "");
        assert_eq!(tarefa.days_until_due("2026-11-20"), Some(0));
        assert_eq!(tarefa.days_until_due("2026-11-27"), Some(-7));
        assert_eq!(tarefa.days_until_due("2026-11-10"), Some(10));
        // Virada de mês e de ano.
        let tarefa = task_com(Some("2027-01-02"), "");
        assert_eq!(tarefa.days_until_due("2026-12-30"), Some(3));
    }

    #[test]
    fn referencia_do_livro_sai_do_preview() {
        let tarefa = task_com(
            None,
            "Livro: Ghosts of Saltmarsh, p. 20.\n\nA estrada é patrulhada.",
        );
        assert_eq!(tarefa.notes_preview().unwrap(), "A estrada é patrulhada.");
        // Nota sem a referência continua inteira.
        let tarefa = task_com(None, "primeira linha\nsegunda");
        assert_eq!(tarefa.notes_preview().unwrap(), "primeira linha");
        // Nota vazia não vira preview.
        assert!(task_com(None, "   ").notes_preview().is_none());
    }

    #[test]
    fn strip_book_line_sem_quebra_de_linha() {
        assert_eq!(strip_book_line("Livro: X, p. 1."), "");
        assert_eq!(strip_book_line("texto solto"), "texto solto");
    }
}
