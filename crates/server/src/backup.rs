//! Backup do banco dentro do próprio servidor.
//!
//! O banco é um arquivo SQLite em WAL: copiar o `.db` com `cp` enquanto o
//! servidor escreve pode sair inconsistente. `VACUUM INTO` gera uma cópia
//! compacta e consistente sem parar o serviço — é o mesmo comando que o
//! `scripts/backup.sh` usa.
//!
//! O job roda no boot e a cada 24 h. Fica no binário (e não numa unit do
//! systemd ou numa tarefa do Windows) porque o kangen tem de se manter
//! funcionando igual nos três sistemas.

use std::path::{Path, PathBuf};
use std::time::Duration;

use sqlx::SqlitePool;

/// Nome do arquivo de backup, com data e hora UTC (`kangen-AAAAMMDDTHHMMSS.db`).
fn nome_do_backup() -> String {
    format!("kangen-{}.db", chrono::Utc::now().format("%Y%m%dT%H%M%S"))
}

/// Caminho entre aspas simples para o SQL. O caminho vem do ambiente ou do
/// diretório de dados, mas aspas na pasta quebrariam o comando.
fn citado(caminho: &Path) -> String {
    format!("'{}'", caminho.display().to_string().replace('\'', "''"))
}

/// Gera um backup e remove os mais antigos, mantendo `keep`.
pub async fn uma_vez(pool: &SqlitePool, dir: &Path, keep: usize) -> anyhow::Result<()> {
    tokio::fs::create_dir_all(dir).await?;

    let destino = dir.join(nome_do_backup());
    let inicio = std::time::Instant::now();
    sqlx::query(&format!("VACUUM INTO {}", citado(&destino)))
        .execute(pool)
        .await?;

    let tamanho = tokio::fs::metadata(&destino).await.map(|m| m.len()).unwrap_or(0);
    tracing::info!(
        "backup: {} ({:.1} MB em {} ms)",
        destino.display(),
        tamanho as f64 / (1024.0 * 1024.0),
        inicio.elapsed().as_millis()
    );

    podar(dir, keep).await?;
    Ok(())
}

/// Mantém só os `keep` backups mais recentes (os nomes ordenam por data).
async fn podar(dir: &Path, keep: usize) -> anyhow::Result<()> {
    let mut nomes: Vec<String> = Vec::new();
    let mut entradas = tokio::fs::read_dir(dir).await?;
    while let Some(entrada) = entradas.next_entry().await? {
        let nome = entrada.file_name().to_string_lossy().to_string();
        if nome.starts_with("kangen-") && nome.ends_with(".db") {
            nomes.push(nome);
        }
    }
    if nomes.len() <= keep {
        return Ok(());
    }
    nomes.sort();
    let remover = nomes.len() - keep;
    for nome in nomes.into_iter().take(remover) {
        if let Err(erro) = tokio::fs::remove_file(dir.join(&nome)).await {
            tracing::warn!("backup: não consegui remover {nome}: {erro}");
        }
    }
    Ok(())
}

/// Agenda o backup diário. O primeiro roda logo na subida (cobre o tempo em
/// que o servidor ficou parado); os seguintes, a cada 24 h.
pub fn agendar(pool: SqlitePool, dir: PathBuf, keep: usize) {
    tokio::spawn(async move {
        let mut ticker = tokio::time::interval(Duration::from_secs(24 * 60 * 60));
        loop {
            ticker.tick().await;
            if let Err(erro) = uma_vez(&pool, &dir, keep).await {
                tracing::warn!("backup falhou: {erro:#}");
            }
        }
    });
}
