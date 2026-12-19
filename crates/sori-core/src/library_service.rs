use crate::{db::Database, documents, progress, video_library, vocabulary, youtube};
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DocumentView {
    pub content: String,
    pub pdf_path: Option<String>,
    pub position: f64,
}
#[derive(Serialize)]
pub struct ImportedVideo {
    pub id: i64,
}
#[derive(Serialize)]
pub struct SubtitleText {
    pub text: String,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct VocabularyDraft {
    word: String,
    normalized_form: Option<String>,
    context: String,
    definition: Option<crate::dictionary::Definition>,
    #[serde(default)]
    tags: Vec<String>,
}
impl VocabularyDraft {
    fn video(self, source: vocabulary::VideoSource) -> vocabulary::SaveVideoVocabulary {
        vocabulary::SaveVideoVocabulary {
            source,
            word: self.word,
            normalized_form: self.normalized_form,
            context: self.context,
            definition: self.definition,
            tags: self.tags,
        }
    }
    fn document(self, id: i64) -> vocabulary::SaveVocabulary {
        vocabulary::SaveVocabulary {
            document_id: id,
            word: self.word,
            normalized_form: self.normalized_form,
            context: self.context,
            definition: self.definition,
            tags: self.tags,
        }
    }
}

#[derive(Default)]
pub struct LibraryService {
    initialized: bool,
    pub database: Option<Database>,
    pub documents: Vec<Value>,
    pub videos: Vec<Value>,
    pub vocabulary: Vec<Value>,
    pub youtube_history: Vec<Value>,
    pub error: String,
}

impl LibraryService {
    pub fn initialize(&mut self, directory: String) -> Result<(), String> {
        if self.initialized {
            return Ok(());
        }
        match Database::initialize(PathBuf::from(directory)) {
            Ok(database) => {
                self.database = Some(database);
                self.refresh()?;
                self.refresh_videos()?;
                self.refresh_youtube_history()?;
                self.refresh_vocabulary()?;
                self.initialized = true;
                Ok(())
            }
            Err(error) => {
                self.error = error.clone();
                Err(error)
            }
        }
    }

    pub fn import_document(&mut self, path: String) -> Result<(), String> {
        let result = self
            .database
            .as_ref()
            .ok_or_else(|| "Could not open the library database.".to_string())
            .and_then(|database| crate::document_import::import_file(database, Path::new(&path)));
        match result {
            Ok(()) => {
                self.refresh()?;
                Ok(())
            }
            Err(error) => Err(error),
        }
    }

    pub fn add_document(&mut self, title: String, content: String) -> Result<(), String> {
        let title = title.trim();
        let title = if title.is_empty() {
            "Pasted text"
        } else {
            title
        };
        self.change(|connection| {
            documents::import(connection, &format!("{title}.txt"), content.as_bytes())
        })
    }

    pub fn update_document(
        &mut self,
        id: i64,
        title: String,
        content: String,
    ) -> Result<(), String> {
        self.change(|connection| documents::update(connection, id, &title, &content))
    }

    pub fn rename_document(&mut self, id: i64, title: String) -> Result<(), String> {
        self.change(|connection| documents::rename(connection, id, &title))
    }

    pub fn set_document_thumbnail(&mut self, id: i64, source: String) -> Result<(), String> {
        let database = self
            .database
            .clone()
            .ok_or_else(|| "Could not open the library database.".to_string())?;
        let directory = database.thumbnail_directory();
        let destination =
            custom_thumbnail_destination(&directory, "document", id, Path::new(&source))?;
        copy_custom_thumbnail(Path::new(&source), &destination)?;
        remove_stale_thumbnails(&directory, &format!("custom-document-{id}"), &destination);
        let result =
            self.change(|connection| documents::set_thumbnail(connection, id, Some(&destination)));
        if result.is_err() {
            let _ = std::fs::remove_file(&destination);
        }
        result
    }

    pub fn remove_document_thumbnail(&mut self, id: i64) -> Result<(), String> {
        let current = documents::read_thumbnail_path(&self.connection()?, id)?;
        let result = self.change(|connection| documents::set_thumbnail(connection, id, None));
        if result.is_ok() {
            if let (Some(database), Some(path)) = (&self.database, current) {
                remove_managed_thumbnail(&database.thumbnail_directory(), Path::new(&path));
            }
        }
        result
    }

