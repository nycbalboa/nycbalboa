-- Each person's BPM page settings (/bpm), keyed by their Google email.
-- data is the JSON described in src/lib/bpm/merge.js.
CREATE TABLE IF NOT EXISTS bpm_settings (
  email TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
