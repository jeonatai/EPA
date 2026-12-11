CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE, password TEXT NOT NULL, is_admin INTEGER NOT NULL DEFAULT 0);
--> statement-breakpoint
CREATE TABLE sessions (token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX sessions_expiry ON sessions(expires);
--> statement-breakpoint
CREATE TABLE editions (year INTEGER PRIMARY KEY, revision INTEGER NOT NULL, document TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE votes (user_id TEXT NOT NULL REFERENCES users(id), year INTEGER NOT NULL, category TEXT NOT NULL, game TEXT NOT NULL, PRIMARY KEY(user_id, year, category));
--> statement-breakpoint
CREATE INDEX votes_tally ON votes(year, category, game);
--> statement-breakpoint
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
