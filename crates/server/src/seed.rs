//! Catálogo de RPG embutido.
//!
//! Uma instalação nova nasce sem classes, espécies, itens, magias e monstros —
//! as telas de ficha, bestiário e acervo ficariam vazias. Este módulo carrega
//! o catálogo (gerado do banco de referência por `tools/export-data.py --seed`)
//! na primeira execução, quando `dnd_classes` está vazia.

/// `INSERT`s do catálogo, embutidos no binário.
const CATALOGO: &str = include_str!("../seed/catalogo.sql");

/// Popula o catálogo se o banco é novo. Nunca sobrescreve nem duplica: uma vez
/// que existe qualquer classe, o passo é pulado.
pub async fn aplicar_se_preciso(pool: &sqlx::SqlitePool) -> anyhow::Result<()> {
    let existentes: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM dnd_classes")
        .fetch_one(pool)
        .await?;
    if existentes > 0 {
        return Ok(());
    }

    tracing::info!("catálogo vazio: carregando o catálogo embutido do RPG");
    let inicio = std::time::Instant::now();
    sqlx::raw_sql(CATALOGO).execute(pool).await?;
    tracing::info!(
        "catálogo carregado em {} ms",
        inicio.elapsed().as_millis()
    );
    Ok(())
}
