use rusqlite::Connection;
use std::{
    path::{Path, PathBuf},
    time::Duration,
};

/// Each operation owns a connection; shared application state contains only its path.
#[derive(Clone)]
pub struct Database {
    path: PathBuf,
}

impl Database {
    pub fn initialize(directory: PathBuf) -> Result<Self, String> {
        std::fs::create_dir_all(&directory).map_err(|error| error.to_string())?;
        // Preserve the location used by the original text library.
        let database = Self {
            path: directory.join("library.sqlite3"),
        };
        let mut connection = database.connect()?;
        let version = schema_version(&connection)?;
        if version > SCHEMA_VERSION {
            return Err(newer_schema_error(version));
        }
        if version < SCHEMA_VERSION {
            backup_pre_migration(&database.path, version)?;
        }
        initialize_schema(&mut connection)?;
        Ok(database)
    }

    pub fn connect(&self) -> Result<Connection, String> {
        let connection = Connection::open(&self.path).map_err(|error| error.to_string())?;
        connection
            .busy_timeout(Duration::from_secs(5))
            .map_err(|error| error.to_string())?;
        connection
            .pragma_update(None, "foreign_keys", true)
            .map_err(|error| error.to_string())?;
        Ok(connection)
    }

    pub fn thumbnail_directory(&self) -> PathBuf {
        self.path
            .parent()
            .unwrap_or_else(|| Path::new("."))
            .join("thumbnails")
    }

    pub fn pdf_directory(&self) -> PathBuf {
        self.path
            .parent()
            .unwrap_or_else(|| Path::new("."))
            .join("pdfs")
    }
}

/// Current library schema version. Bump only together with a migration step
/// below that upgrades the previous version to the new shape.
const SCHEMA_VERSION: i64 = 3;

fn schema_version(connection: &Connection) -> Result<i64, String> {
    connection
        .pragma_query_value(None, "user_version", |row| row.get(0))
        .map_err(|error| error.to_string())
}

fn newer_schema_error(version: i64) -> String {
    format!(
        "This library uses database version {version}, but this version of \
         Sori supports up to {SCHEMA_VERSION}. Update Sori to open it."
    )
}

/// Copy the database aside before a migration runs. The copy is a manual
/// recovery aid only; failed migrations roll back on their own.
fn backup_pre_migration(path: &Path, version: i64) -> Result<(), String> {
    // A fresh database is a zero-byte placeholder created by opening the
    // connection; there is nothing to preserve yet.
    match std::fs::metadata(path) {
        Ok(metadata) if metadata.len() > 0 => {}
        _ => return Ok(()),
    }
    let mut backup = path.as_os_str().to_owned();
    backup.push(format!(".pre-v{version}.bak"));
    std::fs::copy(path, Path::new(&backup)).map_err(|error| error.to_string())?;
    Ok(())
}

fn set_schema_version(connection: &Connection, version: i64) -> Result<(), String> {
    connection
        .pragma_update(None, "user_version", version)
        .map_err(|error| error.to_string())
}

fn initialize_schema(connection: &mut Connection) -> Result<(), String> {
    let version = schema_version(connection)?;
    if version > SCHEMA_VERSION {
        return Err(newer_schema_error(version));
    }
    if version == SCHEMA_VERSION {
        return Ok(());
    }
    let transaction = connection
        .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
        .map_err(|error| error.to_string())?;
    if version == 0 {
        transaction
            .execute_batch(include_str!("schema.sql"))
            .map_err(|error| error.to_string())?;
        set_schema_version(&transaction, 1)?;
    }
    if version <= 1 {
        migrate_v1_to_v2(&transaction)?;
    }
    if version <= 2 {
        migrate_v2_to_v3(&transaction)?;
    }
    transaction.commit().map_err(|error| error.to_string())
}

/// Upgrade a v1 library to v2. Databases labelled v1 predate released builds
/// and are not all the same shape: some miss newer tables entirely, and some
/// miss columns that later builds folded in. Every step is therefore
/// idempotent — create-if-missing, add-column-if-missing. After this step,
/// v2 is the first version with a guaranteed shape.
fn migrate_v1_to_v2(transaction: &rusqlite::Transaction<'_>) -> Result<(), String> {
    transaction
        .execute_batch(include_str!("schema.sql"))
        .map_err(|error| error.to_string())?;
    for (column, definition) in [
        ("duration", "REAL NOT NULL DEFAULT 0"),
        ("thumbnail", "TEXT"),
    ] {
        if !has_column(transaction, "videos", column)? {
            transaction
                .execute(
                    &format!("ALTER TABLE videos ADD COLUMN {column} {definition}"),
                    [],
                )
                .map_err(|error| error.to_string())?;
        }
    }
    if !has_column(transaction, "documents", "pdf_path")? {
        transaction
            .execute("ALTER TABLE documents ADD COLUMN pdf_path TEXT", [])
            .map_err(|error| error.to_string())?;
    }
    if !has_column(transaction, "documents", "thumbnail")? {
        transaction
            .execute("ALTER TABLE documents ADD COLUMN thumbnail TEXT", [])
            .map_err(|error| error.to_string())?;
    }
    set_schema_version(transaction, 2)
}

