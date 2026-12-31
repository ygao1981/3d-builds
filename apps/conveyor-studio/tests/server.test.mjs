import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  rm,
  mkdir,
  writeFile,
  copyFile,
  readdir,
  readFile,
  symlink,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { createStudioServer } from "../server/app.mjs";
import { createProject } from "../shared/project.mjs";
import { DEFAULT_CATALOG } from "../shared/catalog.mjs";
import { calculateQuote } from "../shared/quote.mjs";

test("服务：登录、CSRF、版本冲突、不可变报价、价格版本和备份恢复", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "conveyor-server-"));
  const dataDir = join(root, "data");
  const distDir = join(root, "dist");
  await mkdir(distDir);
  await writeFile(
    join(distDir, "index.html"),
    "<!doctype html><title>测试应用</title>",
  );
  const app = createStudioServer({ dataDir, distDir, port: 0 });
  const address = await app.listen();
  const base = `http://127.0.0.1:${address.port}`;
  let cookie = "";
  let csrf = "";
  const password = "Only-for-automated-tests-2026";
  async function request(
    path,
    {
      method = "GET",
      body,
      auth = true,
      token = true,
      origin = base,
      headers = {},
    } = {},
  ) {
    const response = await fetch(base + path, {
      method,
      headers: {
        Origin: origin,
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(auth && cookie ? { Cookie: cookie } : {}),
        ...(token && csrf ? { "X-CSRF-Token": csrf } : {}),
        ...headers,
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const data = await response.json();
    return { status: response.status, data, response };
  }
  try {
    await t.test("匿名只有健康、目录与会话可读", async () => {
      assert.equal((await request("/api/health")).status, 200);
      assert.equal((await request("/api/session")).data.setupRequired, true);
      assert.equal((await request("/api/catalog")).data.catalog.status, "demo");
      assert.equal((await request("/api/projects")).status, 401);
      assert.equal((await request("/api/quotes")).status, 401);
    });
    await t.test("首次设置拒绝跨源和短密码；成功后不能再次初始化", async () => {
      assert.equal(
        (
          await request("/api/setup", {
            method: "POST",
            body: { name: "tester", password },
            origin: "https://foreign.invalid",
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await request("/api/setup", {
            method: "POST",
            body: { name: "tester", password },
            headers: { "X-Forwarded-For": "203.0.113.4" },
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await request("/api/setup", {
            method: "POST",
            body: { name: "tester", password: "short" },
          })
        ).status,
        400,
      );
      const created = await request("/api/setup", {
        method: "POST",
        body: { name: "tester", password },
      });
      assert.equal(created.status, 201);
      assert.equal(created.data.authenticated, true);
      assert.match(
        created.response.headers.get("set-cookie"),
        /HttpOnly; SameSite=Strict/,
      );
      cookie = created.response.headers.get("set-cookie").split(";")[0];
      csrf = created.data.csrfToken;
      assert.equal(
        (
          await request("/api/setup", {
            method: "POST",
            body: { name: "another", password },
          })
        ).status,
        409,
      );
    });
    await t.test("子路径拒绝站外路由并隔离会话与数据库", async () => {
      for (const basePath of ["//", "/../", "/a;Path=/", "/a%2Fb/"])
        assert.throws(() => createStudioServer({basePath, dataDir,distDir}), /BASE_PATH/);
      assert.throws(() => createStudioServer({dataDir:join(distDir,"data"),distDir}), /独立目录/);
      const prefix = "/products/conveyor/";
      const other = createStudioServer({port:0, dataDir:join(root,"subsite"), distDir, basePath:prefix});
      try {
        const address = await other.listen();
        const origin = "http://127.0.0.1:" + address.port;
        const url = origin + prefix + "api/";
        for (const path of ["/api/health","/api/session","/","/products/conveyor-other/api/session"])
          assert.equal((await fetch(origin + path)).status,404);
        assert.equal((await fetch(origin + prefix.slice(0,-1), {redirect:"manual"})).status,308);
        assert.equal((await fetch(url + "health")).status,200);
        const login = await fetch(url + "setup",{method:"POST",
          headers:{Origin:origin,"Content-Type":"application/json"},
          body:JSON.stringify({name:"other",password})});
        assert.equal(login.status,201);
        const header = login.headers.get("set-cookie");
        assert.ok(header.includes("Path=" + prefix + "api/;"));
        const own = header.split(";")[0];
        assert.notEqual(own.split("=")[0],cookie.split("=")[0]);
        assert.equal((await fetch(url+"projects",{headers:{Cookie:cookie}})).status,401);
        assert.equal((await fetch(url+"projects",{headers:{Cookie:own}})).status,200);
        assert.equal((await request("/api/projects",{headers:{Cookie:own}})).status,401);
        other.store.db.prepare("UPDATE users SET role=?").run("revoked");
        assert.equal((await fetch(url+"projects",{headers:{Cookie:own}})).status,403);
      } finally {
        await other.close();
      }
    });
    let saved;
    await t.test("项目CRUD拒绝越权和格式错误，保留ID、规范化版本", async () => {
      const project = createProject("starter");
      assert.equal(
        (
          await request("/api/projects", {
            method: "POST",
            body: { project },
            token: false,
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await request("/api/projects", {
            method: "POST",
            body: { project },
            origin: "https://foreign.invalid",
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await request("/api/projects", {
            method: "POST",
            body: {
              project: { ...project, nodes: [{ id: "bad", type: "unknown" }] },
            },
          })
        ).status,
        400,
      );
      const created = await request("/api/projects", {
        method: "POST",
        body: { project },
      });
      assert.equal(created.status, 201);
      saved = created.data.project;
      assert.equal(saved.id, project.id);
      assert.equal(saved.version, 1);
      assert.equal(
        (await request("/api/projects")).data.projects[0].id,
        saved.id,
      );
      assert.equal(
        (await request("/api/projects", { method: "POST", body: { project } }))
          .status,
        409,
      );
      assert.equal(
        (await request(`/api/projects/${saved.id}`, { auth: false })).status,
        401,
      );
    });
    await t.test("同一旧版本的并发保存只有一个成功", async () => {
      const edits = ["方案甲", "方案乙"].map((name) =>
        request(`/api/projects/${saved.id}`, {
          method: "PUT",
          body: { project: { ...saved, name }, expectedVersion: 1 },
        }),
      );
      const results = await Promise.all(edits);
      assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
      saved = (await request(`/api/projects/${saved.id}`)).data.project;
      assert.equal(saved.version, 2);
      assert.equal(
        (
          await request(`/api/projects/${saved.id}`, {
            method: "DELETE",
            body: { expectedVersion: 1 },
          })
        ).status,
        409,
      );
    });
    let frozen;
    await t.test(
      "报价按服务器目录重算，客户端金额不可信，快照不可更新",
      async () => {
        const result = await request("/api/quotes", {
          method: "POST",
          body: { project: saved, totalMinor: 1, catalog: { products: [] } },
        });
        assert.equal(result.status, 201);
        frozen = result.data.quote;
        assert.equal(frozen.totalMinor, calculateQuote(saved).totalMinor);
        assert.equal(frozen.demo, true);
        assert.equal(frozen.frozen, true);
        assert.match(frozen.projectSnapshotHash, /^[a-f0-9]{64}$/);
        assert.equal(
          (
            await request(`/api/quotes/${frozen.id}`, {
              method: "PUT",
              body: { totalMinor: 1 },
            })
          ).status,
          405,
        );
      },
    );
    await t.test("冻结时显式锁定当前版本，冲突不落库", async () => {
      const result = await request("/api/quotes", { method:"POST",
        body:{project:saved,expectedCatalogVersion:"stale"} });
      assert.equal(result.status,409);
      assert.equal(result.data.error.code,"CATALOG_CONFLICT");
      assert.equal((await request("/api/quotes")).data.quotes.length,1);
      assert.match(frozen.catalogSnapshotHash,/^[a-f0-9]{64}$/);
      assert.equal(frozen.totalMinor,calculateQuote(frozen.projectSnapshot,DEFAULT_CATALOG).totalMinor);
    });
    await t.test("价格目录版本隔离，已冻结报价不随新目录变化", async () => {
      const next = structuredClone(DEFAULT_CATALOG);
      next.version += "-test2";
      next.products.forEach((product) => {
        if (product.pricing.baseMinor !== null) product.pricing.baseMinor *= 2;
        if (product.pricing.perMeterMinor !== null)
          product.pricing.perMeterMinor *= 2;
      });
      assert.equal(
        (
          await request("/api/catalog", {
            method: "PUT",
            body: { catalog: next, expectedVersion: "stale" },
          })
        ).status,
        409,
      );
      assert.equal(
        (
          await request("/api/catalog", {
            method: "PUT",
            body: { catalog: next, expectedVersion: DEFAULT_CATALOG.version },
          })
        ).status,
        200,
      );
      assert.equal(
        (await request(`/api/quotes/${frozen.id}`)).data.quote.totalMinor,
        frozen.totalMinor,
      );
      assert.equal(
        (
          await request("/api/quotes", {
            method: "POST",
            body: { project: saved },
          })
        ).data.quote.catalogVersion,
        next.version,
      );
      assert.equal(
        (
          await request("/api/catalog", {
            method: "PUT",
            body: { catalog: next, expectedVersion: next.version },
          })
        ).status,
        409,
      );
    });
    await t.test(
      "静态服务隔离数据目录，持久化备份可恢复项目与报价",
      async () => {
        const page = await fetch(base);
        assert.equal(page.status, 200);
        assert.match(
          page.headers.get("content-security-policy"),
          /frame-ancestors 'none'/,
        );
        assert.equal((await request("/data/studio.sqlite")).status, 404);
        assert.equal((await request("/.env")).status, 404);
        if (process.platform !== "win32") {
          const outside = join(root, "private.txt");
          await writeFile(outside, "private fixture");
          await symlink(outside, join(distDir, "linked.txt"));
          assert.equal((await request("/linked.txt")).status, 404);
        }
        const backupFile = join(root, "backup.sqlite");
        await app.store.backup(backupFile);
        await assert.rejects(app.store.backup(backupFile), { code: "EEXIST" });
        const cliBackup = join(root, "cli-backup.sqlite");
        const command = spawnSync(
          process.execPath,
          ["scripts/backup.mjs", cliBackup],
          {
            cwd: new URL("../", import.meta.url),
            env: { ...process.env, STUDIO_DATA_DIR: dataDir },
            encoding: "utf8",
          },
        );
        assert.equal(command.status, 0, command.stderr);
        assert.match(command.stdout, /备份完成/);
        const duplicate = spawnSync(
          process.execPath,
          ["scripts/backup.mjs", cliBackup],
          {
            cwd: new URL("../", import.meta.url),
            env: { ...process.env, STUDIO_DATA_DIR: dataDir },
            encoding: "utf8",
          },
        );
        assert.notEqual(duplicate.status, 0);
        const defaultBackup = spawnSync(
          process.execPath,
          ["scripts/backup.mjs"],
          {
            cwd: new URL("../", import.meta.url),
            env: { ...process.env, STUDIO_DATA_DIR: dataDir },
            encoding: "utf8",
          },
        );
        assert.equal(defaultBackup.status, 0, defaultBackup.stderr);
        assert.equal(
          (await readdir(join(dataDir, "backups"))).filter((file) =>
            file.endsWith(".sqlite"),
          ).length,
          1,
        );
        const restoredDir = join(root, "restored");
        await mkdir(restoredDir);
        await copyFile(backupFile, join(restoredDir, "studio.sqlite"));
        const restored = createStudioServer({
          dataDir: restoredDir,
          distDir,
          port: 0,
        });
        try {
          assert.equal(restored.store.db.prepare("SELECT count(*) AS n FROM sessions").get().n, 0);
          assert.equal((await request("/api/session")).data.authenticated, true);
          assert.equal(
            restored.store.db.prepare("PRAGMA integrity_check").get()
              .integrity_check,
            "ok",
          );
          assert.equal(
            JSON.parse(
              restored.store.db
                .prepare("SELECT body FROM projects WHERE id=?")
                .get(saved.id).body,
            ).version,
            2,
          );
          assert.equal(
            JSON.parse(
              restored.store.db
                .prepare("SELECT body FROM quotes WHERE id=?")
                .get(frozen.id).body,
            ).totalMinor,
            frozen.totalMinor,
          );
          assert.equal(
            restored.store.db
              .prepare("SELECT COUNT(*) AS count FROM audit")
              .get().count > 3,
            true,
          );
        } finally {
          await restored.close();
        }
      },
    );
    await t.test(
      "删除保留历史报价；退出失效；重启后数据与账号存在",
      async () => {
        assert.equal(
          (
            await request(`/api/projects/${saved.id}`, {
              method: "DELETE",
              body: { expectedVersion: saved.version },
            })
          ).status,
          200,
        );
        assert.equal((await request(`/api/quotes/${frozen.id}`)).status, 200);
        assert.equal(
          (await request("/api/logout", { method: "POST", body: {} })).status,
          200,
        );
        assert.equal((await request("/api/projects")).status, 401);
        assert.equal(
          (
            await request("/api/login", {
              method: "POST",
              body: { name: "tester", password: "wrong-but-long-enough" },
            })
          ).status,
          401,
        );
        const login = await request("/api/login", {
          method: "POST",
          body: { name: "tester", password },
        });
        assert.equal(login.status, 200);
        await app.close();
        const reopened = createStudioServer({ dataDir, distDir, port: 0 });
        try {
          assert.equal(
            reopened.store.db
              .prepare("SELECT COUNT(*) AS count FROM users")
              .get().count,
            1,
          );
          assert.equal(
            reopened.store.db
              .prepare("SELECT COUNT(*) AS count FROM quotes")
              .get().count,
            2,
          );
        } finally {
          await reopened.close();
        }
      },
    );
  } finally {
    if (app.server.listening) await app.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("未初始化的实例拒绝直接监听外网", async () => {
  const root = await mkdtemp(join(tmpdir(), "conveyor-network-"));
  try {
    assert.throws(
      () => createStudioServer({ host: "0.0.0.0", port: 0, dataDir: root }),
      /先在本机初始化/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("配置公网来源的回环代理实例也必须先完成本机初始化", async () => {
  const root = await mkdtemp(join(tmpdir(), "conveyor-proxy-setup-"));
  try {
    assert.throws(
      () =>
        createStudioServer({
          host: "127.0.0.1",
          publicOrigin: "https://studio.example.test",
          port: 0,
          dataDir: root,
        }),
      /先在本机初始化/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("未知数据库版本在执行DDL或切换journal前原样拒绝", async () => {
  const root = await mkdtemp(join(tmpdir(), "conveyor-future-schema-"));
  const file = join(root, "studio.sqlite");
  try {
    const db = new DatabaseSync(file);
    db.exec(
      "CREATE TABLE metadata(key TEXT PRIMARY KEY,value TEXT); INSERT INTO metadata VALUES('schema_version','99'); CREATE TABLE future_data(payload TEXT); INSERT INTO future_data VALUES('preserve');",
    );
    db.close();
    const before = await readFile(file);
    assert.throws(
      () => createStudioServer({ dataDir: root, port: 0 }),
      /不支持数据库版本 99/,
    );
    assert.deepEqual(await readFile(file), before);
    assert.deepEqual((await readdir(root)).sort(), ["studio.sqlite"]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
