import { normalizeBasePath } from "../shared/base-path.mjs";
import http from "node:http";
import {
  randomBytes,
  scryptSync,
  timingSafeEqual,
  createHash,
} from "node:crypto";
import { readFile, stat, realpath } from "node:fs/promises";
import { resolve, extname, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { openStore } from "./store.mjs";
import { validateCatalog } from "../shared/catalog.mjs";
import { validateProject } from "../shared/project.mjs";
import { calculateQuote } from "../shared/quote.mjs";

const APP_ROOT = fileURLToPath(new URL("../", import.meta.url));
const SESSION_MS = 12 * 60 * 60 * 1000;
const BODY_LIMIT = 2 * 1024 * 1024;
const ID = /^[A-Za-z0-9_-]{1,80}$/;
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".glb": "model/gltf-binary",
  ".woff2": "font/woff2",
};

class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
const fail = (status, code, message) => {
  throw new HttpError(status, code, message);
};
const hash = (value) => createHash("sha256").update(value).digest("hex");
function passwordHash(password, salt = randomBytes(16).toString("hex")) {
  return `${salt}:${scryptSync(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }).toString("hex")}`;
}
function passwordMatches(password, encoded) {
  const [salt, expected] = encoded.split(":");
  const actual = passwordHash(password, salt).split(":")[1];
  return timingSafeEqual(
    Buffer.from(actual, "hex"),
    Buffer.from(expected, "hex"),
  );
}
const dummyPassword = passwordHash("not-an-account-password");
const loopback = (address) =>
  ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(address);
