use axum::extract::ws::{Message, WebSocket, WebSocketUpgrade};
use axum::extract::{Query, State};
use axum::response::Response;
use kangen_shared::ChangeEvent;
use serde::Deserialize;
use tokio::sync::broadcast;

use crate::error::{AppError, AppResult};
use crate::state::AppState;

#[derive(Debug, Deserialize)]
pub struct WsParams {
    /// Token via query string (o navegador não permite definir cabeçalhos em
    /// uma conexão WebSocket).
    #[serde(default)]
    token: Option<String>,
}

/// Endpoint WebSocket: emite `ChangeEvent` sempre que algo muda.
pub async fn ws_handler(
    ws: WebSocketUpgrade,
    State(state): State<AppState>,
    Query(params): Query<WsParams>,
) -> AppResult<Response> {
    if let Some(expected) = state.config.app_token.as_deref() {
        if params.token.as_deref() != Some(expected) {
            return Err(AppError::Unauthorized);
        }
    }

    let receiver = state.events.subscribe();
    Ok(ws.on_upgrade(move |socket| handle_socket(socket, receiver)))
}

async fn handle_socket(mut socket: WebSocket, mut receiver: broadcast::Receiver<ChangeEvent>) {
    loop {
        tokio::select! {
            // Mensagens do cliente (usadas só para detectar fechamento).
            incoming = socket.recv() => {
                match incoming {
                    Some(Ok(Message::Close(_))) | None => break,
                    Some(Err(_)) => break,
                    Some(Ok(_)) => {}
                }
            }
            // Eventos do servidor.
            event = receiver.recv() => {
                match event {
                    Ok(change) => {
                        let payload = match serde_json::to_string(&change) {
                            Ok(payload) => payload,
                            Err(_) => continue,
                        };
                        if socket.send(Message::Text(payload.into())).await.is_err() {
                            break;
                        }
                    }
                    Err(broadcast::error::RecvError::Lagged(skipped)) => {
                        tracing::warn!("cliente de websocket atrasado ({skipped} eventos)");
                    }
                    Err(broadcast::error::RecvError::Closed) => break,
                }
            }
        }
    }
}
