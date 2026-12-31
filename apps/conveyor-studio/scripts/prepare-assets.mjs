// Reuses the airport project's pinned NVIDIA/CodePawl asset manifest.
// No external asset is needed for the parametric editor or its simulation.
import { createHash } from "node:crypto";
import { readFile, writeFile, mkdir, access } from "node:fs/promises";
import { resolve, basename } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const manifestPath = resolve(
  root,
  "../../works/2026-10-21-airport-baggage/src/src/simready-assets.json",
);
const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
const destination = resolve(root, "public/simready");
const args = process.argv.slice(2);
const download = args.includes("--download");
const checkOnly = args.includes("--check");
const localArg =
  args.find((arg) => !arg.startsWith("--")) || process.env.SIMREADY_ROOT;
const localRoot = localArg ? resolve(localArg) : null;
const prepared = [];
const missing = [];
await mkdir(destination, { recursive: true });
const verify = (bytes, model) => {
  if (
    bytes.length !== model.bytes ||
    createHash("sha256").update(bytes).digest("hex") !== model.sha256
  )
    throw new Error(`模型完整性不匹配：${model.id}`);
};
async function readIfPresent(path) {
  try {
    await access(path);
    return await readFile(path);
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}
for (const model of manifest.models) {
  const file = basename(model.file);
  const target = resolve(destination, file);
  let bytes = await readIfPresent(target);
  if (!bytes && localRoot)
    bytes = await readIfPresent(resolve(localRoot, model.file));
  if (!bytes && !checkOnly && download) {
    const url = `${manifest.source.datasetUrl}/resolve/${manifest.source.revision}/${model.file}`;
    const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
    if (!response.ok)
      throw new Error(`下载失败 ${model.id}：HTTP ${response.status}`);
    bytes = Buffer.from(await response.arrayBuffer());
  }
  if (!bytes) {
    missing.push(model.id);
    continue;
  }
  verify(bytes, model);
  if (!checkOnly) await writeFile(target, bytes);
  prepared.push({
    ...model,
    file,
    attribution: `${manifest.source.creator}; converted by ${manifest.source.converter}; ${manifest.source.license}`,
  });
}
const index = { schemaVersion: 1, source: manifest.source, models: prepared };
if (!checkOnly)
  await writeFile(
    resolve(destination, "index.json"),
    JSON.stringify(index, null, 2) + "\n",
  );
console.log(
  `已校验 ${prepared.length} 个可选资产；未安装 ${missing.length} 个。程序化设备、布局和仿真均可独立运行。`,
);
if (checkOnly && localRoot && missing.length)
  throw new Error("指定资产库缺少模型：" + missing.join(", "));
if (checkOnly && !localRoot) {
  const actual = JSON.parse(
    await readFile(resolve(destination, "index.json"), "utf8"),
  );
  if (JSON.stringify(actual.models) !== JSON.stringify(prepared))
    throw new Error(
      "资产索引与实际文件不一致，请重新运行 npm run assets:prepare。",
    );
}
