import assert from "node:assert/strict";
import { chromium } from "playwright";
import { mkdtemp, mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, join, sep, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { createStudioServer } from "../server/app.mjs";
import { DEFAULT_CATALOG } from "../shared/catalog.mjs";
import { validateProject } from "../shared/project.mjs";
import { runSimulation } from "../shared/simulation.mjs";
import { calculateQuote, money, reconcileCpqRequest } from "../shared/quote.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const basePath = process.env.STUDIO_BASE_PATH || "/";
const selection=process.argv.includes("--selection");
const gpu=(selection||process.argv.includes("--gpu")) && process.env.STUDIO_BROWSER;
const output = resolve(root,selection ? "test-results/selection"+(basePath==="/"?"":"-prefix") : basePath === "/" ? "test-results/browser" : "test-results/browser-prefix");
await mkdir(output, { recursive: true });
const temporary = await mkdtemp(join(tmpdir(), "conveyor-browser-"));
const app = createStudioServer({
  dataDir: join(temporary, "data"), port: 0, basePath,
  distDir: process.env.STUDIO_TEST_DIST,
});
const address = await app.listen();
const base = `http://127.0.0.1:${address.port}${basePath}`;
const report = {
  startedAt: new Date().toISOString(),
  platform: process.platform,
  node: process.version,
  browser: null,
  checks: [],
  screenshots: [],
  errors: [],
  warnings: [],
  status: "RUNNING",
};
const executablePath = gpu || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
const browser = await chromium.launch({
  ...(executablePath ? { executablePath } : {}),
  headless: true,
  args: gpu?["--use-angle=d3d11","--enable-gpu","--force_high_performance_gpu"]:[
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
  ],
});
report.browser = browser.version();
const context = await browser.newContext({
  viewport: { width: 1536, height: 960 },
  locale: "zh-CN",
  acceptDownloads: true,
});
const page = await context.newPage();
page.setDefaultTimeout(30_000);
page.on("pageerror", (error) => report.errors.push(error.message));
page.on("console", (message) => {
  if (message.type() === "error") report.errors.push(message.text());
  if (message.type() === "warning") report.warnings.push(message.text());
});

async function check(name, fn) {
  const started = performance.now();
  try {
    await fn();
    report.checks.push({
      name,
      status: "PASS",
      durationMs: Math.round(performance.now() - started),
    });
    console.log(`PASS ${name}`);
  } catch (error) {
    report.checks.push({ name, status: "FAIL", message: error.message });
    throw error;
  }
}
async function screenshot(name, target = page) {
  if (name !== "failure") {
    await target
      .locator(".toast-stack button")
      .evaluateAll((buttons) => buttons.forEach((button) => button.click()));
    await target
      .locator(".page-scroll, .simulation-page, .main-content")
      .evaluateAll((elements) =>
        elements.forEach((element) => element.scrollTo(0, 0)),
      );
    if ((target.viewportSize()?.width ?? 1536) < 700)
      await target.waitForFunction(
        () =>
          document.querySelector(".main-nav").getBoundingClientRect().right <=
          1,
      );
  }
  await target.screenshot({
    path: join(output, `${name}.png`),
    fullPage: true,
  });
  report.screenshots.push(`${name}.png`);
}
async function readDraft() {
  return page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key))?.project,
    "lisen-conveyor-studio:draft:v1" + (basePath === "/" ? "" : ":" + basePath),
  );
}
async function draftWhere(predicate, expected) {
  const until = Date.now() + 12_000;
  do {
    const project = await readDraft();
    if (project && predicate(project, expected)) return project;
    await page.waitForTimeout(50);
  } while (Date.now() < until);
  throw new Error(`草稿未满足检查条件：${predicate.toString()}`);
}
async function number(testId, value) {
  await page.getByTestId(testId).fill(String(value));
  await page.getByTestId(testId).press("Tab");
}
async function nav(view) {
  await page.getByTestId(`nav-${view}`).click();
  await page.getByTestId(`${view}-page`).waitFor();
}
async function template(id, count) {
  await nav("planner");
  await page.getByTestId("open-templates").click();
  await page.getByTestId(`template-${id}`).click();
  const confirm = page.getByTestId("confirm-action");
  try {
    await confirm.waitFor({ state: "visible", timeout: 800 });
    await confirm.click();
  } catch (error) {
    if (!error.message.includes("Timeout")) throw error;
  }
  await page.waitForFunction(
    (count) =>
      document.querySelector('canvas[data-scene="conveyor"]')?.dataset
        .nodeCount === String(count),
    count,
  );
  await draftWhere((p, n) => p.nodes.length === n, count);
}
async function download(click, name) {
  const event = page.waitForEvent("download");
  await click();
  const result = await event;
  const file = join(temporary, name);
  await result.saveAs(file);
  return readFile(file, "utf8");
}
async function closeDialog() {
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "关闭对话框" })
    .click();
}
let exportedProject;
let savedProject;
try {
  if(selection){
    const {reviewSelection}=await import("./selection-browser.mjs");
    await check("产品入口、选型接驳、整线仿真与核价文件",()=>reviewSelection({page,base,basePath,output,download,report}));
  }else{
  await check("首屏真实WebGL场景和四设备模板", async () => {
    await page.goto(base, { waitUntil: "networkidle" });
    await page.getByTestId("planner-page").waitFor();
    await page.waitForFunction(
      () =>
        Number(
          document.querySelector('canvas[data-scene="conveyor"]')?.dataset
            .drawCalls,
        ) > 0,
    );
    const canvas = page.locator('canvas[data-scene="conveyor"]');
    assert.equal(await canvas.getAttribute("data-node-count"), "4");
    assert.equal(await canvas.getAttribute("data-view-mode"), "3d");
    assert.match(
      await page.getByTestId("engineering-check").innerText(),
      /通过/,
    );
    assert.ok(await page.locator('img[src$="lisen-logo.svg"]').first().evaluate(el => el.complete && el.naturalWidth > 0));
    await page.getByTestId("toggle-labels").click();
    await page.getByTestId("toggle-scene-theme").click();
    await page.getByTestId("toggle-scene-theme").click();
    await page.getByTestId("toggle-labels").click();
    await screenshot("01-planner-desktop");
  });
  await check("八类产品检索、真实加入方案和参数联动", async () => {
    await nav("catalog");
    assert.equal(
      await page.locator('[data-testid^="product-card-"]').count(),
      8,
    );
    const preview = async (root, type) => {
      const image = root.locator("svg.product-sketch image");
      const url = await image.getAttribute("href");
      assert.equal(url, basePath+"studio-assets/studio."+type+".webp");
      assert.deepEqual(await image.evaluate(async element => {
        const photo = new Image();
        photo.src = element.href.baseVal;
        await photo.decode();
        return [photo.naturalWidth, photo.naturalHeight];
      }), [768,480]);
    };
    for (const {type} of DEFAULT_CATALOG.products)
      await preview(page.getByTestId("product-card-"+type),type);
    await page.getByTestId("product-card-roller").locator(".product-image").click();
    await preview(page.locator(".product-detail-image"),"roller");
    await screenshot("02-roller-detail");
    await page.keyboard.press("Escape");
    await page.locator(".product-detail-image").waitFor({state:"hidden"});
    await page.getByTestId("catalog-search").fill("扫码");
    assert.equal(
      await page.locator('[data-testid^="product-card-"]').count(),
      1,
    );
    await page.getByTestId("catalog-search").fill("");
    await screenshot("02-catalog-desktop");
    await template("empty", 0);
    for (const type of [
      "belt",
      "roller",
      "curve",
      "merge",
      "diverter",
      "lift",
      "scanner",
      "buffer",
    ]) {
      await preview(page.getByTestId("add-"+type),type);
      await page.getByTestId(`add-${type}`).click();
      await draftWhere((p, type) => p.nodes.some((n) => n.type === type), type);
    }
    assert.equal((await readDraft()).nodes.length, 8);
    assert.equal(new Set((await readDraft()).nodes.map((n) => n.type)).size, 8);
    await template("starter", 4);
  });
  await check("俯视切换、非几何参数保留连接、尺寸变更与撤销重做", async () => {
    await page.getByTestId("view-2d").click();
    await page.waitForFunction(
      () =>
        document.querySelector('canvas[data-scene="conveyor"]')?.dataset
          .viewMode === "2d",
    );
    await page.getByTestId("view-3d").click();
    await page.getByRole("button", { name: /^方案设备/ }).click();
    await page.getByTestId("select-node-0").click();
    const before = await readDraft();
    await number("param-speed", 0.7);
    let edited = await draftWhere((p) => p.nodes[0].params.speed === 0.7);
    assert.equal(edited.connections.length, before.connections.length);
    const oldLength = edited.nodes[0].params.length;
    await number("param-length", oldLength + 0.5);
    edited = await draftWhere(
      (p, n) => p.nodes[0].params.length === n,
      oldLength + 0.5,
    );
    assert.ok(edited.connections.length < before.connections.length);
    await page.getByTestId("undo").click();
    await draftWhere(
      (p, n) => p.connections.length === n,
      before.connections.length,
    );
    await page.getByTestId("duplicate-node").click();
    await draftWhere((p) => p.nodes.length === 5);
    await page.getByTestId("delete-node").click();
    await draftWhere((p) => p.nodes.length === 4);
    await page.getByTestId("undo").click();
    await draftWhere((p) => p.nodes.length === 5);
    await page.getByTestId("redo").click();
    await draftWhere((p) => p.nodes.length === 4);
    await template("sorting", 8);
  });
  await check("交互仿真、停机恢复、真实货物、完整工况与守恒", async () => {
    const project = validateProject(await readDraft());
    const expected = runSimulation(project);
    await nav("simulation");
    if(await page.getByTestId("flow-diagram").isVisible())
      await page.getByTestId("simulation-3d").click();
    await page.getByTestId("simulation-speed").selectOption("30");
    await page.getByTestId("simulation-play").click();
    await page.waitForFunction(
      () =>
        Number(
          document.querySelector('canvas[data-scene="conveyor"]')?.dataset
            .parcelCount,
        ) > 0,
    );
    await page.getByTestId("simulation-play").click();
    await page.locator("#blocked-device").selectOption(project.nodes[0].id);
    await page.getByTestId("simulation-block").click();
    assert.match(
      await page.getByTestId("simulation-block").innerText(),
      /恢复设备运行/,
    );
    await page.getByTestId("simulation-block").click();
    await screenshot("03-simulation-running");
    await page.getByTestId("simulation-finish").click();
    await page.waitForFunction(
      (expected) =>
        Number(
          document
            .querySelector('[data-testid="metric-completed"]')
            ?.textContent.replace(/[^\d]/g, ""),
        ) === expected,
      expected.metrics.completed,
    );
    assert.equal(
      expected.metrics.entered,
      expected.metrics.completed + expected.metrics.wip,
    );
    assert.match(
      await page.locator(".conservation").innerText(),
      new RegExp(
        `${expected.metrics.entered} 进入 = ${expected.metrics.completed} 完成 \\+ ${expected.metrics.wip} 在制`,
      ),
    );
    report.simulation = {
      template: "sorting",
      duration: expected.time,
      metrics: expected.metrics,
    };
    await screenshot("04-simulation-result");
  });
  await check("BOM金额、税费设置、CSV及CPQ文件导出", async () => {
    await nav("quote");
    await number("quote-freight", 1260);
    await number("quote-installation", 2370);
    await number("quote-discount", 5);
    const project = await draftWhere(
      (p) =>
        p.quote.freight === 126000 &&
        p.quote.installation === 237000 &&
        p.quote.discountRate === 0.05,
    );
    const expected = calculateQuote(project);
    assert.equal(
      await page.getByTestId("quote-total").innerText(),
      money(expected.totalMinor),
    );
    const csv = await download(
      () => page.getByTestId("export-csv").click(),
      "quote.csv",
    );
    assert.match(csv, /DEMO/);
    assert.match(csv, /人民币分/);
    assert.match(csv, /126000/);
    const cpq = JSON.parse(
      await download(() => page.getByTestId("export-cpq").click(), "cpq.json"),
    );
    assert.equal(cpq.schemaVersion, "studio-cpq-request/1");
    assert.equal(cpq.integration.sentToProduction, false);
    assert.equal(cpq.devices.length, project.nodes.length);
    assert.equal(cpq.budget.totalMinor, expected.totalMinor);
    assert.equal(reconcileCpqRequest(cpq, DEFAULT_CATALOG).budget.totalMinor, expected.totalMinor);
    await screenshot("05-quote-desktop");
    await nav("projects");
    exportedProject = JSON.parse(
      await download(
        () => page.getByTestId("export-project").click(),
        "project.json",
      ),
    );
    assert.deepEqual(
      validateProject(exportedProject),
      validateProject(project),
    );
  });
  await check("首次管理员、保存项目、刷新恢复和版本递增", async () => {
    await page.getByTestId("account-button").click();
    await page.getByTestId("account-name").fill("test-admin");
    await page
      .getByTestId("account-password")
      .fill("Browser-test-password-2026");
    await page
      .getByTestId("account-confirm-password")
      .fill("Browser-test-password-2026");
    await page.getByTestId("account-submit").click();
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    await page.getByTestId("save-project").click();
    savedProject = await draftWhere((p) => p.version === 1);
    await page.reload({ waitUntil: "networkidle" });
    assert.equal((await readDraft()).id, savedProject.id);
    await page.getByTestId("save-project").click();
    savedProject = await draftWhere((p) => p.version === 2);
    await nav("projects");
    await page.getByTestId(`load-project-${savedProject.id}`).click();
    if (await page.getByTestId("confirm-action").isVisible())
      await page.getByTestId("confirm-action").click();
    await page.getByTestId("planner-page").waitFor();
    assert.equal((await readDraft()).version, 2);
  });
  await check("冻结报价、导入缺价目录、历史快照保持原值", async () => {
    await nav("quote");
    const totalBefore = await page.getByTestId("quote-total").innerText();
    await page.getByTestId("freeze-quote").click();
    await page.getByRole("dialog", { name: "已冻结的报价快照" }).waitFor();
    assert.equal(
      await page.getByRole("dialog").getByTestId("quote-total").innerText(),
      totalBefore,
    );
    await closeDialog();
    const catalog = structuredClone(DEFAULT_CATALOG);
    catalog.version += "-browser-missing";
    catalog.products.find((item) => item.type === "belt").pricing.baseMinor =
      null;
    await page
      .getByTestId("catalog-import-input")
      .setInputFiles({
        name: "catalog.json",
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify(catalog)),
      });
    await page.getByTestId("confirm-catalog-import").click();
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    await page.waitForFunction(
      () =>
        document.querySelector('[data-testid="quote-total"]')?.textContent ===
        "待核价",
    );
    assert.match(await page.locator(".pending-notice").innerText(), /待核价/);
    await nav("projects");
    await page
      .getByRole("button", { name: "查看", exact: false })
      .last()
      .click();
    await page.getByRole("dialog", { name: "已冻结的报价快照" }).waitFor();
    assert.equal(
      await page.getByRole("dialog").getByTestId("quote-total").innerText(),
      totalBefore,
    );
    await closeDialog();
    await screenshot("06-project-library");
  });
  await check("项目JSON重新导入并保留完整布局", async () => {
    await page
      .getByTestId("project-import-input")
      .setInputFiles({
        name: "project.json",
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify(exportedProject)),
      });
    const confirm = page.getByTestId("confirm-action");
    try {
      await confirm.waitFor({ state: "visible", timeout: 800 });
      await confirm.click();
    } catch (error) {
      if (!error.message.includes("Timeout")) throw error;
    }
    await page.getByTestId("planner-page").waitFor();
    const current = await draftWhere(
      (p, id) => p.id === id && p.version === 0,
      exportedProject.id,
    );
    assert.deepEqual(current.nodes, exportedProject.nodes);
    assert.deepEqual(current.connections, exportedProject.connections);
  });
  await check("390与320窄屏无整页横向溢出，导航可用", async () => {
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await page.getByRole("button", { name: "打开导航菜单" }).click();
      await page.getByTestId("nav-catalog").click();
      await page.getByTestId("catalog-page").waitFor();
      await page.waitForFunction(
        () =>
          document.querySelector(".main-nav").getBoundingClientRect().right <=
          1,
      );
      const dimensions = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        width: innerWidth,
      }));
      assert.ok(
        dimensions.scroll <= dimensions.width + 1,
        `宽度${width}发生横向溢出：${JSON.stringify(dimensions)}`,
      );
      await screenshot(`07-catalog-mobile-${width}`);
      await page.getByRole("button", { name: "打开导航菜单" }).click();
      await page.getByTestId("nav-planner").click();
      await page.getByTestId("planner-page").waitFor();
      await page.waitForFunction(
        () =>
          document.querySelector(".main-nav").getBoundingClientRect().right <=
          1,
      );
      const planner = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        width: innerWidth,
      }));
      assert.ok(
        planner.scroll <= planner.width + 1,
        `设计页${width}溢出：${JSON.stringify(planner)}`,
      );
      await screenshot(`08-planner-mobile-${width}`);
    }
    await page.setViewportSize({ width: 1536, height: 960 });
  });
  await check("无WebGL降级提示与项目界面可用", async () => {
    const fallbackContext = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      locale: "zh-CN",
    });
    await fallbackContext.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        if (String(type).includes("webgl")) return null;
        return original.call(this, type, ...args);
      };
    });
    const fallback = await fallbackContext.newPage();
    await fallback.goto(base, { waitUntil: "networkidle" });
    await fallback.getByTestId("planner-page").waitFor();
    await fallback.getByTestId("scene-fallback").waitFor();
    await fallback.getByTestId("open-series").click();
    await fallback.getByText("默认机型图",{exact:true}).waitFor();
    await fallback.getByRole("button",{name:"取消",exact:true}).click();
    await fallback.getByTestId("nav-quote").click();
    await fallback.getByTestId("quote-page").waitFor();
    await screenshot("09-webgl-fallback", fallback);
    await fallback.getByTestId("nav-simulation").click();
    await fallback.getByTestId("flow-diagram").waitFor();
    await fallback.getByTestId("simulation-play").click();
    await fallback.waitForFunction(()=>Number(document.querySelector('[data-testid="flow-diagram"]')?.dataset.parcelCount)>0);
    await screenshot("10-canvas-fallback",fallback);
    await fallbackContext.close();
  });
  if (process.env.LISEN_SITE_ROOT) await check("产品站实页跳转、工作区草稿保护与返回链接", async () => {
    const directory = resolve(process.env.LISEN_SITE_ROOT);
    const hub = "http://127.0.0.1:8096";
    const original = await readDraft();
    const site = await context.newPage();
    const errors = [];
    site.on("pageerror", error => errors.push(error.message));
    // Serve only static page resources in this test context, without opening a site port.
    await site.route("**/*", async route => {
      const url = new URL(route.request().url());
      const file = resolve(directory, "." + decodeURIComponent(url.pathname));
      if (url.origin !== hub || !file.startsWith(directory+sep) ||
          !/^[.](html|css|js|svg|webp|png|jpg|woff2?|ico)$/.test(extname(file)))
        return route.abort();
      await route.fulfill({path:file});
    });
    await site.goto(hub+"/conveying.html?studio="+encodeURIComponent(base));
    const link = site.locator('[data-studio-link="view=simulation&template=sorting"]').first();
    assert.ok((await link.getAttribute("href")).startsWith(base+"?"));
    const [child] = await Promise.all([context.waitForEvent("page"),link.click()]);
    child.on("pageerror", error => errors.push(error.message));
    await child.getByTestId("simulation-page").waitFor();
    await child.waitForFunction((key) => JSON.parse(localStorage.getItem(key))?.project.nodes.length === 8,
      "lisen-conveyor-studio:draft:v1" + (basePath === "/" ? "" : ":"+basePath) + ":template:sorting");
    assert.deepEqual(await readDraft(), original);
    assert.equal(await child.locator(".nav-hub-link").getAttribute("href"),hub+"/conveying.html");
    assert.deepEqual(errors,[]);
    await child.close();
    await site.close();
  });
  await check("浏览器无未处理异常或控制台错误", async () =>
    assert.deepEqual(report.errors, []),
  );
  }
  report.status = "PASS";
} catch (error) {
  report.status = "FAIL";
  report.failure = error.stack;
  await screenshot("failure").catch(() => {});
  process.exitCode = 1;
  console.error(error.stack);
} finally {
  report.finishedAt = new Date().toISOString();
  await writeFile(
    join(output, "result.json"),
    JSON.stringify(report, null, 2) + "\n",
  );
  await browser.close();
  await app.close();
  await rm(temporary, { recursive: true, force: true });
  console.log(
    JSON.stringify({
      status: report.status,
      checks: report.checks.length,
      output,
      browser: report.browser,
      errors: report.errors.length,
    }),
  );
}
