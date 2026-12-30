import { DatabaseSync, backup } from "node:sqlite";
import { mkdirSync, existsSync, chmodSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const source = resolve(
  process.env.STUDIO_DATA_DIR || resolve(root, "data"),
  "studio.sqlite",
);
if (!existsSync(source))
  throw new Error("尚无数据库，请先启动系统并完成初始化。");
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const destination = resolve(
  process.argv[2] ||
    resolve(dirname(source), "backups", `studio-${stamp}.sqlite`),
);
if (destination === source || existsSync(destination))
  throw new Error("备份目标必须是新的文件，不能覆盖源数据库或已有备份。");
mkdirSync(dirname(destination), { recursive: true, mode: 0o700 });
const db = new DatabaseSync(source, { readOnly: true });
try {
  await backup(db, destination);
  chmodSync(destination, 0o600);
  const verified = new DatabaseSync(destination, { readOnly: true });
  try {
    const result = verified.prepare("PRAGMA integrity_check").get();
    if (result.integrity_check !== "ok")
      throw new Error("备份完整性检查失败。");
  } finally {
    verified.close();
  }
  console.log(`备份完成并通过 SQLite 完整性检查：${destination}`);
} finally {
  db.close();
}