    pub fn remove_document(&mut self, id: i64) -> Result<(), String> {
        let pdf_path = documents::read_pdf_path(&self.connection()?, id)?;
        let thumbnail = documents::read_thumbnail_path(&self.connection()?, id)
            .ok()
            .flatten();
        let result = self.change(|connection| documents::remove(connection, id));
        if result.is_ok() {
            if let Some(database) = &self.database {
                if let Some(path) = &pdf_path {
                    let path = Path::new(path);
                    if path.starts_with(database.pdf_directory()) {
                        let _ = std::fs::remove_file(path);
                    }
                }
                if let Some(path) = &thumbnail {
                    remove_managed_thumbnail(&database.thumbnail_directory(), Path::new(path));
                }
            }
            self.refresh_vocabulary()?;
        }
        result
    }

    pub fn read_document(&self, id: i64) -> Result<DocumentView, String> {
        let connection = self.connection()?;
        Ok(DocumentView {
            content: documents::read(&connection, id)?,
            pdf_path: documents::read_pdf_path(&connection, id)?,
            position: progress::read(&connection, id)?,
        })
    }

    pub fn save_reading_progress(&self, id: i64, position: f64) -> Result<(), String> {
        self.connection()
            .and_then(|connection| progress::save(&connection, id, position))
    }

    pub fn import_video(&mut self, path: String) -> Result<ImportedVideo, String> {
        match self
            .connection()
            .and_then(|connection| video_library::import(&connection, Path::new(&path)))
        {
            Ok(id) => {
                self.refresh_videos()?;
                Ok(ImportedVideo { id })
            }
            Err(error) => Err(error),
        }
    }

    pub fn refresh_video_metadata(
        &mut self,
        id: i64,
    ) -> Result<video_library::VideoSummary, String> {
        self.refresh_videos()?;
        video_library::summary(&self.connection()?, id)
    }

    pub fn read_video(&self, id: i64) -> Result<video_library::SavedVideo, String> {
        self.connection()
            .and_then(|connection| video_library::read(&connection, id))
    }

    pub fn rename_video(&mut self, id: i64, title: String) -> Result<(), String> {
        self.change_videos(|connection| video_library::rename(connection, id, &title))
    }

    pub fn set_video_thumbnail(&mut self, id: i64, source: String) -> Result<(), String> {
        let database = self
            .database
            .clone()
            .ok_or_else(|| "Could not open the library database.".to_string())?;
        let directory = database.thumbnail_directory();
        let destination =
            custom_thumbnail_destination(&directory, "video", id, Path::new(&source))?;
        copy_custom_thumbnail(Path::new(&source), &destination)?;
        remove_stale_thumbnails(&directory, &format!("custom-video-{id}"), &destination);
        let result = self.change_videos(|connection| {
            video_library::set_thumbnail(connection, id, Some(&destination))
        });
        if result.is_err() {
            let _ = std::fs::remove_file(&destination);
        }
        result
    }

    pub fn remove_video_thumbnail(&mut self, id: i64) -> Result<(), String> {
        let database = self
            .database
            .clone()
            .ok_or_else(|| "Could not open the library database.".to_string())?;
        let directory = database.thumbnail_directory();
        let current = video_library::metadata(&self.connection()?, id)?.thumbnail;
        let generated = video_library::thumbnail_path(&directory, id);
        let fallback = video_library::has_thumbnail(&generated).then_some(generated.as_path());
        let result =
            self.change_videos(|connection| video_library::set_thumbnail(connection, id, fallback));
        if result.is_ok() {
            if let Some(path) = current
                .as_deref()
                .map(Path::new)
                .filter(|path| is_custom_thumbnail(path, "video"))
            {
                remove_managed_thumbnail(&directory, path);
            }
        }
        result
    }

    pub fn remove_video(&mut self, id: i64) -> Result<(), String> {
        let current = self
            .connection()
            .and_then(|connection| {
                video_library::metadata(&connection, id).map(|meta| meta.thumbnail)
            })
            .ok()
            .flatten();
        let result = self.change_videos(|connection| video_library::remove(connection, id));
        if result.is_ok() {
            if let Some(database) = &self.database {
                let directory = database.thumbnail_directory();
                let _ = std::fs::remove_file(video_library::thumbnail_path(&directory, id));
                if let Some(path) = current
                    .as_deref()
                    .map(Path::new)
                    .filter(|path| is_custom_thumbnail(path, "video"))
                {
                    remove_managed_thumbnail(&directory, path);
                }
            }
        }
        result
    }

