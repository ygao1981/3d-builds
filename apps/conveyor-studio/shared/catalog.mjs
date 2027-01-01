/** Conveyor Studio catalog. Dimensions and prices below are synthetic demo data. */
const coreBounds = {
  length: { min: 0.6, max: 20, step: 0.1 },
  width: { min: 0.4, max: 2, step: 0.05 },
  height: { min: 0.3, max: 2.5, step: 0.05 },
  speed: { min: 0.05, max: 3, step: 0.05 },
  capacity: { min: 1, max: 200, step: 1 },
};

function product(
  type,
  name,
  subtitle,
  description,
  category,
  defaults,
  extra = {},
) {
  return {
    type,
    name,
    subtitle,
    description,
    category,
    sku: `DEMO-${type.toUpperCase()}`,
    features: [],
    defaults: {
      length: 3,
      width: 0.8,
      height: 0.8,
      speed: 0.6,
      capacity: 20,
      ...defaults,
    },
    bounds: structuredClone(coreBounds),
    maxLoadKg: 50,
    pricing: { basis: "meter", baseMinor: 180000, perMeterMinor: 120000 },
    ...extra,
  };
}

const catalog = {
  schemaVersion: 1,
  version: "demo-2026.12.30-1",
  status: "demo",
  currency: "CNY",
  approvedBy: null,
  approvedAt: null,
  source:
    "输送系统设计台自建演示目录，2026-12-30；参数和价格为软件验证假设，尚未经过机械或商务核准。",
  products: [
    product(
      "belt",
      "皮带输送机",
      "平稳输送 · 纸箱与周转箱",
      "连续承载面适合箱体与包装货物。修改长度、带宽和速度，规划直线输送段。",
      "连续输送",
      {},
      {
        features: ["连续承载面", "直线输送", "速度可调"],
      },
    ),
    product(
      "roller",
      "动力辊筒输送机",
      "模块组合 · 箱体与托盘",
      "辊筒模块适合底部平整货物。承载能力与辊距需按实际货物及机械选型复核。",
      "连续输送",
      { speed: 0.5 },
      {
        maxLoadKg: 1000,
        features: ["模块组合", "平底货物", "托盘方案"],
        pricing: { basis: "meter", baseMinor: 220000, perMeterMinor: 160000 },
      },
    ),
    product(
      "curve",
      "90°转弯输送机",
      "转向连接 · 紧凑布局",
      "固定左转90°的中心线路径。长度参数表示中心线半径，可整体旋转适配布局。",
      "转向连接",
      { length: 1.5, capacity: 10 },
      {
        features: ["90°转弯", "连续中心线", "布局方向可旋转"],
        bounds: {
          ...structuredClone(coreBounds),
          length: { min: 0.6, max: 6, step: 0.1 },
        },
        pricing: { basis: "unit", baseMinor: 1280000, perMeterMinor: null },
      },
    ),
    product(
      "merge",
      "合流输送机",
      "双路汇入 · 入口互锁",
      "两条输入路线汇入一条输出路线。仿真以单件互锁单元串行通过合流冲突区。",
      "路由控制",
      { length: 2, capacity: 1 },
      {
        features: ["双路输入", "先进先出仲裁", "冲突区互锁"],
        bounds: {
          ...structuredClone(coreBounds),
          capacity: { min: 1, max: 1, step: 1 },
        },
        pricing: { basis: "unit", baseMinor: 1680000, perMeterMinor: null },
      },
    ),
    product(
      "diverter",
      "分流输送机",
      "双路分配 · 可复现路由",
      "一条输入路线连接直行和侧向输出。首版按固定随机种子等概率分流，并保留堵塞路线。",
      "路由控制",
      { length: 2, capacity: 1 },
      {
        features: ["直行与侧向输出", "固定种子复现", "堵塞保留货物"],
        bounds: {
          ...structuredClone(coreBounds),
          capacity: { min: 1, max: 1, step: 1 },
        },
        pricing: { basis: "unit", baseMinor: 1980000, perMeterMinor: null },
      },
    ),
    product(
      "lift",
      "垂直提升单元",
      "跨层输送 · 单件节拍",
      "入口和出口存在高度差，以单件互锁和服务时间估计跨层流转。路径是方案级运动示意。",
      "垂直输送",
      {
        length: 2,
        width: 1.4,
        speed: 0.3,
        capacity: 1,
        liftHeight: 1.8,
        serviceSeconds: 4,
      },
      {
        maxLoadKg: 1000,
        features: ["高度差可调", "单件互锁", "服务时间可调"],
        bounds: {
          ...structuredClone(coreBounds),
          capacity: { min: 1, max: 1, step: 1 },
          liftHeight: { min: 0.3, max: 6, step: 0.1 },
          serviceSeconds: { min: 0, max: 120, step: 0.1 },
        },
        pricing: { basis: "unit", baseMinor: 9800000, perMeterMinor: null },
      },
    ),
    product(
      "scanner",
      "扫码检测单元",
      "信息采集 · 处理节拍",
      "输送线上预留扫码和检测工位。服务时间可模拟检测等待，不自动判断识读率或接入真实控制设备。",
      "检测识别",
      { length: 2, capacity: 1, serviceSeconds: 0.5 },
      {
        features: ["检测工位", "服务时间可调", "单件通过"],
        bounds: {
          ...structuredClone(coreBounds),
          capacity: { min: 1, max: 1, step: 1 },
          serviceSeconds: { min: 0, max: 60, step: 0.1 },
        },
        pricing: { basis: "unit", baseMinor: 2580000, perMeterMinor: null },
      },
    ),
    product(
      "buffer",
      "积放缓冲输送机",
      "有限缓冲 · 背压排队",
      "在有限长度内积放货物。有效容量取配置容量与货物长度、间距允许容量的较小值。",
      "积放缓冲",
      { length: 4, capacity: 8, speed: 0.5 },
      {
        features: ["有限容量", "间距约束", "堵塞向上游传递"],
        pricing: { basis: "meter", baseMinor: 280000, perMeterMinor: 180000 },
      },
    ),
  ],
};

