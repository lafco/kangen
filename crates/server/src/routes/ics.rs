//! Feed ICS (RFC 5545) da Agenda: cards com vencimento viram eventos de dia
//! inteiro, para assinar em apps de calendário (Apple/Google) — útil para
//! quem usa iPhone e não tem o app do kangen.
//!
//! O endpoint é público (fora de `/api/v1`), porque apps de calendário não
//! enviam o Bearer do `APP_TOKEN` ao assinar uma URL. Quem alcança o servidor
//! é limitado pelo acesso (Tailscale serve / rede local), como já acontece com
//! o APK do Android.

use axum::extract::{Query, State};
use axum::http::header;
use axum::response::{IntoResponse, Response};
use chrono::{DateTime, NaiveDate, Utc};
use serde::Deserialize;
use sqlx::{FromRow, Postgres, QueryBuilder};
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::state::AppState;

/// Filtro do feed: `profile=shared` (padrão), `me`, `her` ou `all`.
#[derive(Debug, Default, Deserialize)]
pub struct IcsFilter {
    #[serde(default)]
    pub profile: Option<String>,
}

/// Card com vencimento e o nome do projeto (para o `CATEGORIES` do evento).
#[derive(Debug, FromRow)]
struct IcsTask {
    id: Uuid,
    title: String,
    notes: String,
    due_date: NaiveDate,
    updated_at: DateTime<Utc>,
    project_name: String,
}

/// Feed ICS da Agenda (sem auth: é assinado por apps de calendário).
pub async fn agenda_ics(
    State(state): State<AppState>,
    Query(filter): Query<IcsFilter>,
) -> AppResult<Response> {
    let profile = filter
        .profile
        .as_deref()
        .map(str::trim)
        .filter(|p| !p.is_empty())
        .unwrap_or("shared")
        .to_lowercase();

    // Escopo de projetos espelhando a visibilidade dos perfis do app: cada
    // perfil enxerga os próprios projetos + os compartilhados.
    let profile_clause = match profile.as_str() {
        "all" => "",
        "shared" => " AND p.profile = 'shared'",
        "me" => " AND p.profile IN ('shared', 'me')",
        "her" => " AND p.profile IN ('shared', 'her')",
        _ => {
            return Err(AppError::BadRequest(
                "perfil inválido (use shared, me, her ou all)".into(),
            ))
        }
    };

    let mut qb = QueryBuilder::<Postgres>::new(
        "SELECT t.id, t.title, t.notes, t.due_date, t.updated_at, p.name AS project_name \
         FROM tasks t \
         JOIN projects p ON p.id = t.project_id \
         WHERE t.due_date IS NOT NULL AND t.completed = false AND p.archived = false",
    );
    qb.push(profile_clause);
    qb.push(" ORDER BY t.due_date, t.due_position, t.created_at");

    let tasks = qb
        .build_query_as::<IcsTask>()
        .fetch_all(&state.pool)
        .await?;
    let body = build_ics(&tasks);

    Ok((
        [
            (header::CONTENT_TYPE, "text/calendar; charset=utf-8"),
            (header::CACHE_CONTROL, "no-cache"),
        ],
        body,
    )
        .into_response())
}

