//! Cliente HTTP da API do kangen.
//!
//! Só leitura do que a tela usa + os `PATCH`/`POST`/`DELETE` que o board
//! precisa. As respostas são `serde`, então cada método devolve o tipo final.

use anyhow::{Context as _, Result, anyhow};
use reqwest::{Method, StatusCode};
use serde::de::DeserializeOwned;
use serde_json::Value;

use crate::config::Config;
use crate::model::{Category, ChangeEvent, ChecklistItem, Project, Section, Task, TaskCategory};

#[derive(Clone)]
pub struct Api {
    http: reqwest::Client,
    base: String,
    token: Option<String>,
}

impl Api {
    pub fn new(config: &Config) -> Self {
        Self {
            http: reqwest::Client::builder()
                .timeout(std::time::Duration::from_secs(15))
                .build()
                .expect("cliente HTTP"),
            base: config.api_base(),
            token: config.token.clone(),
        }
    }

    async fn request<T: DeserializeOwned>(
        &self,
        method: Method,
        path: &str,
        body: Option<Value>,
    ) -> Result<T> {
        let mut request = self
            .http
            .request(method.clone(), format!("{}{}", self.base, path));
        if let Some(token) = &self.token {
            request = request.bearer_auth(token);
        }
        if let Some(body) = body {
            request = request.json(&body);
        }

        let response = request
            .send()
            .await
            .with_context(|| format!("{method} {path}"))?;
        let status = response.status();

        // `DELETE` é idempotente: apagar o que já não existe não é erro.
        if status == StatusCode::NOT_FOUND && method == Method::DELETE {
            return Err(anyhow!("já não existe"));
        }
        if !status.is_success() {
            let message = match response.json::<Value>().await {
                Ok(value) => value
                    .get("error")
                    .and_then(Value::as_str)
                    .map(str::to_string)
                    .unwrap_or_else(|| status.to_string()),
                Err(_) => status.to_string(),
            };
            return Err(anyhow!("{message}"));
        }

        if status == StatusCode::NO_CONTENT {
            return serde_json::from_str("null").map_err(Into::into);
        }

        response
            .json::<T>()
            .await
            .with_context(|| format!("resposta de {method} {path}"))
    }

    pub async fn list_projects(&self) -> Result<Vec<Project>> {
        self.request(Method::GET, "/projects", None).await
    }

    pub async fn list_sections(&self, project_id: &str) -> Result<Vec<Section>> {
        self.request(
            Method::GET,
            &format!("/projects/{project_id}/sections"),
            None,
        )
        .await
    }

    pub async fn list_tasks(&self, project_id: &str) -> Result<Vec<Task>> {
        self.request(Method::GET, &format!("/projects/{project_id}/tasks"), None)
            .await
    }

    pub async fn list_categories(&self, project_id: &str) -> Result<Vec<Category>> {
        self.request(
            Method::GET,
            &format!("/projects/{project_id}/categories"),
            None,
        )
        .await
    }

    pub async fn list_task_categories(&self) -> Result<Vec<TaskCategory>> {
        self.request(Method::GET, "/task-categories", None).await
    }

    pub async fn list_checklist(&self, project_id: &str) -> Result<Vec<ChecklistItem>> {
        self.request(
            Method::GET,
            &format!("/projects/{project_id}/checklist-items"),
            None,
        )
        .await
    }

    pub async fn create_task(&self, project_id: &str, body: Value) -> Result<Task> {
        self.request(
            Method::POST,
            &format!("/projects/{project_id}/tasks"),
            Some(body),
        )
        .await
    }

    pub async fn update_task(&self, task_id: &str, body: Value) -> Result<Task> {
        self.request(Method::PATCH, &format!("/tasks/{task_id}"), Some(body))
            .await
    }

    pub async fn delete_task(&self, task_id: &str) -> Result<()> {
        self.request::<Value>(Method::DELETE, &format!("/tasks/{task_id}"), None)
            .await
            .map(|_| ())
    }

    /// Reconecta o WebSocket de eventos. O `kangen-server` reenvia tudo o que
    /// mudar a partir daí; o cliente só recarrega o projeto aberto.
    pub async fn stream_changes(
        config: &Config,
        sink: futures::channel::mpsc::UnboundedSender<ChangeEvent>,
    ) {
        use futures::StreamExt as _;

        loop {
            match tokio_tungstenite::connect_async(config.ws_url()).await {
                Ok((mut stream, _)) => {
                    tracing::info!(url = %config.ws_url(), "websocket conectado");
                    while let Some(message) = stream.next().await {
                        match message {
                            Ok(tokio_tungstenite::tungstenite::Message::Text(text)) => {
                                match serde_json::from_str::<ChangeEvent>(&text) {
                                    Ok(event) => {
                                        if sink.unbounded_send(event).is_err() {
                                            return;
                                        }
                                    }
                                    Err(error) => {
                                        tracing::warn!(%error, "evento de websocket inválido")
                                    }
                                }
                            }
                            Ok(tokio_tungstenite::tungstenite::Message::Close(_)) => break,
                            Ok(_) => {}
                            Err(error) => {
                                tracing::warn!(%error, "websocket caiu");
                                break;
                            }
                        }
                    }
                }
                Err(error) => tracing::warn!(%error, "não conectou no websocket"),
            }

            // Rede caiu (ou o servidor reiniciou): tenta de novo em 2s.
            tokio::time::sleep(std::time::Duration::from_secs(2)).await;
        }
    }
}
