//! Linhas sem as quais o app não funciona.
//!
//! `Notas` é singleton, não conteúdo do usuário: é o destino dos cards criados
//! nas anotações do dia. No Postgres ele vinha do `INSERT` da migração 0007;
//! com um schema consolidado, o schema nasce vazio e o papel da migração passa
//! a ser deste módulo — idempotente, roda em todo boot e nunca duplica.
//!
//! O acervo da Mesa (perfil `dnd`) que nascia aqui saiu junto com o vertical do
//! RPG. Projetos antigos com esse perfil continuam no banco, intactos.

use sqlx::SqlitePool;

/// Garante o projeto das Notas. Sem isto, o botão de nota do dia não tem onde
/// gravar.
pub async fn garantir_singletons(pool: &SqlitePool) -> anyhow::Result<()> {
    let notas: Option<uuid::Uuid> = sqlx::query_scalar("SELECT id FROM projects WHERE is_journal")
        .fetch_optional(pool)
        .await?;
    if notas.is_none() {
        tracing::info!("criando o projeto das Notas");
        sqlx::query(
            "INSERT INTO projects (id, name, description, color, position, is_journal) \
             VALUES (?, 'Notas', 'Cards criados nas anotações do dia', '#8b93a1', 0, true)",
        )
        .bind(uuid::Uuid::new_v4())
        .execute(pool)
        .await?;
    }

    Ok(())
}
