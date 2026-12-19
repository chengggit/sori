use rusqlite::{Connection, OptionalExtension};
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
const SCHEMA_VERSION: i64 = 4;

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

/// Repair a v4 library whose review table predates the introduction timestamp.
fn ensure_introduced_at_column(connection: &Connection) -> Result<(), String> {
    if !has_column(connection, "vocabulary_review", "introduced_at")? {
        connection
            .execute(
                "ALTER TABLE vocabulary_review ADD COLUMN introduced_at INTEGER",
                [],
            )
            .map_err(|error| error.to_string())?;
    }
    Ok(())
}

fn initialize_schema(connection: &mut Connection) -> Result<(), String> {
    let version = schema_version(connection)?;
    if version > SCHEMA_VERSION {
        return Err(newer_schema_error(version));
    }
    if version == SCHEMA_VERSION {
        if version == 4 {
            ensure_introduced_at_column(connection)?;
        }
        return Ok(());
    }
    let rebuild_vocabulary =
        version > 0 && version < 4 && vocabulary_has_context_check(connection)?;
    let foreign_keys: bool = connection
        .pragma_query_value(None, "foreign_keys", |row| row.get(0))
        .map_err(|error| error.to_string())?;
    if rebuild_vocabulary && foreign_keys {
        connection
            .pragma_update(None, "foreign_keys", false)
            .map_err(|error| error.to_string())?;
    }
    let result = (|| {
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
        if version <= 3 {
            migrate_v3_to_v4(&transaction)?;
        }
        transaction.commit().map_err(|error| error.to_string())
    })();
    if rebuild_vocabulary && foreign_keys {
        let restored = connection
            .pragma_update(None, "foreign_keys", true)
            .map_err(|error| error.to_string());
        if result.is_ok() {
            restored?;
        }
    }
    result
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

/// Upgrade a v3 library to v4: adds user filter decks and relaxes the
/// vocabulary context constraint so manually created cards can omit an
/// example sentence. The table rebuild runs with foreign keys temporarily off
/// from `initialize_schema` so child rows survive the parent replacement.
fn migrate_v3_to_v4(transaction: &rusqlite::Transaction<'_>) -> Result<(), String> {
    transaction
        .execute_batch(include_str!("schema.sql"))
        .map_err(|error| error.to_string())?;
    ensure_introduced_at_column(transaction)?;
    if vocabulary_has_context_check(transaction)? {
        transaction
            .execute_batch(
                "DROP TABLE IF EXISTS vocabulary_v4;
                 CREATE TABLE vocabulary_v4 (
                     id INTEGER PRIMARY KEY,
                     word TEXT NOT NULL CHECK (length(trim(word)) > 0),
                     normalized_form TEXT CHECK (normalized_form IS NULL OR length(trim(normalized_form)) > 0),
                     document_id INTEGER REFERENCES documents(id) ON DELETE SET NULL,
                     source_title TEXT NOT NULL,
                     context TEXT NOT NULL,
                     created_at INTEGER NOT NULL DEFAULT (unixepoch()),
                     UNIQUE (document_id, word, context)
                 );
                 INSERT INTO vocabulary_v4 (id, word, normalized_form, document_id, source_title, context, created_at)
                 SELECT id, word, normalized_form, document_id, source_title, context, created_at FROM vocabulary;
                 DROP TABLE vocabulary;
                 ALTER TABLE vocabulary_v4 RENAME TO vocabulary;
                 CREATE INDEX IF NOT EXISTS vocabulary_document_id ON vocabulary(document_id);",
            )
            .map_err(|error| error.to_string())?;
    }
    set_schema_version(transaction, 4)
}

fn vocabulary_has_context_check(connection: &Connection) -> Result<bool, String> {
    let sql: Option<String> = connection
        .query_row(
            "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'vocabulary'",
            [],
            |row| row.get(0),
        )
        .optional()
        .map_err(|error| error.to_string())?;
    Ok(sql.is_some_and(|sql| sql.contains("length(trim(context))")))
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
    fn repairs_v4_review_table_missing_introduced_at() {
        let mut connection = Connection::open_in_memory().unwrap();
        connection
            .execute_batch(
                "CREATE TABLE vocabulary_review (
                     vocabulary_id INTEGER PRIMARY KEY,
                     ease REAL NOT NULL DEFAULT 2.5,
                     interval_seconds INTEGER NOT NULL DEFAULT 0,
                     repetitions INTEGER NOT NULL DEFAULT 0,
                     lapses INTEGER NOT NULL DEFAULT 0,
                     due_at INTEGER,
                     last_reviewed_at INTEGER,
                     review_count INTEGER NOT NULL DEFAULT 0
                 );
                 INSERT INTO vocabulary_review (vocabulary_id, review_count) VALUES (1, 3);
                 PRAGMA user_version = 4;",
            )
            .unwrap();
        initialize_schema(&mut connection).unwrap();
        assert_eq!(schema_version(&connection).unwrap(), 4);
        assert!(has_column(&connection, "vocabulary_review", "introduced_at").unwrap());
        let row: (i64, Option<i64>) = connection
            .query_row(
                "SELECT review_count, introduced_at FROM vocabulary_review WHERE vocabulary_id = 1",
                [],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .unwrap();
        assert_eq!(row, (3, None));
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
        assert_eq!(schema_version(&connection).unwrap(), SCHEMA_VERSION);
        assert_eq!(SCHEMA_VERSION, 4);
        assert!(connection.table_exists(None, "vocabulary_review").unwrap());
        assert!(connection.table_exists(None, "review_decks").unwrap());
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
    fn migrates_v3_library_relaxes_context_and_preserves_relations() {
        let directory = std::env::temp_dir().join(format!(
            "sori-db-migration-v3-test-{}-{}",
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
                     INSERT INTO documents VALUES (7, '문서', '내용');
                     CREATE TABLE videos (
                         id INTEGER PRIMARY KEY AUTOINCREMENT, path TEXT NOT NULL UNIQUE,
                         title TEXT NOT NULL, seconds REAL NOT NULL DEFAULT 0, duration REAL NOT NULL DEFAULT 0,
                         thumbnail TEXT, sidecar TEXT
                     );
                     INSERT INTO videos (id, path, title) VALUES (3, '/tmp/video.mkv', '영상');
                     CREATE TABLE vocabulary (
                         id INTEGER PRIMARY KEY,
                         word TEXT NOT NULL CHECK (length(trim(word)) > 0),
                         normalized_form TEXT CHECK (normalized_form IS NULL OR length(trim(normalized_form)) > 0),
                         document_id INTEGER REFERENCES documents(id) ON DELETE SET NULL,
                         source_title TEXT NOT NULL,
                         context TEXT NOT NULL CHECK (length(trim(context)) > 0),
                         created_at INTEGER NOT NULL DEFAULT (unixepoch()),
                         UNIQUE (document_id, word, context)
                     );
                     INSERT INTO vocabulary (id, word, document_id, source_title, context)
                     VALUES (11, '학교', 7, '문서', '학교에 갔어요.');
                     CREATE TABLE vocabulary_meanings (
                         vocabulary_id INTEGER PRIMARY KEY REFERENCES vocabulary(id) ON DELETE CASCADE,
                         definition_json TEXT NOT NULL
                     );
                     INSERT INTO vocabulary_meanings VALUES (11, '{\"term\":\"학교\",\"partOfSpeech\":\"noun\",\"text\":\"school\",\"sourceUrl\":\"\",\"custom\":true}');
                     CREATE TABLE vocabulary_tags (
                         vocabulary_id INTEGER NOT NULL REFERENCES vocabulary(id) ON DELETE CASCADE,
                         tag TEXT NOT NULL,
                         PRIMARY KEY (vocabulary_id, tag)
                     );
                     INSERT INTO vocabulary_tags VALUES (11, 'reading');
                     CREATE TABLE vocabulary_review (
                         vocabulary_id INTEGER PRIMARY KEY REFERENCES vocabulary(id) ON DELETE CASCADE,
                         ease REAL NOT NULL DEFAULT 2.5 CHECK (ease >= 1.3 AND ease <= 2.8),
                         interval_seconds INTEGER NOT NULL DEFAULT 0 CHECK (interval_seconds >= 0),
                         repetitions INTEGER NOT NULL DEFAULT 0 CHECK (repetitions >= 0),
                         lapses INTEGER NOT NULL DEFAULT 0 CHECK (lapses >= 0),
                         due_at INTEGER,
                         last_reviewed_at INTEGER,
                         review_count INTEGER NOT NULL DEFAULT 0 CHECK (review_count >= 0)
                     );
                     INSERT INTO vocabulary_review (vocabulary_id, ease, interval_seconds, repetitions, due_at, review_count)
                     VALUES (11, 2.5, 86400, 1, 100, 1);
                     CREATE TABLE video_vocabulary (
                         vocabulary_id INTEGER PRIMARY KEY REFERENCES vocabulary(id) ON DELETE CASCADE,
                         video_id INTEGER REFERENCES videos(id) ON DELETE CASCADE,
                         youtube_id TEXT,
                         CHECK ((video_id IS NULL) <> (youtube_id IS NULL))
                     );
                     INSERT INTO video_vocabulary VALUES (11, 3, NULL);
                     PRAGMA user_version = 3;",
                )
                .unwrap();
        }
        let database = Database::initialize(directory.clone()).unwrap();
        let connection = database.connect().unwrap();
        assert_eq!(schema_version(&connection).unwrap(), 4);
        assert!(connection.table_exists(None, "review_decks").unwrap());
        assert!(has_column(&connection, "vocabulary_review", "introduced_at").unwrap());
        for (table, expected) in [
            ("vocabulary_meanings", 1),
            ("vocabulary_tags", 1),
            ("vocabulary_review", 1),
            ("video_vocabulary", 1),
        ] {
            let count: i64 = connection
                .query_row(&format!("SELECT count(*) FROM {table}"), [], |row| {
                    row.get(0)
                })
                .unwrap();
            assert_eq!(count, expected, "{table} rows were lost");
        }
        connection
            .execute(
                "INSERT INTO vocabulary (word, source_title, context) VALUES ('소금', '', '')",
                [],
            )
            .unwrap();
        let saved: (i64, String, String) = connection
            .query_row(
                "SELECT id, word, context FROM vocabulary WHERE id = 11",
                [],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )
            .unwrap();
        assert_eq!(saved, (11, "학교".into(), "학교에 갔어요.".into()));
        let violations: i64 = connection
            .query_row("SELECT count(*) FROM pragma_foreign_key_check", [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(violations, 0);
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
