CREATE TABLE IF NOT EXISTS result_shares (
  id TEXT PRIMARY KEY NOT NULL,
  run_id TEXT NOT NULL UNIQUE REFERENCES entries(run_id),
  image BLOB NOT NULL CHECK(length(image) <= 524288),
  created INTEGER NOT NULL
);
