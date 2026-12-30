import { DatabaseSync, backup } from "node:sqlite";
import { mkdirSync, existsSync, chmodSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DEFAULT_CATALOG } from "../shared/catalog.mjs";

export function openStore(dataDir) {
  const file = resolve(dataDir, "studio.sqlite");
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  // Inspect a pre-existing file read-only before any schema or journal mutation.
  if (existsSync(file)) {
    const inspection = new DatabaseSync(file, { readOnly: true });
    try {
      const tables = inspection
        .prepare(
          "SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%'",
        )
        .all();
      if (tables.length) {
        if (!tables.some((table) => table.name === "metadata"))
          throw new Error(
            "数据文件不是可识别的设计台数据库，请勿覆盖现有数据。",
          );
        const version = inspection
          .prepare("SELECT value FROM metadata WHERE key='schema_version'")
          .get()?.value;
        if (version !== "1")
          throw new Error(
            `不支持数据库版本 ${version ?? "未知"}，请先使用对应版本恢复。`,
          );
      }
    } finally {
      inspection.close();
    }
  }
  const db = new DatabaseSync(file);
  chmodSync(file, 0o600);
  db.exec(`
    PRAGMA journal_mode=WAL;
    PRAGMA foreign_keys=ON;
    PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL COLLATE NOCASE UNIQUE,
      password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'admin', created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
      csrf TEXT NOT NULL, expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, customer TEXT NOT NULL,
      version INTEGER NOT NULL, updated_at TEXT NOT NULL, body TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS catalogs (
      version TEXT PRIMARY KEY, body TEXT NOT NULL, created_at TEXT NOT NULL, actor TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS quotes (
      id TEXT PRIMARY KEY, project_id TEXT NOT NULL, project_name TEXT NOT NULL,
      issued_at TEXT NOT NULL, catalog_version TEXT NOT NULL REFERENCES catalogs(version),
      body TEXT NOT NULL, project_body TEXT NOT NULL, actor TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS audit (
      id INTEGER PRIMARY KEY, at TEXT NOT NULL, actor TEXT NOT NULL,
      action TEXT NOT NULL, object_id TEXT NOT NULL, detail TEXT NOT NULL
    );
    INSERT OR IGNORE INTO metadata(key,value) VALUES ('schema_version','1');
  `);
  const version = db
    .prepare("SELECT value FROM metadata WHERE key='schema_version'")
    .get()?.value;
  if (version !== "1") {
    db.close();
    throw new Error(`不支持数据库版本 ${version}，请先使用对应版本恢复。`);
  }
  if (
    !db.prepare("SELECT value FROM metadata WHERE key='current_catalog'").get()
  ) {
    db.prepare("INSERT OR IGNORE INTO catalogs VALUES (?,?,?,?)").run(
      DEFAULT_CATALOG.version,
      JSON.stringify(DEFAULT_CATALOG),
      new Date().toISOString(),
      "system",
    );
    db.prepare("INSERT INTO metadata VALUES ('current_catalog',?)").run(
      DEFAULT_CATALOG.version,
    );
  }
  return {
    db,
    file,
    catalog() {
      return JSON.parse(
        db
          .prepare(
            "SELECT c.body FROM catalogs c JOIN metadata m ON c.version=m.value WHERE m.key='current_catalog'",
          )
          .get().body,
      );
    },
    audit(actor, action, objectId = "", detail = {}) {
      db.prepare(
        "INSERT INTO audit(at,actor,action,object_id,detail) VALUES (?,?,?,?,?)",
      ).run(
        new Date().toISOString(),
        actor,
        action,
        objectId,
        JSON.stringify(detail),
      );
    },
    transaction(fn) {
      db.exec("BEGIN IMMEDIATE");
      try {
        const value = fn();
        db.exec("COMMIT");
        return value;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
    async backup(destination) {
      mkdirSync(dirname(resolve(destination)), {
        recursive: true,
        mode: 0o700,
      });
      await backup(db, resolve(destination));
      chmodSync(resolve(destination), 0o600);
    },
    close() {
      db.close();
    },
  };
}
