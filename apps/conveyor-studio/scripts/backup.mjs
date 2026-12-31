import { DatabaseSync } from "node:sqlite";
import { backupStudio } from "../server/backup.mjs";
import { existsSync } from "node:fs";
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
const db = new DatabaseSync(source, { readOnly: true });
try {
  await backupStudio(db, destination);
  console.log(`备份完成并通过 SQLite 完整性检查：${destination}`);
} finally {
  db.close();
}
