import { DatabaseSync, backup } from "node:sqlite";
import { mkdirSync, openSync, closeSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";

// Reserve the destination exclusively, including when two processes race.
export async function backupStudio(db, destination) {
  const file = resolve(destination);
  mkdirSync(dirname(file), {recursive:true, mode:0o700});
  if (["-wal","-shm","-journal"].some((suffix) => existsSync(file + suffix)))
    throw new Error("备份目标存在数据库日志，请改用空目录。");
  closeSync(openSync(file, "wx", 0o600));
  await backup(db, file);
  const copy = new DatabaseSync(file);
  try {
    if (copy.prepare("PRAGMA integrity_check").get().integrity_check !== "ok" ||
        copy.prepare("PRAGMA foreign_key_check").get() ||
        copy.prepare("SELECT value FROM metadata WHERE key='schema_version'").get()?.value !== "1")
      throw new Error("备份未通过完整性、引用或版本校验，请勿恢复。");
    // Restoring a backup must never re-enable sessions from before logout.
    copy.exec("DELETE FROM sessions");
    copy.exec("PRAGMA wal_checkpoint(TRUNCATE)");
    if (copy.prepare("SELECT count(*) AS count FROM sessions").get().count !== 0)
      throw new Error("备份会话清理失败，请勿恢复。");
  } finally {
    copy.close();
  }
}