const TYPES = Object.freeze([
  "belt",
  "roller",
  "curve",
  "merge",
  "diverter",
  "lift",
  "scanner",
  "buffer",
]);
export const rollerBounds = deepFreeze({
  rollerPitch: { min:0.05, max:0.25, step:0.001 },
  rollerDiameter: { min:0.03, max:0.1, step:0.001 },
});

export const optionalBounds = deepFreeze({
  lift: { liftMode: {min:-4,max:4,step:1} },
  roller: rollerBounds,
  merge: { branchAngle: { min:-Math.PI/4, max:Math.PI/4, step:Math.PI/12 } },
  diverter: { branchAngle: { min:-Math.PI/4, max:Math.PI/4, step:Math.PI/12 } },
  belt: {
    rise: { min:-2, max:6, step:0.01 },
    landing: { min:0.15, max:5, step:0.01 },
  },
  curve: { turnAngle: { min:-Math.PI/2, max:Math.PI/2, step:Math.PI/180 } },
});

export function parameterLimits(product, params) {
  const extra = optionalBounds[product.type];
  return extra && Object.keys(extra).some((key) => Object.hasOwn(params ?? {}, key))
    ? { ...product.bounds, ...extra } : product.bounds;
}

export function checkDimensions(params, assetId) {
  if(params.liftMode!==undefined && (!Number.isInteger(params.liftMode)||!params.liftMode||
    !["studio.lsl","studio.lsw"].includes(assetId)||(assetId==="studio.lsl"&&Math.abs(params.liftMode)>2)))
    fail("请为所选提升机选择有效进出方向");
  if (params.branchAngle !== undefined) {
    if (!["studio.rssa","studio.brca"].includes(assetId) ||
        ![30,45].some(deg=>Math.abs(Math.abs(params.branchAngle)*180/Math.PI-deg)<1e-6))
      fail("斜口合流与摆轮分拣支持正负 30° 或 45°");
    if(params.length/2*Math.abs(Math.tan(params.branchAngle)) < params.width+0.1-1e-8)
      fail("斜接端间距不足，请增加组合长度或选择 45°");
  }
  if (params.turnAngle !== undefined && Math.abs(params.turnAngle) < Math.PI / 12)
    fail("弯道角度绝对值不得低于 15 度");
  if (params.rise !== undefined) {
    if (assetId && !["studio.belt","studio.sbcb"].includes(assetId)) fail("坡段仅支持通用皮带模型");
    const span = params.length - 2 * params.landing;
    if (span <= 0 || Math.abs(params.rise) > span * Math.tan(Math.PI / 6) ||
        params.height + params.rise < 0.3)
      fail("请检查水平段长度、出口高度和坡度，规划坡度上限为 30 度");
  }
  if (params.rollerPitch === undefined) return;
  if (params.rollerDiameter + 0.002 > params.rollerPitch + 1e-9)
    fail("辊距需至少比辊筒直径大 2 毫米");
  const count = params.length / params.rollerPitch;
  if (["studio.mrca","studio.srca"].includes(assetId)) {
    const width = params.width / (assetId==="studio.mrca"?2:1);
    const skew = 7*Math.PI/180;
    const run = params.length - params.rollerDiameter - width*Math.tan(skew) - 0.01;
    if (Math.min(params.rollerPitch, run/(count-1))*Math.cos(skew)<params.rollerDiameter+0.002)
      fail("斜辊端部空间不足，请增加辊距或缩小辊径");
  }
  if (Math.abs(count - Math.round(count)) > 1e-7)
    fail("定距辊道总长应为辊距的整数倍");
}