function credentials(body) {
  if (
    typeof body.name !== "string" ||
    !/^[\p{L}\p{N}_.@ -]{3,60}$/u.test(body.name.trim())
  )
    fail(400, "INVALID_NAME", "账户名需为 3–60 个文字、字母或数字。");
  if (
    typeof body.password !== "string" ||
    body.password.length < 12 ||
    body.password.length > 128
  )
    fail(400, "INVALID_PASSWORD", "密码需为 12–128 个字符。");
  return { name: body.name.trim(), password: body.password };
}
function checked(validator, value) {
  try {
    return validator(value);
  } catch (error) {
    fail(400, "INVALID_DATA", error.message || "数据格式不正确。");
  }
}
function expectedVersion(value) {
  if (!Number.isSafeInteger(value) || value < 1)
    fail(400, "INVALID_VERSION", "请带上有效项目版本后重试。");
  return value;
}
export function createStudioServer(options = {}) {
  const host = options.host ?? "127.0.0.1";
  const port = options.port ?? 5439;
  const basePath = normalizeBasePath(options.basePath);
  const cookieName = basePath === "/" ? "studio_session" : "studio_session_" + hash(basePath).slice(0, 16);
  const cookieScope = `HttpOnly; SameSite=Strict; Path=${basePath}${basePath === "/" ? "" : "api/"}`;
  const publicOrigin = options.publicOrigin
    ? new URL(options.publicOrigin).origin
    : null;
  const secure = publicOrigin?.startsWith("https://") ?? false;
  const distDir = resolve(options.distDir ?? resolve(APP_ROOT, "dist"));
  const dataDir = resolve(options.dataDir ?? resolve(APP_ROOT, "data"));
  if (dataDir === distDir || dataDir.startsWith(distDir + sep) || distDir.startsWith(dataDir + sep))
    throw new Error("数据与站点文件必须使用独立目录。");
  const store = openStore(dataDir);
  const db = store.db;
  const hasAdmin = () => !!db.prepare("SELECT id FROM users LIMIT 1").get();
  if (
    (publicOrigin && (!secure || !hasAdmin())) ||
    (!loopback(host) && !(secure && hasAdmin()))
  ) {
    store.close();
    throw new Error(
      "网络监听需先在本机初始化管理员，并设置 HTTPS 的 STUDIO_PUBLIC_ORIGIN。",
    );
  }
  const attempts = new Map();
  function origins() {
    const currentPort = server.address()?.port ?? port;
    return new Set([
      `http://127.0.0.1:${currentPort}`,
      `http://localhost:${currentPort}`,
      `http://[::1]:${currentPort}`,
      ...(!publicOrigin ? ["http://127.0.0.1:5438", "http://localhost:5438"] : []),
      ...(publicOrigin ? [publicOrigin] : []),
    ]);
  }
  function validateRequest(req, mutation) {
    const allowed = origins();
    const allowedHosts = new Set(
      [...allowed].map((value) => new URL(value).host),
    );
    if (!allowedHosts.has(req.headers.host))
      fail(403, "HOST_DENIED", "请求地址不在当前服务配置中。");
    if (!mutation) return;
    if (
      req.headers["sec-fetch-site"] === "cross-site" ||
      (req.headers.origin && !allowed.has(req.headers.origin))
    )
      fail(403, "ORIGIN_DENIED", "请从本系统页面执行此操作。");
    if (!req.headers.origin && (publicOrigin || !loopback(req.socket.remoteAddress)))
      fail(403, "ORIGIN_REQUIRED", "网络写入必须提供受信任的来源。");
  }
  function session(req) {
    const cookie = req.headers.cookie
      ?.split(";")
      .map((x) => x.trim())
      .find((x) => x.startsWith(cookieName + "="))
      ?.slice(cookieName.length + 1);
    if (!cookie || !/^[a-f0-9]{64}$/.test(cookie)) return null;
    return (
      db
        .prepare(
          "SELECT s.*, u.name, u.role FROM sessions s JOIN users u ON s.user_id=u.id WHERE s.token_hash=? AND s.expires_at>?",
        )
        .get(hash(cookie), Date.now()) ?? null
    );
  }
  const publicSession = (active) => ({
    authenticated: !!active,
    setupRequired: !hasAdmin(),
    user: active ? { name: active.name, role: active.role } : null,
    csrfToken: active?.csrf ?? null,
  });
  function requireSession(req, mutation = false) {
    const active = session(req);
    if (!active) fail(401, "AUTH_REQUIRED", "请先登录，再保存项目或管理报价。");
    if (active.role !== "admin") fail(403, "ROLE_DENIED", "当前账户没有工作区权限。");
    if (mutation && req.headers["x-csrf-token"] !== active.csrf)
      fail(403, "CSRF_REQUIRED", "会话校验已失效，请刷新页面后重试。");
    return active;
  }
  function startSession(user, res) {
    const token = randomBytes(32).toString("hex");
    const csrf = randomBytes(32).toString("hex");
    db.prepare("DELETE FROM sessions WHERE expires_at<=?").run(Date.now());
    db.prepare("INSERT INTO sessions VALUES (?,?,?,?)").run(
      hash(token),
      user.id,
      csrf,
      Date.now() + SESSION_MS,
    );
    res.setHeader(
      "Set-Cookie",
      `${cookieName}=${token}; ${cookieScope}; Max-Age=${SESSION_MS / 1000}${secure ? "; Secure" : ""}`,
    );
    return publicSession({ ...user, csrf });
  }
  async function jsonBody(req) {
    if (
      !/^application\/json(?:\s*;|$)/i.test(req.headers["content-type"] ?? "")
    )
      fail(415, "JSON_REQUIRED", "请使用 JSON 格式提交。");
    if (Number(req.headers["content-length"]) > BODY_LIMIT)
      fail(413, "BODY_TOO_LARGE", "文件超过 2 MB，请减少设备数量后重试。");
    let size = 0;
    const chunks = [];
    for await (const chunk of req) {
      size += chunk.length;
      if (size > BODY_LIMIT)
        fail(413, "BODY_TOO_LARGE", "文件超过 2 MB，请减少设备数量后重试。");
      chunks.push(chunk);
    }
    try {
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      if (!body || typeof body !== "object" || Array.isArray(body))
        throw new Error();
      return body;
    } catch {
      fail(400, "INVALID_JSON", "文件不是有效的 JSON 对象。");
    }
  }
  function json(res, status, body) {
    res.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    });
    res.end(JSON.stringify(body));
  }
  async function handle(req, res) {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "same-origin");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
    );
    if (secure) res.setHeader("Strict-Transport-Security", "max-age=31536000");
    try {
      const method = req.method;
      const mutation = !["GET", "HEAD"].includes(method);
      validateRequest(req, mutation);
      let pathname;
      try {
        pathname = decodeURIComponent(
          new URL(req.url, "http://studio.local").pathname,
        );
      } catch {
        fail(400, "INVALID_PATH", "页面地址不正确。");
      }
      if (pathname.includes("\0") || pathname.includes("\\"))
        fail(400, "INVALID_PATH", "页面地址不正确。");
      if (basePath !== "/") {
        if (pathname === basePath.slice(0, -1) && method === "GET") {
          res.writeHead(308, { Location: basePath });
          return res.end();
        }
        if (!pathname.startsWith(basePath))
          fail(404, "NOT_FOUND", "当前地址不属于本工作区。");
        pathname = "/" + pathname.slice(basePath.length);
      }
      if (pathname === "/api/health" && method === "GET")
        return json(res, 200, {
          status: "ok",
          version: "1.0.0",
          storage: "sqlite",
        });
      if (pathname === "/api/session" && method === "GET")
        return json(res, 200, publicSession(session(req)));
      if (pathname === "/api/catalog" && method === "GET")
        return json(res, 200, { catalog: store.catalog() });
      if (pathname === "/api/setup" && method === "POST") {
        if (!loopback(req.socket.remoteAddress))
          fail(403, "LOCAL_SETUP_ONLY", "首次设置请在服务所在电脑完成。");
        if (
          req.headers.forwarded ||
          Object.keys(req.headers).some((key) => key.startsWith("x-forwarded-"))
        )
          fail(
            403,
            "LOCAL_SETUP_ONLY",
            "首次设置请直接访问本机服务，不通过反向代理。",
          );
        if (hasAdmin())
          fail(409, "ALREADY_CONFIGURED", "管理员已设置，请使用已有账户登录。");
        const { name, password } = credentials(await jsonBody(req));
        const user = store.transaction(() => {
          if (hasAdmin())
            fail(
              409,
              "ALREADY_CONFIGURED",
              "管理员已设置，请使用已有账户登录。",
            );
          const row = db
            .prepare(
              "INSERT INTO users(name,password_hash,role,created_at) VALUES (?,?,?,?) RETURNING id,name,role",
            )
            .get(
              name,
              passwordHash(password),
              "admin",
              new Date().toISOString(),
            );
          store.audit(name, "account.setup");
          return row;
        });
        return json(res, 201, startSession(user, res));
      }
      if (pathname === "/api/login" && method === "POST") {
        const key = req.socket.remoteAddress;
        const attempt = attempts.get(key);
        if (attempt && attempt.until > Date.now() && attempt.count >= 10)
          fail(429, "LOGIN_RATE_LIMIT", "尝试次数较多，请 15 分钟后再试。");
        const { name, password } = credentials(await jsonBody(req));
        const user = db
          .prepare("SELECT * FROM users WHERE name=? COLLATE NOCASE")
          .get(name);
        const valid = passwordMatches(
          password,
          user?.password_hash ?? dummyPassword,
        );
        if (!user || !valid) {
          if (attempts.size > 1000)
            for (const [k, v] of attempts)
              if (v.until <= Date.now()) attempts.delete(k);
          attempts.set(key, {
            count:
              attempt && attempt.until > Date.now() ? attempt.count + 1 : 1,
            until: Date.now() + 15 * 60 * 1000,
          });
          fail(401, "INVALID_CREDENTIALS", "账户名或密码不正确。");
        }
        attempts.delete(key);
        store.audit(user.name, "account.login");
        return json(res, 200, startSession(user, res));
      }
      if (pathname === "/api/logout" && method === "POST") {
        const active = requireSession(req, true);
        db.prepare("DELETE FROM sessions WHERE token_hash=?").run(
          active.token_hash,
        );
        res.setHeader(
          "Set-Cookie",
          `${cookieName}=; ${cookieScope}; Max-Age=0${secure ? "; Secure" : ""}`,
        );
        return json(res, 200, { ok: true });
      }
      if (pathname === "/api/projects") {
        const active = requireSession(req, mutation);
        if (method === "GET") {
          const projects = db
            .prepare(
              "SELECT id,name,customer,version,updated_at,body FROM projects ORDER BY updated_at DESC LIMIT 1000",
            )
            .all()
            .map((row) => ({
              id: row.id,
              name: row.name,
              customer: row.customer,
              updatedAt: row.updated_at,
              version: row.version,
              nodeCount: JSON.parse(row.body).nodes.length,
            }));
          return json(res, 200, { projects });
        }
        if (method === "POST") {
          const body = await jsonBody(req);
          const project = checked(validateProject, body.project);
          if (db.prepare("SELECT id FROM projects WHERE id=?").get(project.id))
            fail(
              409,
              "PROJECT_EXISTS",
              "同一项目已保存，请先加载最新版本再更新，或另存为新方案。",
            );
          project.version = 1;
          project.createdAt = project.updatedAt = new Date().toISOString();
          store.transaction(() => {
            db.prepare("INSERT INTO projects VALUES (?,?,?,?,?,?)").run(
              project.id,
              project.name,
              project.customer,
              project.version,
              project.updatedAt,
              JSON.stringify(project),
            );
            store.audit(active.name, "project.create", project.id, {
              version: 1,
            });
          });
          return json(res, 201, { project });
        }
      }
      const projectMatch = pathname.match(/^\/api\/projects\/([^/]+)$/);
      if (projectMatch) {
        const active = requireSession(req, mutation);
        const id = projectMatch[1];
        if (!ID.test(id)) fail(400, "INVALID_ID", "项目编号不正确。");
        const existing = db
          .prepare("SELECT body,version FROM projects WHERE id=?")
          .get(id);
        if (!existing) fail(404, "NOT_FOUND", "项目不存在，可能已被删除。");
        if (method === "GET")
          return json(res, 200, { project: JSON.parse(existing.body) });
        if (["PUT", "DELETE"].includes(method)) {
          const body = await jsonBody(req);
          const version = expectedVersion(body.expectedVersion);
          if (version !== existing.version)
            fail(
              409,
              "VERSION_CONFLICT",
              "项目已有新版本。请先导出当前草稿，再加载服务器版本。",
            );
          if (method === "DELETE") {
            store.transaction(() => {
              const result = db
                .prepare("DELETE FROM projects WHERE id=? AND version=?")
                .run(id, version);
              if (!result.changes)
                fail(
                  409,
                  "VERSION_CONFLICT",
                  "项目已更新，请重新加载后再删除。",
                );
              store.audit(active.name, "project.delete", id, { version });
            });
            return json(res, 200, { ok: true });
          }
          const project = checked(validateProject, body.project);
          if (project.id !== id)
            fail(400, "ID_MISMATCH", "项目编号与保存地址不一致。");
          project.version = version + 1;
          project.createdAt = JSON.parse(existing.body).createdAt;
          project.updatedAt = new Date().toISOString();
          store.transaction(() => {
            const result = db
              .prepare(
                "UPDATE projects SET name=?,customer=?,version=?,updated_at=?,body=? WHERE id=? AND version=?",
              )
              .run(
                project.name,
                project.customer,
                project.version,
                project.updatedAt,
                JSON.stringify(project),
                id,
                version,
              );
            if (!result.changes)
              fail(
                409,
                "VERSION_CONFLICT",
                "项目已有新版本，请重新加载后再保存。",
              );
            store.audit(active.name, "project.update", id, {
              version: project.version,
            });
          });
          return json(res, 200, { project });
        }
      }
      if (pathname === "/api/quotes") {
        const active = requireSession(req, mutation);
        if (method === "GET") {
          const quotes = db
            .prepare(
              "SELECT body FROM quotes ORDER BY issued_at DESC LIMIT 1000",
            )
            .all()
            .map((row) => JSON.parse(row.body));
          return json(res, 200, { quotes });
        }
        if (method === "POST") {
          const body = await jsonBody(req);
          const project = checked(validateProject, body.project);
          const catalog = store.catalog();
          if (!project.nodes.length)
            fail(400, "EMPTY_QUOTE", "请先在方案中添加设备，再冻结报价。");
          if (body.expectedCatalogVersion !== undefined && body.expectedCatalogVersion !== catalog.version)
            fail(409, "CATALOG_CONFLICT", "价格目录已变更，请刷新并核对后再冻结报价。");
          const quote = checked((p) => calculateQuote(p, catalog), project);
          // Snapshot identifiers are generated by the server; a client cannot overwrite one.
          quote.id = `Q-${Date.now()}-${randomBytes(5).toString("hex")}`;
          quote.issuedAt = new Date().toISOString();
          quote.frozen = true;
          quote.projectVersion = project.version;
          quote.catalogSnapshotHash = hash(JSON.stringify(catalog));
          quote.projectSnapshotHash = hash(JSON.stringify(project));
          store.transaction(() => {
            db.prepare("INSERT INTO quotes VALUES (?,?,?,?,?,?,?,?)").run(
              quote.id,
              project.id,
              project.name,
              quote.issuedAt,
              catalog.version,
              JSON.stringify(quote),
              JSON.stringify(project),
              active.name,
            );
            store.audit(active.name, "quote.freeze", quote.id, {
              projectId: project.id,
              catalogVersion: catalog.version,
              status: quote.status,
            });
          });
          return json(res, 201, { quote });
        }
      }
      const quoteMatch = pathname.match(/^\/api\/quotes\/([^/]+)$/);
      if (quoteMatch) {
        requireSession(req, mutation);
        if (!ID.test(quoteMatch[1]))
          fail(400, "INVALID_ID", "报价编号不正确。");
        if (method !== "GET")
          fail(405, "IMMUTABLE_QUOTE", "已冻结报价不可修改，请创建新报价。");
        const row = db
          .prepare("SELECT body FROM quotes WHERE id=?")
          .get(quoteMatch[1]);
        if (!row) fail(404, "NOT_FOUND", "报价不存在。");
        return json(res, 200, { quote: JSON.parse(row.body) });
      }
      if (pathname === "/api/catalog" && method === "PUT") {
        const active = requireSession(req, true);
        if (active.role !== "admin")
          fail(403, "ADMIN_REQUIRED", "只有管理员可更新价格目录。");
        const body = await jsonBody(req);
        const catalog = checked(validateCatalog, body.catalog);
        const current = store.catalog();
        if (body.expectedVersion !== current.version)
          fail(
            409,
            "CATALOG_CONFLICT",
            "价格目录已更新，请刷新目录后重新提交。",
          );
        if (
          db
            .prepare("SELECT version FROM catalogs WHERE version=?")
            .get(catalog.version)
        )
          fail(
            409,
            "CATALOG_VERSION_EXISTS",
            "目录版本已存在，请为新目录使用新的版本号。",
          );
        store.transaction(() => {
          db.prepare("INSERT INTO catalogs VALUES (?,?,?,?)").run(
            catalog.version,
            JSON.stringify(catalog),
            new Date().toISOString(),
            active.name,
          );
          db.prepare(
            "UPDATE metadata SET value=? WHERE key='current_catalog'",
          ).run(catalog.version);
          store.audit(active.name, "catalog.publish", catalog.version, {
            status: catalog.status,
            approvedBy: catalog.approvedBy,
          });
        });
        return json(res, 200, { catalog });
      }
      if (pathname.startsWith("/api/")) fail(404, "NOT_FOUND", "接口不存在。");
      if (!["GET", "HEAD"].includes(method))
        fail(405, "METHOD_NOT_ALLOWED", "此页面不支持该操作。");
      if (
        pathname === "/data" ||
        pathname.startsWith("/data/") ||
        pathname.split("/").some((p) => p.startsWith("."))
      )
        fail(404, "NOT_FOUND", "页面不存在。");
      const filename = resolve(distDir, "." + pathname);
      if (filename !== distDir && !filename.startsWith(distDir + sep))
        fail(404, "NOT_FOUND", "页面不存在。");
      let target = filename;
      let info;
      try {
        info = await stat(target);
      } catch (error) {
        if (!["ENOENT", "ENOTDIR"].includes(error.code)) throw error;
      }
      if (!info?.isFile()) {
        if (extname(pathname)) fail(404, "NOT_FOUND", "文件不存在。");
        target = resolve(distDir, "index.html");
      }
      let content;
      try {
        const [actualRoot, actualTarget] = await Promise.all([
          realpath(distDir),
          realpath(target),
        ]);
        if (!actualTarget.startsWith(actualRoot + sep))
          fail(404, "NOT_FOUND", "文件不存在。");
        content = await readFile(actualTarget);
      } catch (error) {
        if (error instanceof HttpError) throw error;
        fail(
          503,
          "BUILD_REQUIRED",
          "界面尚未构建。请先运行 npm run build，再启动服务。",
        );
      }
      res.writeHead(200, {
        "Content-Type": MIME[extname(target)] ?? "application/octet-stream",
        "Cache-Control": target.includes(`${sep}assets${sep}`)
          ? "public, max-age=31536000, immutable"
          : "no-cache",
      });
      res.end(method === "HEAD" ? undefined : content);
    } catch (error) {
      if (res.headersSent) {
        res.end();
        return;
      }
      if (!(error instanceof HttpError))
        console.error("[studio] request failed:", error.message);
      json(res, error.status ?? 500, {
        error: {
          code:
            error.code && error instanceof HttpError
              ? error.code
              : "INTERNAL_ERROR",
          message:
            error instanceof HttpError
              ? error.message
              : "服务暂时无法处理，请重试或查看服务日志。",
        },
      });
    }
  }
  const server = http.createServer(handle);
  server.requestTimeout = 20_000;
  server.headersTimeout = 15_000;
  return {
    server,
    store,
    async listen() {
      await new Promise((resolveListen, reject) => {
        server.once("error", reject);
        server.listen(port, host, resolveListen);
      });
      return server.address();
    },
    async close() {
      if (server.listening)
        await new Promise((resolveClose, reject) =>
          server.close((error) => (error ? reject(error) : resolveClose())),
        );
      store.close();
    },
  };
}