    pub fn save_video_progress(
        &mut self,
        id: i64,
        seconds: f64,
        duration: f64,
    ) -> Result<(), String> {
        match self.connection().and_then(|connection| {
            video_library::save_progress(&connection, id, seconds, duration)?;
            video_library::summary(&connection, id)
        }) {
            Ok(summary) => {
                update_cached_entry(&mut self.videos, "id", json!(summary));
                Ok(())
            }
            Err(error) => Err(error),
        }
    }

    pub fn save_youtube_progress(
        &mut self,
        id: String,
        title: String,
        channel: String,
        seconds: f64,
        duration: f64,
    ) -> Result<(), String> {
        match self.connection().and_then(|connection| {
            youtube::save_watch_progress(&connection, &id, &title, &channel, seconds, duration)?;
            youtube::watch_entry(&connection, &id)
        }) {
            Ok(entry) => {
                update_cached_entry(&mut self.youtube_history, "youtubeId", entry);
                Ok(())
            }
            Err(error) => Err(error),
        }
    }

    pub fn read_youtube_transcript(&self, id: String) -> Result<Value, String> {
        self.connection()
            .and_then(|db| crate::youtube_transcript::read(&db, &id))
    }

    pub fn attach_youtube_transcript(&self, id: String, path: String) -> Result<Value, String> {
        self.connection()
            .and_then(|db| crate::youtube_transcript::attach(&db, &id, Path::new(&path)))
    }

    pub fn save_youtube_transcript_position(
        &self,
        id: String,
        position: f64,
    ) -> Result<(), String> {
        self.connection()
            .and_then(|db| crate::youtube_transcript::save_position(&db, &id, position))
    }

    pub fn remove_youtube_text_transcript(&self, id: String) -> Result<(), String> {
        self.connection()
            .and_then(|db| crate::youtube_transcript::remove_text(&db, &id))
    }

    pub fn find_youtube_word(
        &self,
        id: String,
        word: String,
        context: String,
    ) -> Result<Option<vocabulary::VocabularyEntry>, String> {
        vocabulary::find_video_entry(
            &self.connection()?,
            vocabulary::VideoSource::Youtube {
                id,
                title: String::new(),
            },
            &word,
            &context,
        )
    }

    pub fn save_youtube_word(
        &mut self,
        id: String,
        title: String,
        input: Value,
    ) -> Result<vocabulary::VocabularyEntry, String> {
        let draft: VocabularyDraft =
            serde_json::from_value(input).map_err(|error| error.to_string())?;
        let entry = vocabulary::save_video(
            &self.connection()?,
            draft.video(vocabulary::VideoSource::Youtube { id, title }),
        )?;
        self.refresh_vocabulary()?;
        Ok(entry)
    }

    pub fn read_video_transcript(&self, id: i64) -> Result<Value, String> {
        self.connection()
            .and_then(|connection| crate::video_transcript::read(&connection, id))
    }

    pub fn save_video_transcript(&self, id: i64, path: String) -> Result<Value, String> {
        self.connection().and_then(|connection| {
            crate::video_transcript::attach(&connection, id, Path::new(&path))
        })
    }

    pub fn save_transcript_position(&self, id: i64, position: f64) -> Result<(), String> {
        self.connection().and_then(|connection| {
            crate::video_transcript::save_position(&connection, id, position)
        })
    }

    pub fn remove_video_transcript(&self, id: i64) -> Result<(), String> {
        self.connection()
            .and_then(|connection| crate::video_transcript::remove(&connection, id))
    }

    pub fn save_video_subtitles(&self, id: i64, path: String) -> Result<SubtitleText, String> {
        self.connection()
            .and_then(|connection| video_library::save_sidecar(&connection, id, Path::new(&path)))
            .map(|text| SubtitleText { text })
    }

    pub fn save_word(
        &mut self,
        kind: String,
        id: i64,
        input: Value,
    ) -> Result<vocabulary::VocabularyEntry, String> {
        let draft: VocabularyDraft =
            serde_json::from_value(input).map_err(|error| error.to_string())?;
        let connection = self.connection()?;
        let entry = match kind.as_str() {
            "local" => vocabulary::save_video(
                &connection,
                draft.video(vocabulary::VideoSource::Local { id }),
            ),
            "document" => vocabulary::save(&connection, draft.document(id)),
            _ => Err("Unknown vocabulary source.".into()),
        }?;
        self.refresh_vocabulary()?;
        Ok(entry)
    }

