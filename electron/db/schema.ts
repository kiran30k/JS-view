export const SCHEMA_SQL = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS songbooks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  language TEXT NOT NULL,
  expected_count INTEGER,
  imported_count INTEGER DEFAULT 0,
  authorization_status TEXT DEFAULT 'Awaiting Authorization',
  source_notes TEXT DEFAULT '',
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS song_sources (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  songbook_id INTEGER REFERENCES songbooks(id) ON DELETE CASCADE,
  source_name TEXT NOT NULL,
  source_type TEXT NOT NULL,
  file_path TEXT,
  contact_info TEXT,
  authorization_status TEXT DEFAULT 'Awaiting Authorization',
  imported_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS songs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  songbook_id INTEGER NOT NULL REFERENCES songbooks(id) ON DELETE CASCADE,
  song_number TEXT NOT NULL,
  title TEXT NOT NULL,
  language TEXT NOT NULL,
  full_lyrics TEXT NOT NULL,
  source_info TEXT DEFAULT '',
  page_reference TEXT DEFAULT '',
  verification_status TEXT DEFAULT 'Awaiting Verification',
  needs_ocr_review INTEGER DEFAULT 0,
  is_favourite INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_songs_songbook ON songs(songbook_id);
CREATE INDEX IF NOT EXISTS idx_songs_number ON songs(song_number);
CREATE INDEX IF NOT EXISTS idx_songs_title ON songs(title);

CREATE TABLE IF NOT EXISTS song_stanzas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  song_id INTEGER NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
  stanza_type TEXT NOT NULL DEFAULT 'stanza',
  stanza_number INTEGER NOT NULL DEFAULT 1,
  label TEXT NOT NULL,
  lyrics TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  needs_ocr_review INTEGER DEFAULT 0,
  ocr_notes TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS bible_books (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  translation TEXT NOT NULL,
  book_number INTEGER NOT NULL,
  name TEXT NOT NULL,
  testament TEXT NOT NULL,
  chapters_count INTEGER NOT NULL DEFAULT 1,
  UNIQUE(translation, book_number)
);

CREATE TABLE IF NOT EXISTS bible_verses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  translation TEXT NOT NULL,
  book_number INTEGER NOT NULL,
  chapter INTEGER NOT NULL,
  verse INTEGER NOT NULL,
  text TEXT NOT NULL,
  is_favourite INTEGER DEFAULT 0,
  UNIQUE(translation, book_number, chapter, verse)
);

CREATE INDEX IF NOT EXISTS idx_bible_lookup ON bible_verses(translation, book_number, chapter, verse);

CREATE TABLE IF NOT EXISTS presentations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS presentation_slides (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  presentation_id INTEGER NOT NULL REFERENCES presentations(id) ON DELETE CASCADE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  title TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  slide_type TEXT NOT NULL DEFAULT 'text',
  media_path TEXT DEFAULT '',
  background_value TEXT DEFAULT '',
  notes TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS media_files (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  file_path TEXT UNIQUE NOT NULL,
  media_type TEXT NOT NULL,
  extension TEXT NOT NULL,
  folder TEXT NOT NULL DEFAULT 'General',
  size_bytes INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS announcements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  event_date TEXT DEFAULT '',
  event_time TEXT DEFAULT '',
  event_location TEXT DEFAULT '',
  image_path TEXT DEFAULT '',
  template TEXT NOT NULL DEFAULT 'modern',
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS backgrounds (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  value TEXT NOT NULL,
  is_builtin INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS output_settings (
  output_id TEXT PRIMARY KEY,
  style_json TEXT NOT NULL,
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS monitor_assignments (
  output_id TEXT PRIMARY KEY,
  monitor_id TEXT,
  monitor_label TEXT,
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS obs_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  host TEXT NOT NULL DEFAULT '127.0.0.1',
  port INTEGER NOT NULL DEFAULT 4455,
  password TEXT NOT NULL DEFAULT '',
  overlay_port INTEGER NOT NULL DEFAULT 3948,
  auto_connect INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS service_plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  service_date TEXT NOT NULL,
  items_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS favourites (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_type TEXT NOT NULL,
  item_id TEXT NOT NULL,
  title TEXT NOT NULL,
  subtitle TEXT DEFAULT '',
  created_at TEXT DEFAULT (datetime('now')),
  UNIQUE(item_type, item_id)
);

CREATE TABLE IF NOT EXISTS recent_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_type TEXT NOT NULL,
  item_id TEXT NOT NULL,
  title TEXT NOT NULL,
  subtitle TEXT DEFAULT '',
  used_at TEXT DEFAULT (datetime('now'))
);
`;
