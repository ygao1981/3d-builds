import { assetFor } from "./assets.mjs";
import { DEFAULT_CATALOG, getProduct, validateCatalog } from "./catalog.mjs";
import { pathFor, pathLength, validateProject } from "./project.mjs";

const MAX_SAFE = BigInt(Number.MAX_SAFE_INTEGER);
let serial = 0;
function fail(message) {
  const error = new Error(message);
  error.code = "INVALID_QUOTE";
  throw error;
}
function safeInteger(value, label) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0)
    fail(`${label}必须为非负整数分`);
  return value;
}
function safeBigInt(value, label) {
  if (value < 0n || value > MAX_SAFE) fail(`${label}超过安全金额上限`);
  return Number(value);
}
// Convert the exact decimal spelling of a finite input into a rational. BigInt
// multiplication and half-up rounding avoid repeated binary floating money math.
function fraction(value) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0)
    fail("计算参数必须是非负有限数");
  const [coefficient, exponentText = "0"] = value
    .toString()
    .toLowerCase()
    .split("e");
  const pieces = coefficient.split(".");
  const places = (pieces[1]?.length ?? 0) - Number(exponentText);
  const numerator = BigInt(pieces.join(""));
  return places >= 0
    ? [numerator, 10n ** BigInt(places)]
    : [numerator * 10n ** BigInt(-places), 1n];
}
function multiplyMinor(minor, factor, label) {
  safeInteger(minor, label);
  const [numerator, denominator] = fraction(factor);
  return safeBigInt(
    (BigInt(minor) * numerator * 2n + denominator) / (denominator * 2n),
    label,
  );
}
function sumMinor(values, label) {
  return safeBigInt(
    values.reduce((sum, value) => sum + BigInt(safeInteger(value, label)), 0n),
    label,
  );
}
function id() {
  return `quote_${globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}_${(++serial).toString(36)}`}`;
}
function normalizeCatalog(input) {
  return input === DEFAULT_CATALOG ? input : validateCatalog(input);
}

/** One line per exact equipment configuration, preserving unlike dimensions. */
export function buildBOM(projectInput, catalogInput = DEFAULT_CATALOG) {
  const project = validateProject(projectInput);
  const catalog = normalizeCatalog(catalogInput);
  const groups = new Map();
  for (const node of project.nodes) {
    const product = getProduct(node.type, catalog);
    const configuration = Object.fromEntries(
      Object.entries(node.params).sort(([a], [b]) => a.localeCompare(b)),
    );
    const asset = assetFor(node);
    const assetId = node.assetId ?? "studio." + node.type;
    const mismatch = assetId !== (product.assetId ?? "studio." + node.type);
    const key = JSON.stringify([product.sku, product.type, assetId, configuration]);
    let line = groups.get(key);
    if (!line) {
      const { basis, baseMinor, perMeterMinor } = product.pricing;
      const pending =
        mismatch ||
        Object.keys(node.params).some((key) => !product.bounds[key]) ||
        Object.entries(product.bounds).some(([key, range]) =>
          node.params[key] === undefined || node.params[key] < range.min || node.params[key] > range.max) ||
        baseMinor === null || (basis === "meter" && perMeterMinor === null);
      const unitMinor = pending
        ? null
        : basis === "unit"
          ? baseMinor
          : sumMinor(
              [
                baseMinor,
                multiplyMinor(
                  perMeterMinor,
                  node.params.length,
                  "每台长度费用",
                ),
              ],
              "设备单价",
            );
      line = {
        assetId,
        sku: mismatch ? assetId : product.sku,
        type: node.type,
        name: mismatch && asset.name ? asset.name : product.name,
        nodeIds: [],
        quantity: 0,
        lengthM: 0,
        transportLengthM: 0,
        unitMinor,
        totalMinor: pending ? null : 0,
        pricingBasis: basis,
        pending,
        configuration,
      };
      groups.set(key, line);
    }
    line.nodeIds.push(node.id);
    line.quantity += 1;
    line.lengthM = Number((line.quantity * node.params.length).toFixed(9));
    line.transportLengthM += pathLength(pathFor(node));
    if (!line.pending)
      line.totalMinor = safeBigInt(
        BigInt(line.unitMinor) * BigInt(line.quantity),
        "BOM行金额",
      );
  }
  return [...groups.values()].map((line) => ({
    ...line,
    transportLengthM: Number(line.transportLengthM.toFixed(6)),
  }));
}

export function calculateQuote(
  projectInput,
  catalogInput = DEFAULT_CATALOG,
  options = {},
) {
  const project = validateProject(projectInput);
  const catalog = normalizeCatalog(catalogInput);
  const lines = buildBOM(project, catalog);
  const knownSubtotalMinor = sumMinor(
    lines.filter((line) => !line.pending).map((line) => line.totalMinor),
    "已知设备小计",
  );
  const discountMinor = multiplyMinor(
    knownSubtotalMinor,
    project.quote.discountRate,
    "设备折扣",
  );
  const freightMinor = project.quote.freight;
  const installationMinor = project.quote.installation;
  const taxableMinor = sumMinor(
    [knownSubtotalMinor - discountMinor, freightMinor, installationMinor],
    "税前金额",
  );
  const taxMinor = multiplyMinor(taxableMinor, project.quote.taxRate, "税额");
  const pendingCount = lines.filter((line) => line.pending).length;
  const quoteId = options.id ?? id();
  if (typeof quoteId !== "string" || !/^[A-Za-z0-9_-]{1,80}$/.test(quoteId))
    fail("报价ID格式无效");
  const issuedAt = options.issuedAt ?? new Date().toISOString();
  if (
    typeof issuedAt !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(issuedAt) ||
    !Number.isFinite(Date.parse(issuedAt))
  )
    fail("报价时间必须为UTC ISO时间");
  if (new Date(issuedAt).toISOString().slice(0, 19) !== issuedAt.slice(0, 19))
    fail("报价时间不是有效的日历时间");
  const demo = catalog.status !== "approved";
  const notes = [
    "金额单位为人民币分；设备单价和金额逐项四舍五入至分。折扣仅作用于设备小计，税基包含折后设备、运费和安装费。",
    "按米计价规则：每台基础价 + 每米价 × 设备长度参数；不同参数配置独立列项。转弯设备长度参数为中心线半径。",
    "方案预算不包含目录未列明的电控、工程设计、配套土建及其他商业条件；正式范围需商务确认。",
  ];
  if (demo)
    notes.unshift("演示报价：参数与价格未经过商业核准，不可作为正式销售承诺。");
  if (pendingCount)
    notes.unshift(
      `有${pendingCount}项待核价，完整总价不可用；折扣和税额仅按已知部分试算。`,
    );
  return {
    id: quoteId,
    issuedAt: new Date(issuedAt).toISOString(),
    catalogVersion: catalog.version,
    catalogStatus: catalog.status,
    catalogSource: catalog.source,
    approvedBy: catalog.approvedBy,
    approvedAt: catalog.approvedAt,
    demo,
    currency: "CNY",
    projectId: project.id,
    projectName: project.name,
    projectVersion: project.version,
    projectSnapshot: project,
    lines,
    knownSubtotalMinor,
    discountMinor,
    taxMinor,
    freightMinor,
    installationMinor,
    totalMinor: pendingCount
      ? null
      : sumMinor([taxableMinor, taxMinor], "含税总价"),
    pendingCount,
    status: pendingCount ? "INCOMPLETE" : demo ? "DEMO" : "READY",
    notes,
  };
}

export function money(minor) {
  if (minor === null || minor === undefined) return "待核价";
  if (typeof minor !== "number" || !Number.isSafeInteger(minor))
    fail("显示金额必须是安全整数分");
  const sign = minor < 0 ? "-" : "";
  const value = BigInt(Math.abs(minor));
  return `${sign}¥${(value / 100n).toLocaleString("zh-CN")}.${String(value % 100n).padStart(2, "0")}`;
}

function csvCell(value) {
  let text = value === null || value === undefined ? "待核价" : String(value);
  // Treat leading whitespace, line breaks and spreadsheet expression prefixes as
  // untrusted text, including customer-controlled names and imported SKUs.
  if (/^[\s\uFEFF]*[=+\-@]/.test(text) || /^[\t\r\n]/.test(text))
    text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

export function quoteToCsv(quote) {
  if (!quote || !Array.isArray(quote.lines)) fail("报价内容无效");
  const rows = [
    ["输送系统方案预算", quote.projectName],
    ["报价编号", quote.id],
    ["状态", quote.status],
    ["演示报价", quote.demo ? "是" : "否"],
    ["目录版本", quote.catalogVersion],
    ["目录来源", quote.catalogSource ?? "未提供"],
    ["报价时间", quote.issuedAt],
    ["币种", "CNY"],
    [
      "型号",
      "设备名称",
      "数量(台)",
      "长度参数合计(m)",
      "计价方式",
      "单台金额(分)",
      "行金额(分)",
      "核价状态",
    ],
    ...quote.lines.map((line) => [
      line.sku,
      line.name,
      line.quantity,
      line.lengthM,
      line.pricingBasis === "meter" ? "基础价+长度价" : "按台",
      line.unitMinor,
      line.totalMinor,
      line.pending ? "待核价" : quote.demo ? "演示价" : "已核价",
    ]),
    [],
    ["已知设备小计(分)", quote.knownSubtotalMinor],
    ["设备折扣(分)", quote.discountMinor],
    ["运费(分)", quote.freightMinor],
    ["安装费(分)", quote.installationMinor],
    ["税额(分)", quote.taxMinor],
    ["含税总价(分)", quote.totalMinor],
    ["待核价条目", quote.pendingCount],
    ...quote.notes.map((note) => ["说明", note]),
  ];
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
}

export function projectToCpqRequest(projectInput, quote) {
  const project = validateProject(projectInput);
  if (!quote || quote.projectId !== project.id || !Array.isArray(quote.lines))
    fail("CPQ导出需要同一项目的报价");
  if (
    !quote.projectSnapshot ||
    JSON.stringify(project) !==
      JSON.stringify(validateProject(quote.projectSnapshot))
  )
    fail("方案或报价设置已变化，请重新计算报价后导出");
  // A saved quote for an older edit must not silently price the newer geometry.
  const expectedNodes = new Set(project.nodes.map((node) => node.id));
  const quotedNodes = quote.lines.flatMap((line) => line.nodeIds ?? []);
  if (
    quotedNodes.length !== expectedNodes.size ||
    quotedNodes.some((nodeId) => !expectedNodes.has(nodeId)) ||
    new Set(quotedNodes).size !== quotedNodes.length
  )
    fail("报价设备与当前方案不一致，请重新计算报价");
  for (const line of quote.lines)
    for (const nodeId of line.nodeIds) {
      const node = project.nodes.find((item) => item.id === nodeId);
      if (
        line.type !== node.type ||
        (line.assetId ?? "studio." + line.type) !== (node.assetId ?? "studio." + node.type) ||
        !line.configuration ||
        Object.keys(node.params).some(
          (key) => node.params[key] !== line.configuration[key],
        )
      )
        fail("设备参数已变化，请重新计算报价后导出");
    }
  return {
    schemaVersion: "studio-cpq-request/1",
    kind: "requirements-request",
    requestId: `request_${quote.id}`,
    exportedAt: quote.issuedAt,
    project: {
      id: project.id,
      name: project.name,
      customer: project.customer,
      description: project.description,
      version: project.version,
      units: { length: "m", angle: "rad", weight: "kg" },
    },
    devices: project.nodes.map((node) => ({
      id: node.id,
      type: node.type,
      requestedSku: quote.lines.find((line) => line.nodeIds.includes(node.id))
        .sku,
      label: node.label,
      params: { ...node.params },
      position: { ...node.position },
      rotation: node.rotation,
      ...(node.assetId ? { assetId: node.assetId } : {}),
    })),
    connections: project.connections.map((edge) => ({
      id: edge.id,
      from: { ...edge.from },
      to: { ...edge.to },
    })),
    materialFlow: { ...project.simulation },
    // Additive v1 fields allow the receiver to recompute the budget offline.
    floor: { ...project.floor },
    terms: { ...project.quote },
    catalog: {
      version: quote.catalogVersion,
      status: quote.catalogStatus,
      source: quote.catalogSource ?? "",
      approvedBy: quote.approvedBy ?? null,
      approvedAt: quote.approvedAt ?? null,
    },
    budget: {
      quoteId: quote.id,
      currency: "CNY",
      amountUnit: "minor",
      demo: Boolean(quote.demo),
      status: quote.status,
      knownSubtotalMinor: quote.knownSubtotalMinor,
      totalMinor: quote.totalMinor,
      pendingCount: quote.pendingCount,
    },
    requiresCommercialApproval: true,
    integration: {
      mode: "file-exchange",
      target: "CPQ",
      sentToProduction: false,
    },
    notes: [
      "本文件是选型与核价需求，不是CPQ正式报价、订单或机械制造图。",
      "接收端须核对型号映射、工程尺寸、商业价格及审批记录。",
    ],
  };
}

/** Receiver-side reconciliation. A file never grants order or pricing authority. */
export function reconcileCpqRequest(request, catalogInput) {
  const catalog = validateCatalog(catalogInput);
  const source = request?.project;
  if (request?.schemaVersion !== "studio-cpq-request/1" ||
      request.kind !== "requirements-request" ||
      request.integration?.mode !== "file-exchange" ||
      request.integration.sentToProduction !== false ||
      request.requiresCommercialApproval !== true ||
      source?.units?.length !== "m" || source.units.angle !== "rad" ||
      source.units.weight !== "kg" || request.budget?.amountUnit !== "minor" ||
      request.budget.currency !== "CNY" || !Array.isArray(request.devices) ||
      !request.devices.length || request.devices.length > 200)
    fail("CPQ 需求类型、单位或设备数量无效");
  if (!request.terms || !request.floor)
    fail("旧需求缺少费用或场地信息，请从设计台重新导出后再核价");
  if (request.catalog?.version !== catalog.version || request.catalog.status !== catalog.status)
    fail("请使用与需求匹配的目录版本和核准状态");
  const project = validateProject({
    schemaVersion: 1, id: source.id, name: source.name, version: source.version,
    description: source.description, customer: source.customer,
    createdAt: request.exportedAt, updatedAt: request.exportedAt,
    nodes: request.devices.map(({ requestedSku, ...node }) => node),
    connections: request.connections, simulation: request.materialFlow,
    quote: request.terms, floor: request.floor,
  });
  const quoted = calculateQuote(project, catalog, {
    id: request.budget.quoteId, issuedAt: request.exportedAt,
  });
  const expected = projectToCpqRequest(project, quoted);
  if (request.requestId !== expected.requestId ||
      expected.devices.some((d,i) => d.requestedSku !== request.devices[i].requestedSku) ||
      ["catalog","budget"].some((section) => Object.keys(expected[section])
        .some((key) => expected[section][key] !== request[section][key])))
    fail("需求型号、目录来源或预算与重算结果不一致，请重新导出");
  return { requestId: request.requestId, lines: quoted.lines, budget: expected.budget,
    requiresCommercialApproval: true, sentToProduction: false };
}
