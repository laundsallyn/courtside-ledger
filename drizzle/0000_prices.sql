CREATE TABLE snapshots (
  day TEXT PRIMARY KEY NOT NULL,
  run_id TEXT NOT NULL UNIQUE,
  captured_at TEXT NOT NULL,
  card_count INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE cards (
  id TEXT PRIMARY KEY NOT NULL,
  product_id TEXT NOT NULL,
  product TEXT NOT NULL,
  release_date TEXT NOT NULL,
  team TEXT NOT NULL,
  team_name TEXT NOT NULL,
  player_id TEXT NOT NULL,
  player TEXT NOT NULL,
  player_zh TEXT NOT NULL,
  name TEXT NOT NULL,
  number TEXT NOT NULL,
  parallel TEXT NOT NULL,
  rookie INTEGER NOT NULL,
  image TEXT,
  source_url TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX cards_product ON cards(product_id, team, player_id);
--> statement-breakpoint
CREATE INDEX cards_team ON cards(team, player_id);
--> statement-breakpoint
CREATE INDEX cards_release ON cards(release_date);
--> statement-breakpoint
CREATE TABLE quotes (
  run_id TEXT NOT NULL,
  card_id TEXT NOT NULL,
  raw INTEGER,
  grade9 INTEGER,
  psa10 INTEGER,
  PRIMARY KEY (run_id, card_id)
);
--> statement-breakpoint
CREATE INDEX quotes_card ON quotes(card_id, run_id);
