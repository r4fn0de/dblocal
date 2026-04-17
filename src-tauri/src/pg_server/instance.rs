use anyhow::{anyhow, Result};
use postgresql_embedded::{PostgreSQL, SettingsBuilder};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Arc;
use tokio::sync::RwLock;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LocalDbInfo {
    pub id: String,
    pub name: String,
    pub running: bool,
    pub port: Option<u16>,
    pub connection_string: String,
}

pub struct PgInstanceManager {
    instances: Arc<RwLock<HashMap<String, (u16, bool)>>>,
    data_dir: PathBuf,
}

impl PgInstanceManager {
    pub fn new(data_dir: PathBuf) -> Result<Self> {
        std::fs::create_dir_all(&data_dir)?;
        Ok(Self {
            instances: Arc::new(RwLock::new(HashMap::new())),
            data_dir: data_dir.clone(),
        })
    }

    pub fn data_dir(&self) -> &PathBuf {
        &self.data_dir
    }

    pub async fn create(&self, id: &str, name: &str) -> Result<LocalDbInfo> {
        let settings = SettingsBuilder::new()
            .port(0)
            .build();
        let mut pg = PostgreSQL::new(settings);
        pg.setup().await?;

        let port = pg.settings().port;

        pg.start().await.map_err(|e| anyhow!("start: {}", e))?;

        pg.create_database(name)
            .await
            .map_err(|e| anyhow!("create db: {}", e))?;

        let conn_str = format!("postgresql://postgres@127.0.0.1:{}/{}", port, name);

        self.instances
            .write()
            .await
            .insert(id.to_string(), (port, true));

        Ok(LocalDbInfo {
            id: id.to_string(),
            name: name.to_string(),
            running: true,
            port: Some(port),
            connection_string: conn_str,
        })
    }

    pub async fn start(&self, id: &str) -> Result<LocalDbInfo> {
        let instances = self.instances.read().await;
        if let Some((port, running)) = instances.get(id) {
            if *running {
                return Ok(LocalDbInfo {
                    id: id.to_string(),
                    name: String::new(),
                    running: true,
                    port: Some(*port),
                    connection_string: format!("postgresql://postgres@127.0.0.1:{}", port),
                });
            }
        }
        Err(anyhow!("Instance not found or not running: {}", id))
    }

    pub async fn stop(&self, id: &str) -> Result<()> {
        let mut instances = self.instances.write().await;
        if let Some((_port, running)) = instances.get_mut(id) {
            if *running {
                *running = false;
                return Ok(());
            }
        }
        Ok(())
    }

    pub async fn delete(&self, id: &str) -> Result<()> {
        self.stop(id).await?;
        let mut instances = self.instances.write().await;
        instances.remove(id);
        let data_dir = self.data_dir.join(id);
        if data_dir.exists() {
            std::fs::remove_dir_all(data_dir)?;
        }
        Ok(())
    }

    pub async fn list(&self) -> Vec<LocalDbInfo> {
        let instances = self.instances.read().await;
        instances
            .iter()
            .map(|(id, (port, running))| LocalDbInfo {
                id: id.clone(),
                name: String::new(),
                running: *running,
                port: Some(*port),
                connection_string: format!("postgresql://postgres@127.0.0.1:{}", port),
            })
            .collect()
    }

    pub async fn status(&self, id: &str) -> Result<LocalDbInfo> {
        let instances = self.instances.read().await;
        if let Some((port, running)) = instances.get(id) {
            return Ok(LocalDbInfo {
                id: id.to_string(),
                name: String::new(),
                running: *running,
                port: Some(*port),
                connection_string: format!("postgresql://postgres@127.0.0.1:{}", port),
            });
        }
        Err(anyhow!("Instance not found: {}", id))
    }
}