/// Monta o `VCALENDAR` com um `VEVENT` por card (dia inteiro, sem `RRULE`:
/// a recorrência do app cria a próxima ocorrência só quando o card é
/// concluído, então o feed mostra apenas a ocorrência atual).
fn build_ics(tasks: &[IcsTask]) -> String {
    let mut ics = String::new();
    ics.push_str("BEGIN:VCALENDAR\r\n");
    ics.push_str("VERSION:2.0\r\n");
    ics.push_str("PRODID:-//kangen//agenda//PT\r\n");
    ics.push_str("CALSCALE:GREGORIAN\r\n");
    ics.push_str("METHOD:PUBLISH\r\n");
    ics.push_str("X-WR-CALNAME:Kangen — Agenda\r\n");
    ics.push_str("X-WR-CALDESC:Tarefas com vencimento do kangen\r\n");

    for task in tasks {
        // Evento de dia inteiro: DTEND = dia seguinte ao vencimento.
        let end = task.due_date.succ_opt().unwrap_or(task.due_date);

        ics.push_str("BEGIN:VEVENT\r\n");
        ics.push_str(&fold(&format!("UID:kangen-task-{}", task.id)));
        ics.push_str("\r\n");
        ics.push_str(&fold(&format!(
            "DTSTAMP:{}",
            task.updated_at.format("%Y%m%dT%H%M%SZ")
        )));
        ics.push_str("\r\n");
        ics.push_str(&fold(&format!(
            "LAST-MODIFIED:{}",
            task.updated_at.format("%Y%m%dT%H%M%SZ")
        )));
        ics.push_str("\r\n");
        ics.push_str(&format!(
            "DTSTART;VALUE=DATE:{}\r\n",
            task.due_date.format("%Y%m%d")
        ));
        ics.push_str(&format!("DTEND;VALUE=DATE:{}\r\n", end.format("%Y%m%d")));
        ics.push_str(&fold(&format!("SUMMARY:{}", escape_text(&task.title))));
        ics.push_str("\r\n");
        ics.push_str(&fold(&format!(
            "CATEGORIES:{}",
            escape_text(&task.project_name)
        )));
        ics.push_str("\r\n");
        if !task.notes.trim().is_empty() {
            ics.push_str(&fold(&format!("DESCRIPTION:{}", escape_text(&task.notes))));
            ics.push_str("\r\n");
        }
        // Dia inteiro sem marcar a agenda como ocupada.
        ics.push_str("TRANSP:TRANSPARENT\r\n");
        ics.push_str("END:VEVENT\r\n");
    }

    ics.push_str("END:VCALENDAR\r\n");
    ics
}

/// Escapa um TEXT do RFC 5545 (barra invertida, `;`, `,` e quebras de linha).
fn escape_text(value: &str) -> String {
    value
        .replace('\\', "\\\\")
        .replace(';', "\\;")
        .replace(',', "\\,")
        .replace("\r\n", "\\n")
        .replace('\n', "\\n")
        .replace('\r', "\\n")
}

/// Dobra linhas maiores que 75 octetos (RFC 5545 §3.1), continuando com um
/// espaço no início e usando CRLF como separador de linhas.
fn fold(line: &str) -> String {
    const LIMIT: usize = 75;
    if line.len() <= LIMIT {
        return line.to_string();
    }
    let mut out = String::new();
    let mut remaining = line;
    while remaining.len() > LIMIT {
        // Recua até uma fronteira de caractere (UTF-8) para não quebrar
        // um caractere multibyte no meio.
        let mut cut = LIMIT;
        while !remaining.is_char_boundary(cut) {
            cut -= 1;
        }
        out.push_str(&remaining[..cut]);
        out.push_str("\r\n ");
        remaining = &remaining[cut..];
    }
    out.push_str(remaining);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn escaping_covers_rfc_specials() {
        assert_eq!(escape_text("a;b,c\\d\ne"), "a\\;b\\,c\\\\d\\ne");
    }

    #[test]
    fn folding_splits_long_lines_and_preserves_utf8() {
        let long = "é".repeat(80);
        let folded = fold(&long);
        let lines: Vec<&str> = folded.split("\r\n").collect();
        assert_eq!(lines.len(), 3, "linhas dobradas: {folded}");
        // 2 bytes por 'é': primeira linha completa tem 37 chars (74 bytes).
        assert!(lines[0].len() <= 75);
        assert!(lines[1].starts_with(' '));
        assert_eq!(
            lines
                .iter()
                .map(|l| l.trim_start_matches(' '))
                .collect::<String>(),
            long
        );
    }

    #[test]
    fn short_lines_are_not_folded() {
        assert_eq!(fold("UID:x"), "UID:x");
    }
}