    pub fn find_word(
        &self,
        kind: String,
        id: i64,
        word: String,
        context: String,
    ) -> Result<Option<vocabulary::VocabularyEntry>, String> {
        let connection = self.connection()?;
        match kind.as_str() {
            "local" => vocabulary::find_video_entry(
                &connection,
                vocabulary::VideoSource::Local { id },
                &word,
                &context,
            ),
            "document" => vocabulary::find_document_entry(&connection, id, &word, &context),
            _ => Err("Unknown vocabulary source.".into()),
        }
    }

    pub fn edit_word(&mut self, id: i64, input: Value) -> Result<(), String> {
        self.change_vocabulary(|connection| {
            let input = serde_json::from_value(input).map_err(|error| error.to_string())?;
            vocabulary::edit(connection, id, input).map(|_| ())
        })
    }

    pub fn create_card(&mut self, input: Value) -> Result<vocabulary::VocabularyEntry, String> {
        let input: vocabulary::CreateCard =
            serde_json::from_value(input).map_err(|_| "Provide valid card fields.".to_string())?;
        let connection = self.connection()?;
        let saved = vocabulary::create_card(&connection, input, vocabulary::now_unix())?;
        self.refresh_vocabulary()?;
        Ok(saved)
    }

    pub fn remove_word(&mut self, id: i64) -> Result<(), String> {
        self.change_vocabulary(|connection| vocabulary::remove(connection, id))
    }

    pub fn import_vocabulary(&mut self, path: String) -> Result<vocabulary::ImportSummary, String> {
        let connection = self.connection()?;
        let summary =
            vocabulary::import_backup_file(&connection, Path::new(&path), vocabulary::now_unix())?;
        self.refresh_vocabulary()?;
        Ok(summary)
    }

    pub fn connection(&self) -> Result<Connection, String> {
        self.database
            .as_ref()
            .ok_or_else(|| "Could not open the library database.".to_string())?
            .connect()
    }

    fn mutate(
        &mut self,
        operation: impl FnOnce(&Connection) -> Result<(), String>,
        refresh: fn(&mut Self) -> Result<(), String>,
    ) -> Result<(), String> {
        self.connection()
            .and_then(|connection| operation(&connection))?;
        refresh(self)
    }

    pub fn change(
        &mut self,
        operation: impl FnOnce(&Connection) -> Result<(), String>,
    ) -> Result<(), String> {
        self.mutate(operation, Self::refresh)
    }

    pub fn refresh(&mut self) -> Result<(), String> {
        self.error.clear();
        let items = self
            .connection()
            .and_then(|connection| documents::list(&connection))
            .inspect_err(|error| {
                self.error = error.clone();
            })?;
        self.documents = items.into_iter().map(|item| json!(item)).collect();
        Ok(())
    }

    pub fn change_videos(
        &mut self,
        operation: impl FnOnce(&Connection) -> Result<(), String>,
    ) -> Result<(), String> {
        self.mutate(operation, Self::refresh_videos)
    }

    pub fn refresh_youtube_history(&mut self) -> Result<(), String> {
        self.error.clear();
        let items = self
            .connection()
            .and_then(|connection| youtube::watch_history(&connection))
            .inspect_err(|error| {
                self.error = error.clone();
            })?;
        self.youtube_history = items;
        Ok(())
    }

    pub fn refresh_videos(&mut self) -> Result<(), String> {
        self.error.clear();
        let items = self
            .connection()
            .and_then(|connection| video_library::list(&connection))
            .inspect_err(|error| {
                self.error = error.clone();
            })?;
        self.videos = items.into_iter().map(|item| json!(item)).collect();
        Ok(())
    }

    pub fn change_vocabulary(
        &mut self,
        operation: impl FnOnce(&Connection) -> Result<(), String>,
    ) -> Result<(), String> {
        self.mutate(operation, Self::refresh_vocabulary)
    }

