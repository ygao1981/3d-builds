import { readdir, readFile, writeFile, mkdir } from "node:fs/promises";
import { resolve, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

const root = fileURLToPath(new URL("../", import.meta.url));
const manifestPath = resolve(root, "docs/evidence/source-manifest.json");
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
async function walk(directory) {
  const result = [];
  for (const item of await readdir(directory, { withFileTypes: true })) {
    const file = resolve(directory, item.name);
    if (item.isDirectory()) result.push(...(await walk(file)));
    else if (item.isFile() && !file.endsWith(".glb")) result.push(file);
  }
  return result;
}
const sourceFiles = [
  ...[
    "package.json",
    "package-lock.json",
    "index.html",
    "vite.config.mjs",
    ".gitignore",
    ".env.example",
  ].map((name) => resolve(root, name)),
  resolve(root, "../../.github/workflows/conveyor-studio.yml"),
];
for (const directory of [
  "src",
  "shared",
  "server",
  "scripts",
  "tests",
  "public",
])
  sourceFiles.push(...(await walk(resolve(root, directory))));
const files = [];
for (const file of sourceFiles.sort((a, b) =>
  relative(root, a).replaceAll("\\", "/").localeCompare(relative(root, b).replaceAll("\\", "/"), "en"),
)) {
  const bytes = await readFile(file);
  const content = bytes.includes(0) ? bytes : Buffer.from(bytes.toString("utf8").replaceAll("\r\n", "\n"));
  files.push({
    path: relative(root, file).replaceAll("\\", "/"),
    bytes: content.length,
    sha256: hash(content),
  });
}
const sourceDigest = hash(JSON.stringify(files));
if (process.argv.includes("--write")) {
  await mkdir(resolve(root, "docs/evidence"), { recursive: true });
  await writeFile(
    manifestPath,
    JSON.stringify(
      {
        schemaVersion: 1,
        baseRevision: "118e522b2cc930ecd770c21837442af782d9e232",
        generatedAt: new Date().toISOString(),
        digestAlgorithm: "SHA-256",
        sourceDigest,
        files,
      },
      null,
      2,
    ) + "\n",
  );
  console.log(`已生成 ${files.length} 个源码文件的指纹：${sourceDigest}`);
} else {
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  if (
    manifest.sourceDigest !== sourceDigest ||
    JSON.stringify(manifest.files) !== JSON.stringify(files)
  ) {
    const expected = new Map(
      manifest.files.map((file) => [file.path, file.sha256]),
    );
    const actual = new Map(files.map((file) => [file.path, file.sha256]));
    const changed = [...new Set([...expected.keys(), ...actual.keys()])].filter(
      (path) => expected.get(path) !== actual.get(path),
    );
    console.error(
      `源码与已验证清单不同：\n${changed.join("\n")}\n请确认改动并重跑受影响测试后，才使用 --write 更新清单。`,
    );
    process.exitCode = 1;
  } else console.log(`源码指纹匹配：${files.length} 个文件，${sourceDigest}`);
}
