import { createStudioServer } from "./app.mjs";

const port = Number(process.env.STUDIO_PORT || 5439);
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw new Error("STUDIO_PORT 需为有效端口。");
const app = createStudioServer({
  host: process.env.STUDIO_HOST || "127.0.0.1",
  port,
  dataDir: process.env.STUDIO_DATA_DIR,
  publicOrigin: process.env.STUDIO_PUBLIC_ORIGIN,
  basePath: process.env.STUDIO_BASE_PATH || "/",
});
await app.listen();
console.log(
  `输送系统设计台：http://${process.env.STUDIO_HOST || "127.0.0.1"}:${port}${process.env.STUDIO_BASE_PATH || "/"}\n数据文件：${app.store.file}`,
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, async () => {
    await app.close();
    process.exit(0);
  });
