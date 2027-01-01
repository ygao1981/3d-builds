import {liftPorts} from "./lift.mjs";
import {seriesFor,seriesProblems} from "./series.mjs";
import { assetFor, chainOffset } from "./assets.mjs";
import { DEFAULT_CATALOG, getProduct, validateCatalog, parameterLimits, checkDimensions } from "./catalog.mjs";

const ID = /^[A-Za-z0-9_-]{1,80}$/;
const TAU = Math.PI * 2;
const POSITION_LIMIT = 1000;
const CONNECT_TOLERANCE = 0.05;
const ANGLE_TOLERANCE = Math.PI / 36;
const SNAP_DISTANCE = 1.5;
let fallbackId = 0;

function fail(message, code = "INVALID_PROJECT") {
  const error = new Error(message);
  error.code = code;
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
  for (const key of Reflect.ownKeys(value))
    if (
      typeof key !== "string" ||
      !keys.includes(key) ||
      !("value" in Object.getOwnPropertyDescriptor(value, key))
    )
      fail(`${label}含不支持的字段：${String(key)}`);
  return value;
}
function array(value, label, limit) {
  if (
    !Array.isArray(value) ||
    value.length > limit ||
    Reflect.ownKeys(value).length !== value.length + 1
  )
    fail(`${label}必须是最多${limit}项的连续数组`);
  for (let index = 0; index < value.length; index += 1) {
    const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
    if (!descriptor || !("value" in descriptor))
      fail(`${label}必须是连续数组，不能包含访问器`);
  }
  return value;
}
function string(value, label, max = 200, allowEmpty = true) {
  if (
    typeof value !== "string" ||
    value.length > max ||
    (!allowEmpty && !value.trim()) ||
    /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)
  )
    fail(`${label}格式无效`);
  return value;
}
function identifier(value, label) {
  if (typeof value !== "string" || !ID.test(value))
    fail(`${label}只能包含字母、数字、短横线和下划线，长度1至80`);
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
function timestamp(value, label) {
  string(value, label, 40, false);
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
function uid(prefix) {
  return `${prefix}_${globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}_${(++fallbackId).toString(36)}_${Math.random().toString(36).slice(2, 10)}`}`;
}
function normalizeAngle(value) {
  return ((((value + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
}
function angleGap(a, b) {
  return Math.abs(normalizeAngle(a - b));
}
function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}
function world(node, x, y, z) {
  const cosine = Math.cos(node.rotation);
  const sine = Math.sin(node.rotation);
  return {
    x: node.position.x + x * cosine - z * sine,
    y: node.position.y + y,
    z: node.position.z + x * sine + z * cosine,
  };
}
function localPorts(node) {
  const { length: l, height: h, width } = node.params;
  if(node.type==="lift"){
    const port=liftPorts(node.params);
    return [
      {id:"in",kind:"input",x:-l/2,y:port.inlet,z:0,direction:Math.PI,width},
      {id:"out",kind:"output",x:port.x,y:port.outlet,z:port.z,direction:port.angle,width},
    ];
  }
  if (node.type === "curve") {
    const angle = node.params.turnAngle ?? Math.PI / 2;
    const dx = l * Math.sin(Math.abs(angle));
    const dz = Math.sign(angle) * l * (1 - Math.cos(angle));
    return [
      {
        id: "in",
        kind: "input",
        x: -dx / 2,
        y: h,
        z: -dz / 2,
        direction: Math.PI,
        width,
      },
      {
        id: "out",
        kind: "output",
        x: dx / 2,
        y: h,
        z: dz / 2,
        direction: angle,
        width,
      },
    ];
  }
  const ports = [
    {
      id: "in",
      kind: "input",
      x: -l / 2,
      y: h,
      z: 0,
      direction: Math.PI,
      width,
    },
    {
      id: "out",
      kind: "output",
      x: l / 2,
      y: h + (node.params.rise ?? 0),
      z: 0,
      direction: 0,
      width,
    },
  ];
  const angle=node.params.branchAngle;
  if (angle !== undefined) {
    const merge=node.type==="merge";
    ports.push({id:"branch",kind:merge?"input":"output",width,
      x:(merge?-1:1)*l/2,y:h,z:Math.tan(angle)*l/2,direction:merge?Math.PI-angle:angle});
  } else if (node.type === "merge")
    ports.push({
      id: "branch",
      kind: "input",
      x: 0,
      y: h,
      z: -l / 2,
      direction: -Math.PI / 2,
      width,
    });
  if (angle === undefined && node.type === "diverter")
    ports.push({
      id: "branch",
      kind: "output",
      x: 0,
      y: h,
      z: l / 2,
      direction: Math.PI / 2,
      width,
    });
  return ports;
}
function validateNode(input, index = 0) {
  const label = `设备${index + 1}`;
  record(
    input,
    ["id", "type", "label", "position", "rotation", "params", "assetId"],
    label,
  );
  const product = getProduct(input.type);
  record(input.position, ["x", "y", "z"], `${label}位置`);
  const limits = parameterLimits(product, input.params);
  record(input.params, Object.keys(limits), `${label}参数`);
  const params = {};
  for (const [key, range] of Object.entries(limits)) {
    const value =
      input.params[key] === undefined &&
      !["length", "width", "height", "speed"].includes(key)
        ? product.defaults[key]
        : input.params[key];
    params[key] = number(
      value,
      `${product.name}.${key}`,
      range.min,
      range.max,
      key === "capacity",
    );
  }
  checkDimensions(params, input.assetId);
  const node = {
    id: identifier(input.id, `${label}ID`),
    type: product.type,
    label: string(input.label, `${label}名称`, 120, false),
    position: {
      x: number(input.position.x, `${label}X`, -POSITION_LIMIT, POSITION_LIMIT),
      y: number(input.position.y, `${label}Y`, 0, POSITION_LIMIT),
      z: number(input.position.z, `${label}Z`, -POSITION_LIMIT, POSITION_LIMIT),
    },
    rotation: number(input.rotation, `${label}角度`, -TAU * 1000, TAU * 1000),
    params,
  };
  if (input.assetId !== undefined)
    node.assetId = string(input.assetId, `${label}资源ID`, 150, false);
  assetFor(node);
  const preset=seriesFor(node);
  if(preset && Object.keys(preset.params).some(key=>!(key in params)))
    fail("所选系列缺少必要参数，请重新选型");
  return node;
}

export function cloneProject(project) {
  return structuredClone(project);
}

export function createNode(type, overrides = {}) {
  record(
    overrides,
    ["id", "type", "label", "position", "rotation", "params", "assetId"],
    "设备覆盖项",
  );
  if (overrides.type !== undefined && overrides.type !== type)
    fail("设备覆盖项不能改变类型");
  const product = getProduct(type);
  const node = {
    id: uid("node"),
    type,
    label: product.name,
    position: { x: 0, y: 0, z: 0 },
    rotation: 0,
    ...(product.assetId ? { assetId: product.assetId } : {}),
    ...overrides,
    params: { ...product.defaults, ...seriesFor(overrides)?.params, ...overrides.params },
    position: { x: 0, y: 0, z: 0, ...overrides.position },
  };
  return validateNode(node);
}

/** Strict JSON schema validation; engineering diagnostics are a separate pass. */
export function validateProject(input) {
  record(
    input,
    [
      "schemaVersion",
      "id",
      "name",
      "description",
      "customer",
      "createdAt",
      "updatedAt",
      "version",
      "nodes",
      "connections",
      "simulation",
      "quote",
      "floor",
    ],
    "项目",
  );
  if (input.schemaVersion !== 1) fail("不支持的项目版本");
  const nodes = array(input.nodes, "设备列表", 200).map(validateNode);
  const nodeMap = new Map();
  for (const node of nodes) {
    if (nodeMap.has(node.id)) fail(`设备ID重复：${node.id}`);
    nodeMap.set(node.id, node);
  }
  const connectionIds = new Set();
  const inputs = new Set();
  const outputs = new Set();
  const connections = array(input.connections, "连接列表", 400).map(
    (edge, index) => {
      const label = `连接${index + 1}`;
      record(edge, ["id", "from", "to"], label);
      const id = identifier(edge.id, `${label}ID`);
      if (connectionIds.has(id)) fail(`连接ID重复：${id}`);
      connectionIds.add(id);
      const endpoint = (point, kind) => {
        record(point, ["nodeId", "portId"], `${label}端点`);
        const nodeId = identifier(point.nodeId, `${label}设备ID`);
        const node = nodeMap.get(nodeId);
        if (!node) fail(`${label}引用了不存在的设备`);
        const port = localPorts(node).find(
          (candidate) =>
            candidate.id === point.portId && candidate.kind === kind,
        );
        if (!port)
          fail(`${label}的${kind === "input" ? "输入" : "输出"}端口无效`);
        return { nodeId, portId: port.id };
      };
      const from = endpoint(edge.from, "output");
      const to = endpoint(edge.to, "input");
      if (from.nodeId === to.nodeId) fail("不支持设备连接自身");
      const fromKey = `${from.nodeId}:${from.portId}`;
      const toKey = `${to.nodeId}:${to.portId}`;
      if (outputs.has(fromKey) || inputs.has(toKey))
        fail(`${label}端口已被其他连接占用`);
      outputs.add(fromKey);
      inputs.add(toKey);
      return { id, from, to };
    },
  );
  record(
    input.simulation,
    [
      "loadOnRollers",
      "loopSize",
      "arrivalPerHour",
      "duration",
      "parcelLength",
      "parcelWidth",
      "parcelWeight",
      "gap",
      "seed",
    ],
    "仿真参数",
  );
  const simulation = {
    ...(input.simulation.loadOnRollers!==undefined?{loadOnRollers:number(input.simulation.loadOnRollers,"整箱装卸",0,1,true)}:{}),
    ...(input.simulation.loopSize!==undefined?{loopSize:number(input.simulation.loopSize,"循环箱数",0,200,true)}:{}),
    arrivalPerHour: number(input.simulation.arrivalPerHour, "到货量", 0, 50000),
    duration: number(input.simulation.duration, "仿真时长", 1, 3600),
    parcelLength: number(input.simulation.parcelLength, "货物长度", 0.05, 5),
    parcelWidth: number(input.simulation.parcelWidth, "货物宽度", 0.05, 3),
    parcelWeight: number(
      input.simulation.parcelWeight,
      "货物重量",
      0.01,
      10000,
    ),
    gap: number(input.simulation.gap, "货物间距", 0.01, 5),
    seed: number(input.simulation.seed, "随机种子", 0, 4294967295, true),
  };
  record(
    input.quote,
    ["taxRate", "discountRate", "freight", "installation", "currency"],
    "报价设置",
  );
  if (input.quote.currency !== "CNY") fail("报价币种必须为CNY");
  const quote = {
    taxRate: number(input.quote.taxRate, "税率", 0, 1),
    discountRate: number(input.quote.discountRate, "折扣率", 0, 1),
    freight: number(input.quote.freight, "运费", 0, 1_000_000_000_000, true),
    installation: number(
      input.quote.installation,
      "安装费",
      0,
      1_000_000_000_000,
      true,
    ),
    currency: "CNY",
  };
  record(input.floor, ["width", "depth"], "场地");
  const createdAt = timestamp(input.createdAt, "创建时间");
  const updatedAt = timestamp(input.updatedAt, "修改时间");
  if (Date.parse(updatedAt) < Date.parse(createdAt))
    fail("修改时间不得早于创建时间");
  return {
    schemaVersion: 1,
    id: identifier(input.id, "项目ID"),
    name: string(input.name, "项目名称", 160, false),
    description: string(input.description, "项目说明", 5000),
    customer: string(input.customer, "客户名称", 160),
    createdAt,
    updatedAt,
    version: number(input.version, "项目修订号", 0, 2147483647, true),
    nodes,
    connections,
    simulation,
    quote,
    floor: {
      width: number(input.floor.width, "场地宽度", 5, 500),
      depth: number(input.floor.depth, "场地深度", 5, 500),
    },
  };
}

export function portsFor(node) {
  return localPorts(node).map((port) => ({
    id: port.id,
    kind: port.kind,
    position: world(node, port.x, port.y, port.z),
    direction: normalizeAngle(node.rotation + port.direction),
    width: port.width,
  }));
}

/** entryPort is additive to the v1 interface and supports the merge branch path. */
export function pathFor(node, exitPort = "out", entryPort = "in") {
  const ports = localPorts(node);
  if (
    !ports.some((port) => port.id === exitPort && port.kind === "output") ||
    !ports.some((port) => port.id === entryPort && port.kind === "input")
  )
    fail("设备路径端口无效", "INVALID_PATH");
  const { length: l, height: h } = node.params;
  let points;
  if (node.type === "curve") {
    const angle = ports[1].direction;
    const count = Math.ceil(Math.abs(angle) * 64 / Math.PI);
    points = Array.from({ length: count + 1 }, (_, index) => {
      const theta = index * Math.abs(angle) / count;
      return [ports[0].x + l * Math.sin(theta), h,
        ports[0].z + Math.sign(angle) * l * (1 - Math.cos(theta))];
    });
  } else if (node.params.rise !== undefined) {
    const { landing, rise } = node.params;
    points = [[-l/2,h,0],[-l/2 + landing,h,0],[l/2 - landing,h+rise,0],[l/2,h+rise,0]];
  } else if (node.type === "lift") {
    points = [
      [-l / 2, ports[0].y, 0],
      [0, ports[0].y, 0],
      [0, ports[1].y, 0],
      [ports[1].x, ports[1].y, ports[1].z],
    ];
  } else if (node.params.branchAngle !== undefined && (entryPort==="branch"||exitPort==="branch")) {
    const branch=ports[2], merge=node.type==="merge";
    const lead=l*0.16;
    const a=[merge?lead:-lead,0],b=[branch.x*0.32,branch.z*0.32];
    points=[[merge?l/2:-l/2,h,0]];
    for(let i=0;i<=12;i++){
      const t=i/12;
      points.push([a[0]*(1-t)**2+b[0]*t*t,h,b[1]*t*t]);
    }
    points.push([branch.x,h,branch.z]);
    if(merge)points.reverse();
  } else if (node.type === "merge" && entryPort === "branch") {
    points = [
      [0, h, -l / 2],
      [0, h, 0],
      [l / 2, h, 0],
    ];
  } else if (node.type === "diverter" && exitPort === "branch") {
    points = [
      [-l / 2, h, 0],
      [0, h, 0],
      [0, h, l / 2],
    ];
  } else
    points = [
      [-l / 2, h, 0],
      [l / 2, h, 0],
    ];
  return points.map(([x, y, z]) => world(node, x, y, z));
}

export function pathLength(points) {
  if (!Array.isArray(points) || points.length < 1)
    fail("路径至少需要一个坐标", "INVALID_PATH");
  let length = 0;
  for (let i = 0; i < points.length; i += 1) {
    const point = points[i];
    if (
      !point ||
      ["x", "y", "z"].some(
        (key) => typeof point[key] !== "number" || !Number.isFinite(point[key]),
      )
    )
      fail("路径坐标必须为有限数", "INVALID_PATH");
    if (i) length += distance(points[i - 1], point);
  }
  return length;
}

export function samplePath(points, requestedDistance) {
  return sampleSegments(points, requestedDistance, pathLength(points));
}

// A simulation route stays fixed after its entry/exit offsets are applied.
// Cache segment data, not cumulative distances: at joints the original
// subtraction order determines which tangent the parcel follows.
export function pathSampler(points) {
  const path = points.map(point => ({ ...point }));
  const total = pathLength(path);
  let yaw = 0;
  const segments = path.slice(1).map((b, i) => {
    const a = path[i];
    if (Math.hypot(b.x - a.x, b.z - a.z) > 1e-12)
      yaw = Math.atan2(b.z - a.z, b.x - a.x);
    return { length: distance(a,b), yaw };
  });
  return requested => sampleSegments(path, requested, total, segments);
}

function sampleSegments(points, requestedDistance, total, segments) {
  if (
    typeof requestedDistance !== "number" ||
    !Number.isFinite(requestedDistance)
  )
    fail("路径距离必须为有限数", "INVALID_PATH");
  let remaining = Math.max(0, Math.min(total, requestedDistance));
  if (points.length === 1) return { ...points[0], yaw: 0 };
  let lastYaw = 0;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    const segment = segments?.[i - 1];
    const length = segment ? segment.length : distance(a, b);
    if (segment) lastYaw = segment.yaw;
    else if (Math.hypot(b.x - a.x, b.z - a.z) > 1e-12)
      lastYaw = Math.atan2(b.z - a.z, b.x - a.x);
    if (length > 1e-12 && (remaining <= length || i === points.length - 1)) {
      const ratio = remaining / length;
      return {
        x: a.x + (b.x - a.x) * ratio,
        y: a.y + (b.y - a.y) * ratio,
        z: a.z + (b.z - a.z) * ratio,
        yaw: lastYaw,
        ...(b.y !== a.y && (a.x !== b.x || a.z !== b.z)
          ? { pitch: Math.atan2(b.y-a.y,Math.hypot(b.x-a.x,b.z-a.z)) } : {}),
      };
    }
    remaining -= length;
  }
  return { ...points.at(-1), yaw: lastYaw };
}

function lookupPort(project, nodeId, portId, kind) {
  const node = project.nodes.find((item) => item.id === nodeId);
  if (!node) fail("请选择项目中的设备", "INVALID_CONNECTION");
  const port = portsFor(node).find(
    (item) => item.id === portId && item.kind === kind,
  );
  if (!port) fail("选择的设备接口类型不匹配", "INVALID_CONNECTION");
  return port;
}
export function compatiblePorts(from, to) {
  return (
    Math.abs(from.width - to.width) <= CONNECT_TOLERANCE &&
    Math.abs(from.position.y - to.position.y) <= CONNECT_TOLERANCE &&
    distance(from.position, to.position) <= CONNECT_TOLERANCE &&
    angleGap(from.direction, to.direction + Math.PI) <= ANGLE_TOLERANCE
  );
}
function touched(project) {
  project.updatedAt = new Date(
    Math.max(Date.now(), Date.parse(project.createdAt)),
  ).toISOString();
  return project;
}

export function connectNodes(
  projectInput,
  fromId,
  toId,
  fromPort = "out",
  toPort = "in",
) {
  const project = validateProject(projectInput);
  if (fromId === toId) fail("设备不能连接自身", "INVALID_CONNECTION");
  const from = lookupPort(project, fromId, fromPort, "output");
  const to = lookupPort(project, toId, toPort, "input");
  if (
    project.connections.some(
      (edge) =>
        (edge.from.nodeId === fromId && edge.from.portId === fromPort) ||
        (edge.to.nodeId === toId && edge.to.portId === toPort),
    )
  )
    fail("所选接口已有连接，请先断开", "PORT_OCCUPIED");
  if (!compatiblePorts(from, to))
    fail(
      "接口未对齐：请检查距离、方向、宽度与高度，或使用自动吸附",
      "INCOMPATIBLE_PORTS",
    );
  if (project.connections.length >= 400)
    fail("连接数量已达到400条上限", "PROJECT_LIMIT");
  project.connections.push({
    id: uid("link"),
    from: { nodeId: fromId, portId: fromPort },
    to: { nodeId: toId, portId: toPort },
  });
  return touched(project);
}

export function disconnectNode(projectInput, nodeId) {
  const project = validateProject(projectInput);
  if (!project.nodes.some((node) => node.id === nodeId))
    fail("设备不存在", "UNKNOWN_NODE");
  project.connections = project.connections.filter(
    (edge) => edge.from.nodeId !== nodeId && edge.to.nodeId !== nodeId,
  );
  return touched(project);
}

export function snapNode(projectInput, nodeId) {
  const original = validateProject(projectInput);
  const moving = original.nodes.find((node) => node.id === nodeId);
  if (!moving) fail("设备不存在", "UNKNOWN_NODE");
  const detached = disconnectNode(original, nodeId);
  const occupied = new Set(
    detached.connections.flatMap((edge) => [
      `${edge.from.nodeId}:${edge.from.portId}`,
      `${edge.to.nodeId}:${edge.to.portId}`,
    ]),
  );
  const candidates = [];
  for (const ownPort of portsFor(moving))
    for (const other of detached.nodes) {
      if (other.id === nodeId) continue;
      for (const target of portsFor(other)) {
        if (
          ownPort.kind === target.kind ||
          occupied.has(`${other.id}:${target.id}`) ||
          Math.abs(ownPort.width - target.width) > CONNECT_TOLERANCE
        )
          continue;
        const gap = distance(ownPort.position, target.position);
        if (gap <= SNAP_DISTANCE)
          candidates.push({ ownPort, target, other, gap });
      }
    }
  candidates.sort(
    (a, b) =>
      a.gap - b.gap ||
      a.other.id.localeCompare(b.other.id) ||
      a.ownPort.id.localeCompare(b.ownPort.id),
  );
  let obstructed = false;
  for (const candidate of candidates) {
    const project = cloneProject(detached);
    const node = project.nodes.find((item) => item.id === nodeId);
    node.rotation = normalizeAngle(
      node.rotation +
        candidate.target.direction +
        Math.PI -
        candidate.ownPort.direction,
    );
    const rotatedPort = portsFor(node).find(
      (port) => port.id === candidate.ownPort.id,
    );
    node.position = {
      x: node.position.x + candidate.target.position.x - rotatedPort.position.x,
      y: node.position.y + candidate.target.position.y - rotatedPort.position.y,
      z: node.position.z + candidate.target.position.z - rotatedPort.position.z,
    };
    if (Math.abs(node.position.y) < 1e-10) node.position.y = 0;
    if (
      node.position.y < 0 ||
      node.position.y > POSITION_LIMIT ||
      Math.abs(node.position.x) > POSITION_LIMIT ||
      Math.abs(node.position.z) > POSITION_LIMIT
    )
      continue;
    // Reject a snap that would place the centre of a run inside another
    // conveyor. End-to-end contact is intentional, so use the interior only.
    const centre = samplePath(pathFor(node), pathLength(pathFor(node)) / 2);
    const conflict = project.nodes.some((other) =>
      other.id !== nodeId && other.id !== candidate.other.id &&
      segments(other).some(([a, b]) =>
        centre.y >= Math.min(a.y, b.y) - 0.14 &&
        centre.y <= Math.max(a.y, b.y) + 0.14 &&
        segmentDistance2D(centre, centre, a, b) < Math.min(other.params.width, node.params.width) * 0.45));
    if (conflict) {
      obstructed = true;
      continue;
    }
    let result =
      candidate.ownPort.kind === "output"
        ? connectNodes(
            project,
            nodeId,
            candidate.other.id,
            candidate.ownPort.id,
            candidate.target.id,
          )
        : connectNodes(
            project,
            candidate.other.id,
            nodeId,
            candidate.target.id,
            candidate.ownPort.id,
          );
    // Connect any other exactly aligned, unused ports after the rigid pose change.
    for (const own of portsFor(node))
      for (const other of result.nodes) {
        if (other.id === nodeId) continue;
        for (const target of portsFor(other)) {
          if (own.kind === target.kind) continue;
          const from =
            own.kind === "output"
              ? { nodeId, port: own }
              : { nodeId: other.id, port: target };
          const to =
            own.kind === "input"
              ? { nodeId, port: own }
              : { nodeId: other.id, port: target };
          const used = result.connections.some(
            (edge) =>
              (edge.from.nodeId === from.nodeId &&
                edge.from.portId === from.port.id) ||
              (edge.to.nodeId === to.nodeId && edge.to.portId === to.port.id),
          );
          if (!used && compatiblePorts(from.port, to.port))
            result = connectNodes(
              result,
              from.nodeId,
              to.nodeId,
              from.port.id,
              to.port.id,
            );
        }
      }
    return {
      project: result,
      snapped: true,
      message: `已对齐“${candidate.other.label}”并建立真实连接`,
    };
  }
  return {
    project: original,
    snapped: false,
    message: obstructed ? "吸附后设备会重叠，请先移开占用设备。" : "附近1.5米内没有可匹配的空闲接口，请靠近端口并检查带宽。",
  };
}

function allPaths(node) {
  const paths = [pathFor(node)];
  if (node.type === "merge") paths.push(pathFor(node, "out", "branch"));
  if (node.type === "diverter") paths.push(pathFor(node, "branch"));
  return paths;
}
function footprint(node) {
  const points = allPaths(node).flat();
  const half = node.params.width / 2;
  return {
    minX: Math.min(...points.map((p) => p.x)) - half,
    maxX: Math.max(...points.map((p) => p.x)) + half,
    minZ: Math.min(...points.map((p) => p.z)) - half,
    maxZ: Math.max(...points.map((p) => p.z)) + half,
    minY: Math.min(...points.map((p) => p.y)) - 0.15,
    maxY: Math.max(...points.map((p) => p.y)) + 0.15,
  };
}
function segments(node) {
  return allPaths(node).flatMap((path) =>
    path.slice(1).map((point, index) => [path[index], point]),
  );
}
function segmentDistance2D(a, b, c, d) {
  const ax = b.x - a.x;
  const az = b.z - a.z;
  const bx = d.x - c.x;
  const bz = d.z - c.z;
  const cross = ax * bz - az * bx;
  if (Math.abs(cross) > 1e-12) {
    const qx = c.x - a.x;
    const qz = c.z - a.z;
    const t = (qx * bz - qz * bx) / cross;
    const u = (qx * az - qz * ax) / cross;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return 0;
  }
  const pointSegment = (p, q, r) => {
    const dx = r.x - q.x;
    const dz = r.z - q.z;
    const denominator = dx * dx + dz * dz;
    const t = denominator
      ? Math.max(
          0,
          Math.min(1, ((p.x - q.x) * dx + (p.z - q.z) * dz) / denominator),
        )
      : 0;
    return Math.hypot(p.x - q.x - t * dx, p.z - q.z - t * dz);
  };
  return Math.min(
    pointSegment(a, c, d),
    pointSegment(b, c, d),
    pointSegment(c, a, b),
    pointSegment(d, a, b),
  );
}

export function inspectProject(projectInput, catalog = DEFAULT_CATALOG) {
  const project = validateProject(projectInput);
  const issues = [];
  if (catalog !== DEFAULT_CATALOG) catalog = validateCatalog(catalog);
  const add = (code, severity, message, nodeIds = []) =>
    issues.push({ code, severity, message, nodeIds });
  if (!project.nodes.length) {
    add("EMPTY_PROJECT", "error", "请先添加设备或选择一个方案模板。");
    return issues;
  }
  const nodes = new Map(project.nodes.map((node) => [node.id, node]));
  const incoming = new Map(project.nodes.map((node) => [node.id, []]));
  const outgoing = new Map(project.nodes.map((node) => [node.id, []]));
  const neighbor = new Map(project.nodes.map((node) => [node.id, new Set()]));
  for (const edge of project.connections) {
    const from = lookupPort(
      project,
      edge.from.nodeId,
      edge.from.portId,
      "output",
    );
    const to = lookupPort(project, edge.to.nodeId, edge.to.portId, "input");
    const ids = [edge.from.nodeId, edge.to.nodeId];
    incoming.get(edge.to.nodeId).push(edge);
    outgoing.get(edge.from.nodeId).push(edge);
    neighbor.get(ids[0]).add(ids[1]);
    neighbor.get(ids[1]).add(ids[0]);
    if (distance(from.position, to.position) > CONNECT_TOLERANCE)
      add(
        "PORT_GAP",
        "error",
        `“${nodes.get(ids[0]).label}”与“${nodes.get(ids[1]).label}”接口位置不连续，请重新吸附。`,
        ids,
      );
    if (Math.abs(from.position.y - to.position.y) > CONNECT_TOLERANCE)
      add(
        "HEIGHT_MISMATCH",
        "error",
        "连接接口高度不同，请调整高度或使用提升单元。",
        ids,
      );
    if (angleGap(from.direction, to.direction + Math.PI) > ANGLE_TOLERANCE)
      add(
        "DIRECTION_MISMATCH",
        "error",
        "接口方向未相对，请旋转设备并重新吸附。",
        ids,
      );
    if (Math.abs(from.width - to.width) > CONNECT_TOLERANCE)
      add(
        "WIDTH_MISMATCH",
        "error",
        "相连设备带宽不同，需要匹配带宽或经过工程确认的过渡段。",
        ids,
      );
  }
  const sources = project.nodes.filter((node) => !incoming.get(node.id).length);
  const terminals = project.nodes.filter((node) =>
    portsFor(node).some(
      (port) =>
        port.kind === "output" &&
        !outgoing.get(node.id).some((edge) => edge.from.portId === port.id),
    ),
  );
  if(project.simulation.loopSize){
    const lifts=project.nodes.filter(n=>n.type==="lift");
    const downward=lifts.find(n=>n.params.liftMode<0);
    const station=nodes.get(outgoing.get(downward?.id)?.[0]?.to.nodeId);
    const lanes=project.nodes.filter(n=>n.type!=="lift");
    const ids=project.nodes.map(n=>n.id);
    const cyclic=new Set();
    let cursor=station;
    while(cursor&&!cyclic.has(cursor.id)){
      cyclic.add(cursor.id);
      cursor=nodes.get(outgoing.get(cursor.id)[0]?.to.nodeId);
    }
    const valid=lifts.length===2&&downward&&lifts.some(n=>(n.params.liftMode??1)>0)&&
      station?.type==="roller"&&cyclic.size===nodes.size&&cursor===station&&
      project.nodes.every(n=>incoming.get(n.id).length===1&&outgoing.get(n.id).length===1&&
        ["roller","belt","buffer","curve","lift"].includes(n.type));
    if(!valid)add("LOOP_OPEN","error","双层循环线未闭合。请接齐一升一降及上下层接口，下降出口接辊道，或切换至普通输送。",ids);
    else{
      const {parcelLength,gap,loopSize}=project.simulation;
      const slots=lanes.reduce((sum,n)=>sum+Math.min(n.params.capacity,
        Math.floor((pathLength(pathFor(n))+1e-9)/(parcelLength+gap))),0);
      if(loopSize>slots)add("LOOP_BUFFER","error","循环箱数超过水平段可用缓存，请减至 "+slots+" 件或延长辊道。",ids);
      sources.push(station);
      terminals.push(downward);
    }
  }
  if (!sources.length)
    add(
      "NO_SOURCE",
      "error",
      "系统没有进料设备。请断开一个入口或增加进料支线。",
      project.nodes.map((node) => node.id),
    );
  if (!terminals.length)
    add(
      "NO_SINK",
      "error",
      "系统没有出料口，闭环货物无法离开。",
      project.nodes.map((node) => node.id),
    );
  const canExit = new Set(terminals.map((node) => node.id));
  const queue = [...canExit];
  for (let index = 0; index < queue.length; index += 1)
    for (const edge of incoming.get(queue[index]))
      if (!canExit.has(edge.from.nodeId)) {
        canExit.add(edge.from.nodeId);
        queue.push(edge.from.nodeId);
      }
  const trapped = project.nodes.filter((node) => !canExit.has(node.id));
  if (trapped.length)
    add(
      "CYCLE_WITHOUT_EXIT",
      "error",
      "存在无法到达出料口的闭环，不能运行仿真。",
      trapped.map((node) => node.id),
    );
  const reached = new Set(sources.map((node) => node.id));
  const reachableQueue = [...reached];
  for (let index = 0; index < reachableQueue.length; index += 1)
    for (const edge of outgoing.get(reachableQueue[index]))
      if (!reached.has(edge.to.nodeId)) {
        reached.add(edge.to.nodeId);
        reachableQueue.push(edge.to.nodeId);
      }
  const unreachable = project.nodes.filter((node) => !reached.has(node.id));
  if (unreachable.length)
    add(
      "UNREACHABLE",
      "warning",
      "部分设备无法从任何进料口到达。",
      unreachable.map((node) => node.id),
    );
  const visited = new Set();
  let components = 0;
  for (const node of project.nodes)
    if (!visited.has(node.id)) {
      components += 1;
      const stack = [node.id];
      visited.add(node.id);
      while (stack.length)
        for (const next of neighbor.get(stack.pop()))
          if (!visited.has(next)) {
            visited.add(next);
            stack.push(next);
          }
    }
  if (components > 1)
    add(
      "DISCONNECTED_COMPONENTS",
      "warning",
      `方案有${components}组独立线路，到货量将在所有进料设备间轮流分配。`,
      project.nodes.map((node) => node.id),
    );
  // Each swept footprint is invariant during this inspection.
  const envelopes = new Map();
  const spans = new Map();
  for (const node of project.nodes) {
    const product = getProduct(node.type, catalog);
    if(project.simulation.loadOnRollers&&node.assetId==="studio.lrca"&&
       (!incoming.get(node.id).length||!outgoing.get(node.id).length)&&
       node.params.length<=Math.max(project.simulation.parcelLength,project.simulation.parcelWidth))
      add("END_CLEARANCE","error","装卸辊道必须长于箱体长边。请加长首尾段。",[node.id]);
    for(const issue of seriesProblems(node,project.simulation))
      add(issue.code,"error","“"+node.label+"”"+issue.message,[node.id]);
    const envelope = footprint(node);
    envelopes.set(node.id, envelope);
    spans.set(node.id, segments(node));
    if (node.type === "diverter" && outgoing.get(node.id).length < 2)
      add(
        "OPEN_BRANCH_EXIT",
        "warning",
        `“${node.label}”有未连接的输出端口，分配到该端口的货物将计为出料。`,
        [node.id],
      );
    for (const [key, bound] of Object.entries(product.bounds))
      if (node.params[key] === undefined || node.params[key] < bound.min || node.params[key] > bound.max)
        add(
          "CATALOG_PARAMETER_RANGE",
          "error",
          `“${node.label}”的${key}超出当前目录范围${bound.min}至${bound.max}，请重新选型。`,
          [node.id],
        );
    if (
      node.type === "curve" &&
      node.params.length <= node.params.width / 2 + 0.05
    )
      add(
        "INVALID_TURN_GEOMETRY",
        "error",
        `“${node.label}”中心线半径不足，转弯内缘需要大于0.05米。请增大半径或减小带宽。`,
        [node.id],
      );
    if (node.params.landing !== undefined && node.params.landing < project.simulation.parcelLength / 2)
      add("SHORT_LANDING", "error", "坡道两端水平段过短，请至少预留半件货物长度。", [node.id]);
    if (node.type === "curve" && Math.hypot(
      node.params.length + project.simulation.parcelWidth / 2,
      project.simulation.parcelLength / 2,
    ) > node.params.length + node.params.width / 2 + 1e-9)
      add("CURVE_CLEARANCE", "error", "货物外角超出转弯输送面，请加大转弯半径或带宽。", [node.id]);
    if (
      ["merge", "diverter"].includes(node.type) &&
      node.params.length < node.params.width + 0.1
    )
      add(
        "INVALID_TRANSFER_GEOMETRY",
        "error",
        `“${node.label}”长度不足以形成侧向接口，请将长度设为带宽加0.1米以上。`,
        [node.id],
      );
    if (!neighbor.get(node.id).size && project.nodes.length > 1)
      add(
        "ISOLATED_NODE",
        "warning",
        `“${node.label}”未连接其他设备，将作为独立进出料单元。`,
        [node.id],
      );
    if (assetFor(node).family === "chain" &&
        project.simulation.parcelWidth < 2 * chainOffset(node.params.width))
      add("CHAIN_SUPPORT", "error", "货物底面未跨过两条链轨，请复核轨距与承载底面。", [node.id]);
    if (node.params.width + 1e-9 < project.simulation.parcelWidth)
      add("PARCEL_TOO_WIDE", "error", `“${node.label}”带宽小于货物宽度。`, [
        node.id,
      ]);
    if (
      (node.type === "lift" ? node.params.length : Math.min(...allPaths(node).map(pathLength))) + 1e-9 <
      project.simulation.parcelLength
    )
      add("PARCEL_TOO_LONG", "error", `“${node.label}”有效路径短于货物长度。`, [
        node.id,
      ]);
    if (project.simulation.parcelWeight > product.maxLoadKg)
      add(
        "LOAD_EXCEEDED",
        "error",
        `“${node.label}”货物重量超过目录载荷${product.maxLoadKg}kg。`,
        [node.id],
      );
    if (
      envelope.minX < -project.floor.width / 2 ||
      envelope.maxX > project.floor.width / 2 ||
      envelope.minZ < -project.floor.depth / 2 ||
      envelope.maxZ > project.floor.depth / 2
    )
      add("OUTSIDE_FLOOR", "warning", `“${node.label}”超出当前场地范围。`, [
        node.id,
      ]);
    const capacity = Math.max(
      1,
      Math.floor(
        (Math.min(...allPaths(node).map(pathLength)) +
          project.simulation.gap +
          1e-9) /
          (project.simulation.parcelLength + project.simulation.gap),
      ),
    );
    if ((node.params.capacity ?? capacity) > capacity)
      add(
        "CAPACITY_LIMITED",
        "info",
        `“${node.label}”按货物长度和间距计算的有效容量为${capacity}件。`,
        [node.id],
      );
  }
  const linkedPairs = new Set(
    project.connections.map((edge) =>
      [edge.from.nodeId, edge.to.nodeId].sort().join(":"),
    ),
  );
  for (let i = 0; i < project.nodes.length; i += 1)
    for (let j = i + 1; j < project.nodes.length; j += 1) {
      const a = project.nodes[i];
      const b = project.nodes[j];
      // Directly connected endpoint envelopes legitimately meet. Gross overlap is still reported.
      const connected = linkedPairs.has([a.id, b.id].sort().join(":"));
      const af = envelopes.get(a.id);
      const bf = envelopes.get(b.id);
      if (
        af.maxX <= bf.minX ||
        bf.maxX <= af.minX ||
        af.maxZ <= bf.minZ ||
        bf.maxZ <= af.minZ ||
        af.maxY <= bf.minY ||
        bf.maxY <= af.minY
      )
        continue;
      if (
        connected &&
        distance(a.position, b.position) >
          Math.min(a.params.length, b.params.length) / 2
      )
        continue;
      const threshold = (a.params.width + b.params.width) / 2 - 0.04;
      if (
        spans.get(a.id).some(([p, q]) =>
          spans.get(b.id).some(
            ([r, s]) => segmentDistance2D(p, q, r, s) < threshold,
          ),
        )
      )
        add(
          "EQUIPMENT_OVERLAP",
          "warning",
          `“${a.label}”与“${b.label}”的输送面可能干涉，请检查平面和高度。`,
          [a.id, b.id],
        );
    }
  add(
    "SOURCE_SINK_SUMMARY",
    "info",
    project.simulation.loopSize?"双层循环按固定箱数运行，回圈不计出库。":`${sources.length}个进料设备，${terminals.length}个具有出料口的设备。`,
  );
  if (catalog.status === "demo")
    add(
      "DEMO_PARAMETERS",
      "info",
      "当前设备参数来自演示目录，产能结果需结合真实机械数据复核。",
    );
  return issues;
}

export function createProject(template = "starter") {
  if (!["starter", "sorting", "pallet", "empty"].includes(template))
    fail("未知方案模板");
  const now = new Date().toISOString();
  let project = {
    schemaVersion: 1,
    id: uid("project"),
    name: {
      starter: "纸箱输送与缓冲方案",
      sorting: "双路合流分拣方案",
      pallet: "托盘跨层输送方案",
      empty: "未命名输送方案",
    }[template],
    description:
      "可编辑的方案级演示。设备能力、服务时间和价格须经业务核准后用于正式交付。",
    customer: "",
    createdAt: now,
    updatedAt: now,
    version: 0,
    nodes: [],
    connections: [],
    simulation: {
      arrivalPerHour: 600,
      duration: 180,
      parcelLength: 0.5,
      parcelWidth: 0.35,
      parcelWeight: 8,
      gap: 0.2,
      seed: 20261230,
    },
    quote: {
      taxRate: 0.13,
      discountRate: 0,
      freight: 0,
      installation: 0,
      currency: "CNY",
    },
    floor: { width: 24, depth: 16 },
  };
  const add = (type, label, x, z, params = {}, rotation = 0, y = 0) => {
    const node = createNode(type, {
      label,
      position: { x, y, z },
      rotation,
      params,
    });
    project.nodes.push(node);
    return node;
  };
  const link = (from, to, fromPort = "out", toPort = "in") => {
    project = connectNodes(project, from.id, to.id, fromPort, toPort);
  };
  if (template === "starter") {
    const belt = add("belt", "上料皮带", -4.5, 0);
    const scanner = add("scanner", "扫码检测", -2, 0);
    const buffer = add("buffer", "积放缓冲", 1, 0);
    const roller = add("roller", "出料辊筒", 4.5, 0);
    link(belt, scanner);
    link(scanner, buffer);
    link(buffer, roller);
  } else if (template === "sorting") {
    project.simulation.arrivalPerHour = 900;
    project.floor = { width: 26, depth: 18 };
    const main = add("belt", "主线上料", -5, 0, { length: 4 });
    const branch = add("belt", "支线上料", -2, -3, { length: 4 }, Math.PI / 2);
    const merge = add("merge", "双路合流", -2, 0);
    const scanner = add("scanner", "合流后扫码", 0, 0);
    const diverter = add("diverter", "双向分流", 2, 0);
    const buffer = add("buffer", "直行缓冲出料", 5, 0);
    const curve = add("curve", "侧线转弯", 1.25, 1.75, {}, Math.PI / 2);
    const roller = add("roller", "侧线出料", -1, 2.5, {}, Math.PI);
    link(main, merge);
    link(branch, merge, "out", "branch");
    link(merge, scanner);
    link(scanner, diverter);
    link(diverter, buffer);
    link(diverter, curve, "branch");
    link(curve, roller);
  } else if (template === "pallet") {
    project.simulation = {
      arrivalPerHour: 120,
      duration: 300,
      parcelLength: 1.2,
      parcelWidth: 0.8,
      parcelWeight: 600,
      gap: 0.3,
      seed: 20261230,
    };
    const inlet = add("roller", "托盘上料", -4, 0, {
      width: 1.4,
      height: 0.6,
      speed: 0.3,
    });
    const lift = add("lift", "跨层提升", -1.5, 0, { height: 0.6 });
    const outlet = add(
      "roller",
      "二层出料",
      1.5,
      0,
      { length: 4, width: 1.4, height: 0.6, speed: 0.3 },
      0,
      1.8,
    );
    link(inlet, lift);
    link(lift, outlet);
  }
  return validateProject(project);
}