const PARAMS = new Set([
  ...Object.values(optionalBounds).flatMap(Object.keys),
  "length",
  "width",
  "height",
  "speed",
  "capacity",
  "liftHeight",
  "serviceSeconds",
]);
const MAX_MINOR = 1_000_000_000_000;

function fail(message) {
  const error = new Error(message);
  error.code = "INVALID_CATALOG";
  throw error;
}
function record(value, keys, label) {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(value))
  )
    fail(`${label}必须是普通对象`);
  for (const key of Reflect.ownKeys(value)) {
    if (
      typeof key !== "string" ||
      !keys.includes(key) ||
      !("value" in Object.getOwnPropertyDescriptor(value, key))
    )
      fail(`${label}含不支持的字段：${String(key)}`);
  }
  return value;
}
function textValue(value, label, max = 1000, allowEmpty = false) {
  if (
    typeof value !== "string" ||
    value.length > max ||
    (!allowEmpty && !value.trim()) ||
    /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)
  )
    fail(`${label}格式无效`);
  return value;
}
function number(value, label, min, max, integer = false) {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < min ||
    value > max ||
    (integer && !Number.isSafeInteger(value))
  )
    fail(`${label}必须为${min}至${max}之间的${integer ? "整数" : "数值"}`);
  return Object.is(value, -0) ? 0 : value;
}
function array(value, label, max) {
  if (!Array.isArray(value) || value.length > max)
    fail(`${label}必须为最多${max}项的数组`);
  if (Reflect.ownKeys(value).length !== value.length + 1)
    fail(`${label}必须为连续的纯JSON数组`);
  for (let index = 0; index < value.length; index += 1) {
    const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
    if (!descriptor || !("value" in descriptor))
      fail(`${label}必须为连续的纯JSON数组`);
  }
  return value;
}
function iso(value, label) {
  textValue(value, label, 40);
  if (
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value) ||
    !Number.isFinite(Date.parse(value))
  )
    fail(`${label}必须为UTC ISO时间`);
  const normalized = new Date(value).toISOString();
  if (normalized.slice(0, 19) !== value.slice(0, 19))
    fail(`${label}不是有效的日历时间`);
  return normalized;
}
function deepFreeze(value) {
  if (value && typeof value === "object") {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

/** Validate all catalog fields without coercion. Returns detached, plain JSON. */
export function validateCatalog(input) {
  record(
    input,
    [
      "schemaVersion",
      "version",
      "status",
      "currency",
      "approvedBy",
      "approvedAt",
      "source",
      "products",
    ],
    "目录",
  );
  if (input.schemaVersion !== 1) fail("不支持的目录版本");
  if (!["demo", "approved"].includes(input.status))
    fail("目录状态只能是demo或approved");
  if (input.currency !== "CNY") fail("目录币种必须为CNY");
  const approvedBy =
    input.approvedBy === null
      ? null
      : textValue(input.approvedBy, "核准人", 120);
  const approvedAt =
    input.approvedAt === null ? null : iso(input.approvedAt, "核准时间");
  if (input.status === "approved" && (!approvedBy || !approvedAt))
    fail("正式目录必须提供核准人与核准时间");
  if (input.status === "demo" && (approvedBy !== null || approvedAt !== null))
    fail("演示目录不能带有正式核准记录");
  array(input.products, "目录设备列表", TYPES.length);
  if (input.products.length !== TYPES.length)
    fail("目录必须包含且仅包含八类设备");
  const seen = new Set();
  const skus = new Set();
  const products = input.products.map((item, index) => {
    const label = `设备目录第${index + 1}项`;
    record(
      item,
      [
        "type",
        "name",
        "subtitle",
        "description",
        "category",
        "sku",
        "features",
        "defaults",
        "bounds",
        "maxLoadKg",
        "pricing",
        "assetId",
      ],
      label,
    );
    if (!TYPES.includes(item.type) || seen.has(item.type))
      fail(`${label}的设备类型无效或重复`);
    seen.add(item.type);
    const sku = textValue(item.sku, `${label}型号`, 100);
    if (skus.has(sku)) fail("目录型号不得重复");
    skus.add(sku);
    array(item.features, `${label}特点`, 20);
    record(item.defaults, [...PARAMS], `${label}默认参数`);
    record(item.bounds, [...PARAMS], `${label}参数范围`);
    const engineProduct = catalog.products.find(
      (entry) => entry.type === item.type,
    );
    const limits = parameterLimits(engineProduct, item.defaults);
    const supportedKeys = Object.keys(limits).sort();
    if (
      JSON.stringify(Object.keys(item.defaults).sort()) !==
        JSON.stringify(supportedKeys) ||
      JSON.stringify(Object.keys(item.bounds).sort()) !==
        JSON.stringify(supportedKeys)
    )
      fail(`${label}参数必须完整匹配该设备类型支持的参数集合`);
    const mandatory = ["length", "width", "height", "speed"];
    for (const key of mandatory)
      if (!(key in item.defaults) || !(key in item.bounds))
        fail(`${label}缺少${key}参数`);
    if (item.type === "lift" && !("liftHeight" in item.defaults))
      fail("提升单元缺少提升高度");
    if (
      item.type !== "lift" &&
      ("liftHeight" in item.defaults || "liftHeight" in item.bounds)
    )
      fail("只有提升单元可以设置提升高度");
    const defaults = {};
    const bounds = {};
    if (Object.keys(item.defaults).length !== Object.keys(item.bounds).length)
      fail(`${label}默认参数与范围必须对应`);
    for (const key of Object.keys(item.defaults)) {
      if (!item.bounds[key]) fail(`${label}缺少${key}范围`);
      const range = record(
        item.bounds[key],
        ["min", "max", "step"],
        `${label}.${key}`,
      );
      const integer = key === "capacity";
      const lower = limits[key].min;
      const min = number(
        range.min,
        `${label}.${key}.min`,
        lower,
        10000,
        integer,
      );
      const max = number(range.max, `${label}.${key}.max`, min, 10000, integer);
      const step = number(
        range.step,
        `${label}.${key}.step`,
        0.000001,
        Math.max(max, 1),
        integer,
      );
      const hardRange = limits[key];
      if (min < hardRange.min || max > hardRange.max)
        fail(
          `${label}.${key}超出引擎支持范围${hardRange.min}至${hardRange.max}；业务目录只能收紧范围`,
        );
      bounds[key] = { min, max, step };
      defaults[key] = number(
        item.defaults[key],
        `${label}.${key}`,
        min,
        max,
        integer,
      );
    }
    checkDimensions(defaults, item.assetId);
    record(
      item.pricing,
      ["basis", "baseMinor", "perMeterMinor"],
      `${label}定价`,
    );
    if (!["unit", "meter"].includes(item.pricing.basis))
      fail(`${label}定价单位无效`);
    const minor = (value, key) =>
      value === null
        ? null
        : number(value, `${label}.${key}`, 0, MAX_MINOR, true);
    const pricing = {
      basis: item.pricing.basis,
      baseMinor: minor(item.pricing.baseMinor, "baseMinor"),
      perMeterMinor: minor(item.pricing.perMeterMinor, "perMeterMinor"),
    };
    if (pricing.basis === "unit" && pricing.perMeterMinor !== null)
      fail(`${label}按台定价时perMeterMinor必须为null`);
    const result = {
      type: item.type,
      name: textValue(item.name, `${label}名称`, 100),
      subtitle: textValue(item.subtitle, `${label}简介`, 200),
      description: textValue(item.description, `${label}说明`, 3000),
      category: textValue(item.category, `${label}分类`, 100),
      sku,
      features: item.features.map((feature) =>
        textValue(feature, `${label}特点`, 200),
      ),
      defaults,
      bounds,
      maxLoadKg: number(item.maxLoadKg, `${label}载荷`, 0.001, 100000),
      pricing,
    };
    if (item.assetId !== undefined)
      result.assetId = textValue(item.assetId, `${label}资源ID`, 150);
    return result;
  });
  return {
    schemaVersion: 1,
    version: textValue(input.version, "目录版本", 120),
    status: input.status,
    currency: "CNY",
    approvedBy,
    approvedAt,
    source: textValue(input.source, "目录来源", 3000),
    products,
  };
}

export const DEFAULT_CATALOG = deepFreeze(validateCatalog(catalog));
export const PRODUCTS = DEFAULT_CATALOG.products;

export function getProduct(type, catalogInput = DEFAULT_CATALOG) {
  const result = catalogInput.products.find((item) => item.type === type);
  if (!result) {
    const error = new Error(`未知设备类型：${String(type)}`);
    error.code = "UNKNOWN_PRODUCT";
    throw error;
  }
  return result;
}
