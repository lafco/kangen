use std::env;
use std::path::PathBuf;

use anyhow::{anyhow, Context};

/// Configuração carregada do ambiente (`.env` + variáveis de processo).
#[derive(Debug, Clone)]
pub struct Config {
    pub database_url: String,
    pub bind_addr: String,
    /// Quando definido, `/api/v1` exige este token.
    pub app_token: Option<String>,
    /// Diretório do SPA compilado (`frontend/dist`). `None` = não servir estáticos.
    pub static_dir: Option<PathBuf>,
    /// Diretório das imagens enviadas, servido em `/media`. Criado se faltar.
    pub media_dir: PathBuf,
    /// Caminho do APK Android servido em `/kangen-android.apk` (para o QR code
    /// de instalação). `None` = a rota responde 404.
    pub apk_file: Option<PathBuf>,
    /// Diretório com os binários do app, servido em `/baixar` para quem não tem
    /// acesso ao repositório. `None` = a rota responde 404.
    pub downloads_dir: Option<PathBuf>,
    /// Host que ajuda a montar o endereço público nos logs. Opcional.
    pub public_url: Option<String>,
    /// Diretório dos backups automáticos (`VACUUM INTO` diário). `None` desliga
    /// o job — é o que `KANGEN_NO_BACKUP=1` faz.
    pub backup_dir: Option<PathBuf>,
    /// Quantos backups manter no diretório (os mais antigos saem).
    pub backup_keep: usize,
}

/// Diretório de dados do usuário: `$XDG_DATA_HOME/kangen` ou
/// `~/.local/share/kangen`.
pub fn data_dir() -> anyhow::Result<PathBuf> {
    let nao_vazio = |nome: &str| {
        env::var(nome)
            .ok()
            .map(PathBuf::from)
            .filter(|dir| !dir.as_os_str().is_empty())
    };

    // Unix (XDG) primeiro; no Windows não existe `HOME` nem `XDG_DATA_HOME`,
    // e o diretório por usuário é `%LOCALAPPDATA%` (fora do roaming).
    let base = nao_vazio("XDG_DATA_HOME")
        .or_else(|| {
            nao_vazio("HOME").map(|home| home.join(".local").join("share"))
        })
        .or_else(|| nao_vazio("LOCALAPPDATA"))
        .or_else(|| nao_vazio("APPDATA").map(|appdata| appdata.join("Local")))
        .context(
            "sem XDG_DATA_HOME, HOME, LOCALAPPDATA nem APPDATA: defina DATABASE_URL \
             e MEDIA_DIR",
        )?;
    let dir = base.join("kangen");
    std::fs::create_dir_all(&dir)
        .with_context(|| format!("não consegui criar {}", dir.display()))?;
    Ok(dir)
}

impl Config {
    pub fn from_env() -> anyhow::Result<Self> {
        // Sem `DATABASE_URL` o app roda em modo local: o banco é um arquivo no
        // diretório de dados do usuário (primeiro run cria tudo).
        let database_url = match env::var("DATABASE_URL") {
            Ok(url) if !url.trim().is_empty() => {
                if url.starts_with("postgres") {
                    return Err(anyhow!(
                        "DATABASE_URL aponta para Postgres ({url}). Esta versão roda em \
                         SQLite: aponte para um arquivo ou deixe em branco, e traga os \
                         dados com `python3 tools/export-data.py`."
                    ));
                }
                // Aceita tanto `caminho/banco.db` quanto `sqlite:caminho/banco.db`.
                url.trim_start_matches("sqlite:").to_string()
            }
            _ => {
                let caminho = data_dir()?.join("kangen.db");
                tracing::info!("DATABASE_URL não definida; usando {}", caminho.display());
                caminho.display().to_string()
            }
        };

        let bind_addr = env::var("BIND_ADDR").unwrap_or_else(|_| "127.0.0.1:8787".to_string());

        let app_token = env::var("APP_TOKEN")
            .ok()
            .map(|t| t.trim().to_string())
            .filter(|t| !t.is_empty());

        let static_dir = resolve_static_dir()?;

        let media_dir = match env::var("MEDIA_DIR") {
            Ok(dir) if !dir.trim().is_empty() => PathBuf::from(dir),
            // Modo local: as imagens ficam ao lado do banco.
            _ => data_dir().map(|dir| dir.join("media")).unwrap_or_else(|_| PathBuf::from("data/uploads")),
        };
        std::fs::create_dir_all(&media_dir)
            .with_context(|| format!("não consegui criar {}", media_dir.display()))?;

        // APK do app Android servido pelo QR code de instalação. Opcional: sem
        // ele, a rota /kangen-android.apk responde 404.
        let apk_file = env::var("APK_FILE")
            .ok()
            .map(PathBuf::from)
            .filter(|p| !p.as_os_str().is_empty());

        // Binários publicados para download (scripts/publish-binarios.sh).
        let downloads_dir = env::var("DOWNLOADS_DIR")
            .ok()
            .map(PathBuf::from)
            .filter(|p| !p.as_os_str().is_empty());

        let public_url = env::var("PUBLIC_URL")
            .ok()
            .map(|u| u.trim().to_string())
            .filter(|u| !u.is_empty());

        // Backup diário embutido: o mesmo caminho serve Linux e Windows, sem
        // depender de systemd nem do Agendador de Tarefas.
        let backup_dir = if env::var("KANGEN_NO_BACKUP").is_ok() {
            None
        } else {
            let dir = env::var("BACKUP_DIR")
                .ok()
                .map(PathBuf::from)
                .filter(|dir| !dir.as_os_str().is_empty())
                .or_else(|| data_dir().ok().map(|dir| dir.join("backups")));
            match &dir {
                Some(dir) => std::fs::create_dir_all(dir)
                    .with_context(|| format!("não consegui criar {}", dir.display()))?,
                None => tracing::warn!(
                    "sem diretório de backups (defina BACKUP_DIR ou rode com KANGEN_NO_BACKUP=1)"
                ),
            }
            dir
        };
        let backup_keep = env::var("BACKUP_KEEP")
            .ok()
            .and_then(|value| value.trim().parse::<usize>().ok())
            .filter(|value| *value > 0)
            .unwrap_or(14);

        Ok(Self {
            database_url,
            bind_addr,
            app_token,
            static_dir,
            media_dir,
            apk_file,
            downloads_dir,
            public_url,
            backup_dir,
            backup_keep,
        })
    }

    /// `true` se o guard de token está ativo.
    pub fn auth_enabled(&self) -> bool {
        self.app_token.is_some()
    }
}


/// `STATIC_DIR` explícito, ou `frontend/dist` se ele já tiver um `index.html`.
/// O caminho é canonicalizado para evitar problemas de resolução relativa.
fn resolve_static_dir() -> anyhow::Result<Option<PathBuf>> {
    let explicit = env::var("STATIC_DIR").ok().filter(|d| !d.trim().is_empty());

    let candidate = match &explicit {
        Some(dir) => PathBuf::from(dir),
        None => PathBuf::from("frontend/dist"),
    };

    if !candidate.join("index.html").exists() {
        if explicit.is_some() {
            return Err(anyhow!(
                "STATIC_DIR aponta para {} mas não há index.html ali; rode `npm run build` no frontend",
                candidate.display()
            ));
        }
        return Ok(None);
    }

    let absolute = std::fs::canonicalize(&candidate).unwrap_or(candidate);
    Ok(Some(absolute))
}
