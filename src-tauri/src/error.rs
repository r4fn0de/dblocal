use serde::{Deserialize, Serialize};
use std::fmt;

/// Erros da aplicação Tauri.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppError {
  pub message: String,
}

impl fmt::Display for AppError {
  fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
    write!(f, "{}", self.message)
  }
}

impl std::error::Error for AppError {}

impl From<String> for AppError {
  fn from(message: String) -> Self {
    Self { message }
  }
}

impl From<&str> for AppError {
  fn from(message: &str) -> Self {
    Self {
      message: message.to_string(),
    }
  }
}

impl From<sqlx::Error> for AppError {
  fn from(err: sqlx::Error) -> Self {
    Self {
      message: format!("Database error: {err}"),
    }
  }
}

impl From<serde_json::Error> for AppError {
  fn from(err: serde_json::Error) -> Self {
    Self {
      message: format!("JSON error: {err}"),
    }
  }
}

impl From<std::io::Error> for AppError {
    fn from(err: std::io::Error) -> Self {
        Self {
            message: format!("IO error: {err}"),
        }
    }
}

impl From<anyhow::Error> for AppError {
    fn from(err: anyhow::Error) -> Self {
        Self {
            message: err.to_string(),
        }
    }
}

impl AppError {
    pub fn anyhow(err: anyhow::Error) -> Self {
        Self {
            message: err.to_string(),
        }
    }
}
