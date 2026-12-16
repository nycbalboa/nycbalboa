-- The published BPM song list (/bpm): one row (id 'main') that everyone's page
-- loads, so nobody else needs to read the BPM playlists from Spotify.
-- data is the JSON described in src/lib/bpm/library.js.
CREATE TABLE IF NOT EXISTS bpm_library (
  id TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  updated_by TEXT NOT NULL
);

-- Google emails allowed to publish the song list. Added by hand (not in the repo):
--   npx wrangler d1 execute nycbalboa --remote --command "INSERT INTO bpm_publishers (email) VALUES ('someone@example.com')"
CREATE TABLE IF NOT EXISTS bpm_publishers (
  email TEXT PRIMARY KEY
);
