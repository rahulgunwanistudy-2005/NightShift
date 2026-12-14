CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY, created_at DOUBLE PRECISION NOT NULL,
    mode TEXT NOT NULL, label TEXT NOT NULL, emergency TEXT NOT NULL,
    monitor_token TEXT NOT NULL UNIQUE, watch_token TEXT NOT NULL UNIQUE,
    contact_token TEXT NOT NULL UNIQUE, lat DOUBLE PRECISION, lon DOUBLE PRECISION,
    ended_at DOUBLE PRECISION, started_at DOUBLE PRECISION, last_seen DOUBLE PRECISION,
    state TEXT NOT NULL DEFAULT 'warming', rate DOUBLE PRECISION, quality DOUBLE PRECISION,
    gap_s DOUBLE PRECISION, reason TEXT, sequence BIGINT NOT NULL DEFAULT -1,
    downsampled_at DOUBLE PRECISION, red_since DOUBLE PRECISION, incident TEXT,
    alarm_level INTEGER NOT NULL DEFAULT 0, acknowledged INTEGER NOT NULL DEFAULT 0,
    snooze_until DOUBLE PRECISION NOT NULL DEFAULT 0, offline INTEGER NOT NULL DEFAULT 0,
    amber_since DOUBLE PRECISION, amber_sent INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS sessions_monitor ON sessions(monitor_token);
CREATE UNIQUE INDEX IF NOT EXISTS sessions_watch ON sessions(watch_token);
CREATE INDEX IF NOT EXISTS sessions_active ON sessions(ended_at, started_at);
CREATE TABLE IF NOT EXISTS contacts (
    id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('caretaker','contact')),
    endpoint TEXT NOT NULL, subscription TEXT NOT NULL, UNIQUE(session_id, endpoint)
);
CREATE TABLE IF NOT EXISTS heartbeats (
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    ts DOUBLE PRECISION NOT NULL, state TEXT NOT NULL,
    rate DOUBLE PRECISION, quality DOUBLE PRECISION, gap_s DOUBLE PRECISION,
    PRIMARY KEY (session_id, ts)
);
CREATE TABLE IF NOT EXISTS events (
    id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    ts DOUBLE PRECISION NOT NULL, kind TEXT NOT NULL, payload TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS events_session_time ON events(session_id, ts);
CREATE TABLE IF NOT EXISTS outbox (
    id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    kind TEXT NOT NULL, incident TEXT, subscription TEXT NOT NULL, endpoint TEXT NOT NULL,
    payload TEXT NOT NULL, due_at DOUBLE PRECISION NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0, done_at DOUBLE PRECISION
);
CREATE INDEX IF NOT EXISTS outbox_pending ON outbox(done_at, due_at);
