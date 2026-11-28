//! Configuração do cliente: endereço do `kangen-server` e token.

use std::env;

/// Endereço base do servidor, sem barra no fim.
#[derive(Debug, Clone)]
pub struct Config {
    pub base_url: String,
    pub token: Option<String>,
}

impl Config {
    /// `KANGEN_URL` (padrão `http://127.0.0.1:8787`) e `KANGEN_TOKEN`
    /// (aceita `APP_TOKEN` como apelido, o nome que o servidor usa).
    pub fn from_env() -> Self {
        let base_url = env::var("KANGEN_URL")
            .unwrap_or_else(|_| "http://127.0.0.1:8787".to_string())
            .trim_end_matches('/')
            .to_string();

        let token = env::var("KANGEN_TOKEN")
            .or_else(|_| env::var("APP_TOKEN"))
            .ok()
            .filter(|token| !token.trim().is_empty());

        Self { base_url, token }
    }

    pub fn api_base(&self) -> String {
        format!("{}/api/v1", self.base_url)
    }

    /// URL do WebSocket de eventos (`/api/v1/ws`, com o token na query).
    pub fn ws_url(&self) -> String {
        let base = self.base_url.replacen("https://", "wss://", 1);
        let base = base.replacen("http://", "ws://", 1);
        match &self.token {
            Some(token) => format!("{base}/api/v1/ws?token={token}"),
            None => format!("{base}/api/v1/ws"),
        }
    }
}