/// Upgrade a v2 library to v3: adds per-word review scheduling state.
/// The baseline schema's create-if-missing table covers existing rows,
/// which simply have no review row yet (new words for review).
fn migrate_v2_to_v3(transaction: &rusqlite::Transaction<'_>) -> Result<(), String> {
    transaction
        .execute_batch(include_str!("schema.sql"))
        .map_err(|error| error.to_string())?;
    set_schema_version(transaction, 3)
}

fn has_column(connection: &Connection, table: &str, column: &str) -> Result<bool, String> {
    let mut statement = connection
        .prepare(&format!("PRAGMA table_info({table})"))
        .map_err(|error| error.to_string())?;
    let mut rows = statement.query([]).map_err(|error| error.to_string())?;
    while let Some(row) = rows.next().map_err(|error| error.to_string())? {
        let name: String = row.get(1).map_err(|error| error.to_string())?;
        if name == column {
            return Ok(true);
        }
    }
    Ok(false)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn initializes_existing_document_library() {
        let mut connection = Connection::open_in_memory().unwrap();
        connection.execute_batch(
            "CREATE TABLE documents (id INTEGER PRIMARY KEY, title TEXT NOT NULL, content TEXT NOT NULL);
             INSERT INTO documents VALUES (7, '한국어', '안녕하세요');",
        ).unwrap();
        initialize_schema(&mut connection).unwrap();
        initialize_schema(&mut connection).unwrap();
        assert!(has_column(&connection, "documents", "pdf_path").unwrap());
        let document: (i64, String, String) = connection
            .query_row("SELECT id, title, content FROM documents", [], |row| {
                Ok((row.get(0)?, row.get(1)?, row.get(2)?))
            })
            .unwrap();
        assert_eq!(document, (7, "한국어".into(), "안녕하세요".into()));
        assert_eq!(schema_version(&connection).unwrap(), SCHEMA_VERSION);
    }

    #[test]
    fn adds_video_metadata_columns_to_existing_database() {
        let mut connection = Connection::open_in_memory().unwrap();
        connection
            .execute_batch(
                "CREATE TABLE videos (
                     id INTEGER PRIMARY KEY AUTOINCREMENT,
                     path TEXT NOT NULL UNIQUE,
                     title TEXT NOT NULL,
                     seconds REAL NOT NULL DEFAULT 0,
                     sidecar TEXT
                 );
                 INSERT INTO videos (path, title, seconds) VALUES ('/tmp/old.mkv', 'Old', 12.5);",
            )
            .unwrap();
        initialize_schema(&mut connection).unwrap();
        assert!(has_column(&connection, "videos", "duration").unwrap());
        assert!(has_column(&connection, "videos", "thumbnail").unwrap());
        let (title, seconds, duration, thumbnail): (String, f64, f64, Option<String>) = connection
            .query_row(
                "SELECT title, seconds, duration, thumbnail FROM videos",
                [],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
            )
            .unwrap();
        assert_eq!(title, "Old");
        assert_eq!(seconds, 12.5);
        assert_eq!(duration, 0.0);
        assert_eq!(thumbnail, None);
    }

    #[test]
    fn failed_initialization_rolls_back_schema_and_version() {
        let mut connection = Connection::open_in_memory().unwrap();
        connection
            .execute("CREATE TABLE vocabulary (id INTEGER PRIMARY KEY)", [])
            .unwrap();
        assert!(initialize_schema(&mut connection).is_err());
        let version: i64 = connection
            .pragma_query_value(None, "user_version", |row| row.get(0))
            .unwrap();
        assert_eq!(version, 0);
        assert!(!connection.table_exists(None, "documents").unwrap());
    }

    #[test]
    fn rejects_newer_schema_without_modifying_the_database() {
        let mut connection = Connection::open_in_memory().unwrap();
        connection
            .execute_batch(
                "CREATE TABLE documents (id INTEGER PRIMARY KEY, title TEXT NOT NULL, content TEXT NOT NULL);
                 PRAGMA user_version = 99;",
            )
            .unwrap();
        let error = initialize_schema(&mut connection).unwrap_err();
        assert!(error.contains("99"), "unexpected error: {error}");
        assert_eq!(schema_version(&connection).unwrap(), 99);
        // The baseline schema must not have been applied.
        assert!(!connection.table_exists(None, "videos").unwrap());
    }

    #[test]
    fn migrates_legacy_v1_file_database_with_backup() {
        let directory = std::env::temp_dir().join(format!(
            "sori-db-migration-test-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::create_dir_all(&directory).unwrap();
        let database_path = directory.join("library.sqlite3");
        {
            let connection = Connection::open(&database_path).unwrap();
            connection
                .execute_batch(
                    "CREATE TABLE documents (id INTEGER PRIMARY KEY, title TEXT NOT NULL, content TEXT NOT NULL);
                     INSERT INTO documents VALUES (7, '한국어', '안녕하세요');
                     PRAGMA user_version = 1;",
                )
                .unwrap();
        }
        let database = Database::initialize(directory.clone()).unwrap();
        let backup_path = directory.join("library.sqlite3.pre-v1.bak");
        assert!(backup_path.exists(), "pre-migration backup was not created");
        let connection = database.connect().unwrap();
        assert_eq!(schema_version(&connection).unwrap(), SCHEMA_VERSION);
        assert!(has_column(&connection, "documents", "pdf_path").unwrap());
        assert!(connection.table_exists(None, "vocabulary").unwrap());
        let title: String = connection
            .query_row("SELECT title FROM documents WHERE id = 7", [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(title, "한국어");
        drop(connection);
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn migrates_v2_library_with_review_table_and_words_intact() {
        let directory = std::env::temp_dir().join(format!(
            "sori-db-migration-v2-test-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::create_dir_all(&directory).unwrap();
        let database_path = directory.join("library.sqlite3");
        {
            let connection = Connection::open(&database_path).unwrap();
            connection
                .execute_batch(
                    "CREATE TABLE documents (id INTEGER PRIMARY KEY, title TEXT NOT NULL, content TEXT NOT NULL);
                     CREATE TABLE vocabulary (
                         id INTEGER PRIMARY KEY,
                         word TEXT NOT NULL,
                         normalized_form TEXT,
                         document_id INTEGER,
                         source_title TEXT NOT NULL,
                         context TEXT NOT NULL,
                         created_at INTEGER NOT NULL DEFAULT (unixepoch())
                     );
                     INSERT INTO vocabulary (word, source_title, context)
                     VALUES ('학교', '이야기', '학교에 갔어요.');
                     PRAGMA user_version = 2;",
                )
                .unwrap();
        }
        let database = Database::initialize(directory.clone()).unwrap();
        assert!(database_path
            .with_file_name("library.sqlite3.pre-v2.bak")
            .exists());
        let connection = database.connect().unwrap();
        assert_eq!(schema_version(&connection).unwrap(), 3);
        assert!(connection.table_exists(None, "vocabulary_review").unwrap());
        let word: String = connection
            .query_row("SELECT word FROM vocabulary", [], |row| row.get(0))
            .unwrap();
        assert_eq!(word, "학교");
        let reviews: i64 = connection
            .query_row("SELECT count(*) FROM vocabulary_review", [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(reviews, 0);
        drop(connection);
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn documents_survive_database_reinitialization() {
        let directory = std::env::temp_dir().join(format!(
            "sori-db-test-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let database = Database::initialize(directory.clone()).unwrap();
        assert_eq!(database.pdf_directory(), directory.join("pdfs"));
        // A fresh database is created at the current version; no migration
        // runs, so no backup is taken.
        assert!(!directory.join("library.sqlite3.pre-v0.bak").exists());
        assert_eq!(
            schema_version(&database.connect().unwrap()).unwrap(),
            SCHEMA_VERSION
        );
        {
            let connection = database.connect().unwrap();
            crate::documents::import(&connection, "한국어.txt", "안녕하세요".as_bytes()).unwrap();
            let document_id = crate::documents::list(&connection).unwrap()[0].id;
            crate::progress::save(&connection, document_id, 0.6).unwrap();
            let foreign_keys: bool = connection
                .pragma_query_value(None, "foreign_keys", |row| row.get(0))
                .unwrap();
            assert!(foreign_keys);
        }
        let reopened = Database::initialize(directory.clone()).unwrap();
        let connection = reopened.connect().unwrap();
        let items = crate::documents::list(&connection).unwrap();
        assert_eq!(items.len(), 1);
        assert_eq!(
            crate::progress::read(&connection, items[0].id).unwrap(),
            0.6
        );
        assert_eq!(
            crate::documents::read(&connection, items[0].id).unwrap(),
            "안녕하세요"
        );
        drop(connection);
        std::fs::remove_dir_all(directory).unwrap();
    }
}
