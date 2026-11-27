//! Linhas sem as quais o app não funciona.
//!
//! Dois projetos são singletons, não conteúdo do usuário: `Notas` (destino dos
//! cards criados nas anotações) e `Mesa` (acervo de NPCs e encontros do RPG,
//! com as colunas `Encontros` e `NPCs`). No Postgres eles vinham dos `INSERT`s
//! das migrações 0007 e 0051; com um schema consolidado, o schema nasce vazio e
//! o papel das migrações passa a ser deste módulo — idempotente, roda em todo
//! boot e nunca duplica.

use sqlx::SqlitePool;

/// Garante o projeto das Notas e o acervo da Mesa. Sem isto, a tela da Mesa
/// abre vazia ("a Mesa não tem acervo interno") e o botão de nota do dia não
/// tem onde gravar.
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

    let mesa: Option<uuid::Uuid> = sqlx::query_scalar("SELECT id FROM projects WHERE is_mesa")
        .fetch_optional(pool)
        .await?;
    let mesa_id = match mesa {
        Some(id) => id,
        None => {
            tracing::info!("criando o acervo da Mesa (NPCs e encontros)");
            sqlx::query(
                "INSERT INTO projects (id, name, description, color, position, profile, is_mesa) \
                 VALUES (?, 'Mesa', 'Acervo da Mesa: NPCs e encontros', '#8b93a1', 0, 'dnd', true)",
            )
            .bind(uuid::Uuid::new_v4())
            .execute(pool)
            .await?;
            sqlx::query_scalar("SELECT id FROM projects WHERE is_mesa")
                .fetch_one(pool)
                .await?
        }
    };

    // As colunas do acervo. Uma instalação que já as tem (ou que o usuário
    // renomeou) não é tocada: só entra o que falta.
    let secoes: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM sections WHERE project_id = ?")
        .bind(&mesa_id)
        .fetch_one(pool)
        .await?;
    if secoes == 0 {
        for (posicao, nome) in ["Encontros", "NPCs"].iter().enumerate() {
            sqlx::query("INSERT INTO sections (id, project_id, name, position) VALUES (?, ?, ?, ?)")
                .bind(uuid::Uuid::new_v4())
                .bind(&mesa_id)
                .bind(nome)
                .bind(posicao as f64)
                .execute(pool)
                .await?;
        }
    }

    Ok(())
}