    pub fn refresh_vocabulary(&mut self) -> Result<(), String> {
        self.error.clear();
        let items = self
            .connection()
            .and_then(|connection| vocabulary::list(&connection))
            .inspect_err(|error| {
                self.error = error.clone();
            })?;
        self.vocabulary = items.into_iter().map(|item| json!(item)).collect();
        Ok(())
    }
}

/// Largest custom cover copied into the library. Matches the limit enforced
/// by the sori-thumbnail protocol handler in Electron main.
const MAX_CUSTOM_THUMBNAIL_BYTES: u64 = 8 * 1024 * 1024;

/// Destination for a user-chosen cover, validated by extension and size. The
/// `custom-` prefix keeps covers distinct from auto-generated video frames at
/// `{id}.jpg`, so clearing one can restore the generated thumbnail.
fn custom_thumbnail_destination(
    directory: &Path,
    kind: &str,
    id: i64,
    source: &Path,
) -> Result<PathBuf, String> {
    if !source.is_file() {
        return Err("Choose a readable image file.".into());
    }
    let extension = source
        .extension()
        .and_then(|extension| extension.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    let extension = match extension.as_str() {
        "jpg" | "jpeg" => "jpg",
        "png" => "png",
        "webp" => "webp",
        _ => return Err("Choose a JPG, PNG or WebP image.".into()),
    };
    let size = std::fs::metadata(source)
        .map_err(|error| error.to_string())?
        .len();
    if size == 0 || size > MAX_CUSTOM_THUMBNAIL_BYTES {
        return Err("Choose an image no larger than 8 MiB.".into());
    }
    Ok(directory.join(format!("custom-{kind}-{id}.{extension}")))
}

fn copy_custom_thumbnail(source: &Path, destination: &Path) -> Result<(), String> {
    if let Some(directory) = destination.parent() {
        std::fs::create_dir_all(directory).map_err(|error| error.to_string())?;
    }
    std::fs::copy(source, destination).map_err(|error| error.to_string())?;
    Ok(())
}

/// Delete earlier covers for the same item stored under another extension.
fn remove_stale_thumbnails(directory: &Path, stem: &str, keep: &Path) {
    let Ok(entries) = std::fs::read_dir(directory) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let name = entry.file_name();
        if path != keep && name.to_string_lossy().starts_with(&format!("{stem}.")) {
            let _ = std::fs::remove_file(path);
        }
    }
}

fn remove_managed_thumbnail(directory: &Path, path: &Path) {
    if path.starts_with(directory) {
        let _ = std::fs::remove_file(path);
    }
}

fn is_custom_thumbnail(path: &Path, kind: &str) -> bool {
    path.file_name().is_some_and(|name| {
        name.to_string_lossy()
            .starts_with(&format!("custom-{kind}-"))
    })
}

fn update_cached_entry(entries: &mut Vec<Value>, key: &str, entry: Value) {
    if let Some(index) = entries.iter().position(|cached| cached[key] == entry[key]) {
        entries[index] = entry;
    } else {
        entries.insert(0, entry);
    }
    // Stable sorting preserves existing order for timestamps in the same second.
    entries.sort_by(|left, right| right["watchedAt"].as_i64().cmp(&left["watchedAt"].as_i64()));
}

#[cfg(test)]
mod tests {
    use super::*;
    struct Fixture {
        directory: PathBuf,
        service: LibraryService,
    }
    impl Fixture {
        fn new() -> Self {
            let directory = std::env::temp_dir().join(format!(
                "sori-service-{}-{}",
                std::process::id(),
                std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .unwrap()
                    .as_nanos()
            ));
            let mut service = LibraryService::default();
            service
                .initialize(directory.to_string_lossy().into())
                .unwrap();
            Self { directory, service }
        }
    }
    impl Drop for Fixture {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.directory);
        }
    }

    #[test]
    fn local_workflow_and_errors_preserve_state() {
        let mut fixture = Fixture::new();
        let service = &mut fixture.service;
        service
            .add_document("Book".into(), "학교에 가요.".into())
            .unwrap();
        let id = service.documents[0]["id"].as_i64().unwrap();
        service.save_reading_progress(id, 0.5).unwrap();
        assert_eq!(service.read_document(id).unwrap().position, 0.5);
        let draft =
            json!({"word":"학교", "context":"학교에 가요.", "normalizedForm":null, "tags":[]});
        assert!(service
            .find_word("document".into(), id, "학교".into(), "학교에 가요.".into())
            .unwrap()
            .is_none());
        assert!(service.save_word("typo".into(), id, draft.clone()).is_err());
        assert!(service.vocabulary.is_empty());
        let entry = service.save_word("document".into(), id, draft).unwrap();
        assert_eq!(
            service
                .find_word("document".into(), id, "학교".into(), "학교에 가요.".into())
                .unwrap()
                .unwrap()
                .id,
            entry.id
        );
        service.remove_document(id).unwrap();
        assert!(service.read_document(id).is_err());
        assert_eq!(service.vocabulary[0]["word"], "학교");
        assert!(service.documents.is_empty());
    }

    #[test]
    fn custom_covers_copy_validate_and_remove() {
        let mut fixture = Fixture::new();
        let service = &mut fixture.service;
        service
            .add_document("Book".into(), "학교에 가요.".into())
            .unwrap();
        let document_id = service.documents[0]["id"].as_i64().unwrap();

        let source = fixture.directory.join("cover.png");
        std::fs::write(&source, [0x89, b'P', b'N', b'G']).unwrap();
        service
            .set_document_thumbnail(document_id, source.to_string_lossy().into())
            .unwrap();
        let copied = fixture
            .directory
            .join(format!("thumbnails/custom-document-{document_id}.png"));
        assert!(copied.is_file());
        assert!(service.documents[0]["thumbnailUrl"]
            .as_str()
            .unwrap()
            .ends_with(&format!("custom-document-{document_id}.png")));

        let animated = fixture.directory.join("cover.gif");
        std::fs::write(&animated, b"GIF89a").unwrap();
        assert!(service
            .set_document_thumbnail(document_id, animated.to_string_lossy().into())
            .is_err());
        assert!(service
            .set_document_thumbnail(document_id + 1, source.to_string_lossy().into())
            .is_err());

        service.remove_document_thumbnail(document_id).unwrap();
        assert!(service.documents[0]["thumbnailUrl"].is_null());
        assert!(!copied.exists());

        let video_source = fixture.directory.join("clip.mkv");
        std::fs::write(&video_source, b"video").unwrap();
        let video_id = service
            .import_video(video_source.to_string_lossy().into())
            .unwrap()
            .id;
        service
            .set_video_thumbnail(video_id, source.to_string_lossy().into())
            .unwrap();
        let video_cover = fixture
            .directory
            .join(format!("thumbnails/custom-video-{video_id}.png"));
        assert!(video_cover.is_file());
        assert_eq!(service.videos.len(), 1);
        assert!(service.videos[0]["thumbnailUrl"]
            .as_str()
            .unwrap()
            .ends_with(&format!("custom-video-{video_id}.png")));

        service.remove_video_thumbnail(video_id).unwrap();
        assert!(service.videos[0]["thumbnailUrl"].is_null());
        assert!(!video_cover.exists());
    }

    #[test]
    fn refresh_failure_is_returned_and_keeps_previous_cache() {
        let mut fixture = Fixture::new();
        let service = &mut fixture.service;
        service.add_document("Book".into(), "학교".into()).unwrap();
        let expected = service.documents.clone();
        service
            .connection()
            .unwrap()
            .execute("ALTER TABLE documents RENAME COLUMN title TO old_title", [])
            .unwrap();
        assert!(service.refresh().is_err());
        assert!(!service.error.is_empty());
        assert_eq!(service.documents, expected);
        let directory = fixture.directory.clone();
        let mut reopened = LibraryService::default();
        assert!(reopened
            .initialize(directory.to_string_lossy().into())
            .is_err());
        assert!(reopened
            .initialize(directory.to_string_lossy().into())
            .is_err());
    }

    #[test]
    fn successful_refresh_clears_a_previous_error() {
        let mut fixture = Fixture::new();
        let service = &mut fixture.service;
        service.add_document("Book".into(), "학교".into()).unwrap();
        let connection = service.connection().unwrap();
        connection
            .execute("ALTER TABLE documents RENAME COLUMN title TO old_title", [])
            .unwrap();
        assert!(service.refresh().is_err());
        assert!(!service.error.is_empty());
        connection
            .execute("ALTER TABLE documents RENAME COLUMN old_title TO title", [])
            .unwrap();
        service.refresh().unwrap();
        assert!(service.error.is_empty());
    }

    #[test]
    fn checkpoints_replace_only_the_changed_cached_entry() {
        let mut entries = vec![
            json!({"id": 1, "watchedAt": 5, "title": "First"}),
            json!({"id": 2, "watchedAt": 4, "title": "Second"}),
        ];
        update_cached_entry(
            &mut entries,
            "id",
            json!({"id": 2, "watchedAt": 6, "seconds": 10}),
        );
        assert_eq!(entries.len(), 2);
        assert_eq!(entries[0]["id"], 2);
        assert_eq!(entries[1]["title"], "First");
        update_cached_entry(
            &mut entries,
            "id",
            json!({"id": 2, "watchedAt": 6, "seconds": 11}),
        );
        assert_eq!(entries.len(), 2);
        assert_eq!(entries[0]["seconds"], 11);
    }
}
