use anyhow::Result;
use postgresql_embedded::PostgreSQL;
use std::path::PathBuf;
use std::sync::Arc;
use tokio::sync::RwLock;

pub struct PostgresBinary {
    inner: Arc<RwLock<Option<PostgreSQL>>>,
    install_path: PathBuf,
}

impl PostgresBinary {
    pub fn new(install_path: PathBuf) -> Self {
        Self {
            inner: Arc::new(RwLock::new(None)),
            install_path,
        }
    }

    pub async fn get_or_install(&self) -> Result<PostgreSQL> {
        let mut guard = self.inner.write().await;
        if let Some(ref pg) = *guard {
            return Ok(pg.clone());
        }
        let mut pg = PostgreSQL::default();
        pg.setup().await?;
        *guard = Some(pg.clone());
        Ok(pg)
    }

    pub fn install_path(&self) -> &PathBuf {
        &self.install_path
    }

    pub async fn is_installed(&self) -> bool {
        self.inner.read().await.is_some()
    }
}

impl Clone for PostgresBinary {
    fn clone(&self) -> Self {
        Self {
            inner: Arc::clone(&self.inner),
            install_path: self.install_path.clone(),
        }
    }
}