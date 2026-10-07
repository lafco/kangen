use std::env;

use anyhow::{anyhow, Context};

/// Configuração carregada do ambiente (`.env` + variáveis de processo).
#[derive(Debug, Clone)]
pub struct Config {
    pub database_url: String,
    pub bind_addr: String,
    /// Quando definido, `/api/v1` exige este token.
    pub app_token: Option<String>,
}

impl Config {
    pub fn from_env() -> anyhow::Result<Self> {
        let database_url = env::var("DATABASE_URL")
            .context("variável de ambiente DATABASE_URL não definida")?;

        let bind_addr = env::var("BIND_ADDR").unwrap_or_else(|_| "127.0.0.1:8787".to_string());

        let app_token = env::var("APP_TOKEN")
            .ok()
            .map(|t| t.trim().to_string())
            .filter(|t| !t.is_empty());

        if database_url.trim().is_empty() {
            return Err(anyhow!("DATABASE_URL está vazia"));
        }

        Ok(Self {
            database_url,
            bind_addr,
            app_token,
        })
    }

    /// `true` se o guard de token está ativo.
    pub fn auth_enabled(&self) -> bool {
        self.app_token.is_some()
    }
}
