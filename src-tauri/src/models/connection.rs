use serde::{Deserialize, Serialize};
use std::fmt;
use std::str::FromStr;
use uuid::Uuid;

/// Representa uma conexão PostgreSQL salva pelo usuário.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Connection {
  /// ID único da conexão (UUID v4).
  pub id: String,
  /// Nome amigável para identificar a conexão (ex: "Produção", "Local").
  pub name: String,
  /// Host do servidor PostgreSQL.
  pub host: String,
  /// Porta do servidor (padrão 5432).
  pub port: u16,
  /// Nome do database.
  pub database: String,
  /// Nome de usuário.
  pub username: String,
  /// Senha (será criptografada antes de salvar).
  pub password: String,
  /// Modo SSL (disable, prefer, require, verify-ca, verify-full).
  pub ssl_mode: SslMode,
  /// URL de conexão completa (opcional, se fornecida sobrescreve os campos).
  pub url: Option<String>,
  /// Marca conexão local criada com Postgres embedded.
  pub is_local: Option<bool>,
  /// Connection string explícita (usada em conexões locais).
  pub connection_string: Option<String>,
  /// Versão de PostgreSQL solicitada/criada.
  pub postgres_version: Option<String>,
  /// Tag opcional para agrupar/identificar a conexão.
  pub tag: Option<String>,
  /// Cor opcional em hexadecimal (#RRGGBB).
  pub color: Option<String>,
  /// Preferência de start automático para DBs locais.
  pub local_auto_start: Option<bool>,
}

/// Erro ao fazer parse de URL PostgreSQL.
#[derive(Debug, Clone)]
pub struct ParseUrlError(String);

impl fmt::Display for ParseUrlError {
  fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
    write!(f, "Invalid PostgreSQL URL: {}", self.0)
  }
}

impl std::error::Error for ParseUrlError {}

impl From<url::ParseError> for ParseUrlError {
  fn from(err: url::ParseError) -> Self {
    Self(format!("{err}"))
  }
}

/// Modos de conexão SSL suportados.
#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum SslMode {
  /// Não usar SSL.
  Disable,
  /// Tentar SSL primeiro, fallback para não-SSL.
  #[default]
  Prefer,
  /// Requerer SSL.
  Require,
  /// Requerer SSL e verificar CA.
  VerifyCa,
  /// Requerer SSL e verificar hostname.
  VerifyFull,
}

impl Connection {
  /// Cria uma nova conexão com ID gerado automaticamente.
  #[must_use]
  pub fn new(
    name: impl Into<String>,
    host: impl Into<String>,
    port: u16,
    database: impl Into<String>,
    username: impl Into<String>,
    password: impl Into<String>,
    ssl_mode: SslMode,
  ) -> Self {
    Self {
      id: Uuid::new_v4().to_string(),
      name: name.into(),
      host: host.into(),
      port,
      database: database.into(),
      username: username.into(),
      password: password.into(),
      ssl_mode,
      url: None,
      is_local: None,
      connection_string: None,
      postgres_version: None,
      tag: None,
      color: None,
      local_auto_start: None,
    }
  }

  /// Cria uma conexão a partir de uma URL PostgreSQL.
  /// Perfeito para URLs do Neon, Supabase, etc.
  /// # Errors
  /// Retorna `ParseUrlError` se a URL for inválida.
  pub fn from_url(name: impl Into<String>, url_str: &str) -> Result<Self, ParseUrlError> {
    let parsed = url::Url::parse(url_str)?;

    if parsed.scheme() != "postgres" && parsed.scheme() != "postgresql" {
      return Err(ParseUrlError(format!(
        "Invalid scheme: {}",
        parsed.scheme()
      )));
    }

    let host = parsed
      .host_str()
      .ok_or_else(|| ParseUrlError("Missing host".into()))?
      .to_string();
    let port = parsed.port().unwrap_or(5432);
    let username = parsed.username().to_string();
    let password = parsed.password().unwrap_or("").to_string();

    // Extrai database do path (remove leading /)
    let database = parsed.path().trim_start_matches('/').to_string();
    let database = if database.is_empty() {
      "postgres".to_string()
    } else {
      database
    };

    // Extrai sslmode dos query params
    let ssl_mode = parsed
      .query_pairs()
      .find(|(k, _)| k == "sslmode")
      .map(|(_, v)| SslMode::parse_lossy(&v))
      .unwrap_or_default();

    Ok(Self {
      id: Uuid::new_v4().to_string(),
      name: name.into(),
      host,
      port,
      database,
      username,
      password,
      ssl_mode,
      url: Some(url_str.to_string()),
      is_local: None,
      connection_string: None,
      postgres_version: None,
      tag: None,
      color: None,
      local_auto_start: None,
    })
  }

  /// Constrói a connection string para sqlx.
  /// Se `url` estiver definido, retorna ela; caso contrário, constrói dos campos.
  #[must_use]
  pub fn connection_string(&self) -> String {
    if let Some(ref connection_string) = self.connection_string {
      return connection_string.clone();
    }
    if let Some(ref url) = self.url {
      return url.clone();
    }
    format!(
      "postgres://{}:{}@{}:{}/{}?sslmode={}",
      self.username,
      self.password,
      self.host,
      self.port,
      self.database,
      self.ssl_mode.as_str()
    )
  }
}

impl SslMode {
  /// Retorna a string do sslmode para a URL de conexão.
  #[must_use]
  pub const fn as_str(&self) -> &'static str {
    match self {
      Self::Disable => "disable",
      Self::Prefer => "prefer",
      Self::Require => "require",
      Self::VerifyCa => "verify-ca",
      Self::VerifyFull => "verify-full",
    }
  }

  /// Converte uma string em SslMode.
  #[must_use]
  pub fn parse_lossy(s: &str) -> Self {
    match s {
      "disable" => Self::Disable,
      "require" => Self::Require,
      "verify-ca" => Self::VerifyCa,
      "verify-full" => Self::VerifyFull,
      _ => Self::Prefer,
    }
  }
}

impl FromStr for SslMode {
  type Err = ParseUrlError;

  fn from_str(s: &str) -> Result<Self, Self::Err> {
    let mode = match s {
      "disable" => Self::Disable,
      "prefer" => Self::Prefer,
      "require" => Self::Require,
      "verify-ca" => Self::VerifyCa,
      "verify-full" => Self::VerifyFull,
      _ => return Err(ParseUrlError(format!("Invalid sslmode: {s}"))),
    };
    Ok(mode)
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn connection_generates_uuid() {
    let conn = Connection::new(
      "test",
      "localhost",
      5432,
      "db",
      "user",
      "pass",
      SslMode::Prefer,
    );
    assert!(!conn.id.is_empty());
    assert_eq!(conn.id.len(), 36); // UUID v4 length
  }

  #[test]
  fn connection_string_format() {
    let conn = Connection::new(
      "test",
      "localhost",
      5432,
      "mydb",
      "admin",
      "secret",
      SslMode::Require,
    );
    let expected = "postgres://admin:secret@localhost:5432/mydb?sslmode=require";
    assert_eq!(conn.connection_string(), expected);
  }

  #[test]
  fn ssl_mode_as_str() {
    assert_eq!(SslMode::Disable.as_str(), "disable");
    assert_eq!(SslMode::Prefer.as_str(), "prefer");
    assert_eq!(SslMode::Require.as_str(), "require");
    assert_eq!(SslMode::VerifyCa.as_str(), "verify-ca");
    assert_eq!(SslMode::VerifyFull.as_str(), "verify-full");
  }
}
