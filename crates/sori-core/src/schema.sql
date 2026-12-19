-- Baseline library shape. Fresh databases are created from this file and
-- then migrated to SCHEMA_VERSION (see db.rs), which stamps user_version.
CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS documents (
    id INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    pdf_path TEXT,
    thumbnail TEXT
);

CREATE TABLE IF NOT EXISTS vocabulary (
    id INTEGER PRIMARY KEY,
    word TEXT NOT NULL CHECK (length(trim(word)) > 0),
    normalized_form TEXT CHECK (normalized_form IS NULL OR length(trim(normalized_form)) > 0),
    document_id INTEGER REFERENCES documents(id) ON DELETE SET NULL,
    source_title TEXT NOT NULL,
    context TEXT NOT NULL,
    created_at INTEGER NOT NULL DEFAULT (unixepoch()),
    UNIQUE (document_id, word, context)
);

-- Retain saved words and context when the source document is removed.
CREATE INDEX IF NOT EXISTS vocabulary_document_id ON vocabulary(document_id);

CREATE TABLE IF NOT EXISTS vocabulary_meanings (
    vocabulary_id INTEGER PRIMARY KEY REFERENCES vocabulary(id) ON DELETE CASCADE,
    definition_json TEXT NOT NULL
);

-- Spaced-repetition scheduling state per saved word. Absence of a row means
-- the word is new and has never been reviewed.
CREATE TABLE IF NOT EXISTS vocabulary_review (
    vocabulary_id INTEGER PRIMARY KEY REFERENCES vocabulary(id) ON DELETE CASCADE,
    ease REAL NOT NULL DEFAULT 2.5 CHECK (ease >= 1.3 AND ease <= 2.8),
    interval_seconds INTEGER NOT NULL DEFAULT 0 CHECK (interval_seconds >= 0),
    repetitions INTEGER NOT NULL DEFAULT 0 CHECK (repetitions >= 0),
    lapses INTEGER NOT NULL DEFAULT 0 CHECK (lapses >= 0),
    due_at INTEGER,
    last_reviewed_at INTEGER,
    review_count INTEGER NOT NULL DEFAULT 0 CHECK (review_count >= 0),
    introduced_at INTEGER
);

CREATE INDEX IF NOT EXISTS vocabulary_review_due_at ON vocabulary_review(due_at);

-- User-created review decks store a JSON filter tree evaluated against saved words.
CREATE TABLE IF NOT EXISTS review_decks (
    id INTEGER PRIMARY KEY,
    key TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    filter_json TEXT NOT NULL,
    created_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS vocabulary_tags (
    vocabulary_id INTEGER NOT NULL REFERENCES vocabulary(id) ON DELETE CASCADE,
    tag TEXT NOT NULL,
    PRIMARY KEY (vocabulary_id, tag)
);

CREATE TABLE IF NOT EXISTS reading_progress (
    document_id INTEGER PRIMARY KEY REFERENCES documents(id) ON DELETE CASCADE,
    position REAL NOT NULL CHECK (position >= 0 AND position <= 1),
    updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS videos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    path TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    seconds REAL NOT NULL DEFAULT 0,
    duration REAL NOT NULL DEFAULT 0,
    thumbnail TEXT,
    sidecar TEXT
);

CREATE TABLE IF NOT EXISTS video_transcripts (
    video_id INTEGER PRIMARY KEY REFERENCES videos(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    position REAL NOT NULL DEFAULT 0 CHECK (position >= 0 AND position <= 1)
);

CREATE TABLE IF NOT EXISTS local_watch_history (
    video_id INTEGER PRIMARY KEY REFERENCES videos(id) ON DELETE CASCADE,
    watched_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS youtube_transcripts (
    video_id TEXT PRIMARY KEY,
    timed_json TEXT,
    language TEXT,
    title TEXT,
    content TEXT,
    position REAL NOT NULL DEFAULT 0 CHECK (position >= 0 AND position <= 1)
);

CREATE TABLE IF NOT EXISTS youtube_watch_history (
    video_id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    channel TEXT NOT NULL,
    seconds REAL NOT NULL CHECK (seconds >= 0),
    duration REAL NOT NULL CHECK (duration >= 0),
    watched_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS youtube_subscriptions (
    channel_id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    uploads_playlist_id TEXT NOT NULL,
    added_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS video_vocabulary (
    vocabulary_id INTEGER PRIMARY KEY REFERENCES vocabulary(id) ON DELETE CASCADE,
    video_id INTEGER REFERENCES videos(id) ON DELETE CASCADE,
    youtube_id TEXT,
    CHECK ((video_id IS NULL) <> (youtube_id IS NULL))
);

CREATE INDEX IF NOT EXISTS video_vocabulary_video_id ON video_vocabulary(video_id);
CREATE INDEX IF NOT EXISTS video_vocabulary_youtube_id ON video_vocabulary(youtube_id);
