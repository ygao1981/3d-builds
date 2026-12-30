import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_CATALOG,
  PRODUCTS,
  getProduct,
  validateCatalog,
} from "../shared/catalog.mjs";
import {
  cloneProject,
  connectNodes,
  createNode,
  createProject,
  disconnectNode,
  inspectProject,
  pathFor,
  pathLength,
  portsFor,
  samplePath,
  snapNode,
  validateProject,
} from "../shared/project.mjs";
import { createSimulation, runSimulation } from "../shared/simulation.mjs";
import {
  buildBOM,
  calculateQuote,
  money,
  projectToCpqRequest,
  quoteToCsv,
} from "../shared/quote.mjs";

const clone = (value) => structuredClone(value);
const near = (a, b, tolerance = 1e-8) =>
  assert.ok(Math.abs(a - b) <= tolerance, `${a} != ${b}`);
const pointNear = (a, b) => {
  near(a.x, b.x);
  near(a.y, b.y);
  near(a.z, b.z);
};
const errors = (project, catalog) =>
  inspectProject(project, catalog).filter(
    (issue) => issue.severity === "error",
  );
const approvedCatalog = () => ({
  ...clone(DEFAULT_CATALOG),
  version: "approved-test-1",
  status: "approved",
  source: "本地自动化测试夹具；不代表真实商业批准。",
  approvedBy: "test-fixture",
  approvedAt: "2026-12-30T00:00:00.000Z",
});
function singleNode(type = "belt", overrides = {}) {
  const project = createProject("empty");
  project.nodes.push(createNode(type, overrides));
  return project;
}
function conserved(snapshot) {
  const { entered, completed, wip, offered, waiting } = snapshot.metrics;
  assert.equal(entered, completed + wip);
  assert.equal(offered, entered + waiting);
  assert.equal(wip, snapshot.parcels.length);
  assert.equal(
    wip,
    snapshot.nodes.reduce((sum, node) => sum + node.occupancy, 0),
  );
  for (const node of snapshot.nodes)
    assert.ok(node.occupancy <= node.capacity && node.occupancy >= 0);
  for (const parcel of snapshot.parcels)
    assert.ok(Object.values(parcel.position).every(Number.isFinite));
}
function spacing(project, snapshot) {
  const pitch = project.simulation.parcelLength + project.simulation.gap;
  for (const node of project.nodes) {
    const parcels = snapshot.parcels
      .filter((parcel) => parcel.nodeId === node.id)
      .sort((a, b) => b.distance - a.distance);
    for (let i = 1; i < parcels.length; i += 1)
      assert.ok(
        parcels[i - 1].distance - parcels[i].distance >= pitch - 1e-7,
        `设备内部间距不足：${node.label}`,
      );
  }
  for (const edge of project.connections) {
    const from = project.nodes.find((node) => node.id === edge.from.nodeId);
    const upstream = snapshot.parcels
      .filter(
        (parcel) =>
          parcel.nodeId === from.id && parcel.exitPort === edge.from.portId,
      )
      .sort((a, b) => b.distance - a.distance)[0];
    const downstream = snapshot.parcels
      .filter(
        (parcel) =>
          parcel.nodeId === edge.to.nodeId &&
          parcel.entryPort === edge.to.portId,
      )
      .sort((a, b) => a.distance - b.distance)[0];
    if (upstream && downstream) {
      const remaining =
        pathLength(pathFor(from, upstream.exitPort, upstream.entryPort)) -
        upstream.distance;
      assert.ok(
        remaining + downstream.distance >= pitch - 1e-7,
        "设备边界两侧间距不足",
      );
    }
  }
}
function loopProject(withExit = false) {
  let project = createProject("empty");
  project.simulation.duration = 120;
  const add = (type, id, x, z, length, rotation = 0) => {
    const node = createNode(type, {
      id,
      position: { x, y: 0, z },
      rotation,
      params: { length },
    });
    project.nodes.push(node);
    return node;
  };
  const link = (from, to, fromPort = "out", toPort = "in") => {
    project = connectNodes(project, from.id, to.id, fromPort, toPort);
  };
  if (!withExit) {
    const a = add("curve", "a", 0, 0, 2);
    const b = add("curve", "b", 0, 2, 2, Math.PI / 2);
    const c = add("curve", "c", -2, 2, 2, Math.PI);
    const d = add("curve", "d", -2, 0, 2, -Math.PI / 2);
    link(a, b);
    link(b, c);
    link(c, d);
    link(d, a);
  } else {
    const source = add("belt", "source", -2, -5, 2, Math.PI / 2);
    const merge = add("merge", "merge", -2, -3, 2);
    const diverter = add("diverter", "diverter", 0, -3, 2);
    const a = add("curve", "a", 1.5, -2.5, 1);
    const right = add("belt", "right", 2, 0, 4, Math.PI / 2);
    const b = add("curve", "b", 1.5, 2.5, 1, Math.PI / 2);
    const top = add("belt", "top", -1, 3, 4, Math.PI);
    const c = add("curve", "c", -3.5, 2.5, 1, Math.PI);
    const left = add("belt", "left", -4, 0, 4, -Math.PI / 2);
    const d = add("curve", "d", -3.5, -2.5, 1, -Math.PI / 2);
    link(source, merge, "out", "branch");
    link(merge, diverter);
    link(diverter, a);
    link(a, right);
    link(right, b);
    link(b, top);
    link(top, c);
    link(c, left);
    link(left, d);
    link(d, merge);
  }
  return project;
}

test("目录包含八类设备且默认数据不可变", () => {
  assert.equal(PRODUCTS.length, 8);
  assert.equal(PRODUCTS, DEFAULT_CATALOG.products);
  assert.equal(DEFAULT_CATALOG.status, "demo");
  assert.throws(() => {
    PRODUCTS[0].defaults.length = 999;
  }, TypeError);
  assert.deepEqual(validateCatalog(clone(DEFAULT_CATALOG)), DEFAULT_CATALOG);
  assert.throws(() => getProduct("unknown"), /未知设备/);
});

test("目录核准必须完整，demo不能冒充批准", () => {
  assert.equal(validateCatalog(approvedCatalog()).status, "approved");
  for (const field of ["approvedBy", "approvedAt"]) {
    const catalog = approvedCatalog();
    catalog[field] = null;
    assert.throws(() => validateCatalog(catalog), /核准/);
  }
  const demo = clone(DEFAULT_CATALOG);
  demo.approvedBy = "Somebody";
  assert.throws(() => validateCatalog(demo), /演示目录/);
  const sourceMissing = approvedCatalog();
  sourceMissing.source = "";
  assert.throws(() => validateCatalog(sourceMissing), /来源/);
  const date = approvedCatalog();
  date.approvedAt = "2026-02-30T00:00:00.000Z";
  assert.throws(() => validateCatalog(date), /日历/);
});

test("目录只允许收紧引擎硬边界，参数集合和互锁容量保持一致", () => {
  const narrower = clone(DEFAULT_CATALOG);
  narrower.products[0].bounds.length = { min: 1, max: 5, step: 0.1 };
  assert.equal(validateCatalog(narrower).products[0].bounds.length.max, 5);
  const mutations = [
    (catalog) => {
      catalog.products[0].bounds.length.max = 100;
    },
    (catalog) => {
      catalog.products[0].bounds.speed.min = 0.001;
    },
    (catalog) => {
      catalog.products[3].bounds.capacity.max = 2;
    },
    (catalog) => {
      delete catalog.products[0].defaults.capacity;
      delete catalog.products[0].bounds.capacity;
    },
    (catalog) => {
      catalog.products[0].pricing.baseMinor = 0.1;
    },
    (catalog) => {
      catalog.products[0].pricing.perMeterMinor = undefined;
    },
    (catalog) => {
      catalog.products[0].unknown = true;
    },
    (catalog) => {
      catalog.products[1].sku = catalog.products[0].sku;
    },
  ];
  for (const mutation of mutations) {
    const catalog = clone(DEFAULT_CATALOG);
    mutation(catalog);
    assert.throws(() => validateCatalog(catalog));
  }
});

test("所有模板结构、物理接口和JSON往返可用，ID独立", () => {
  for (const template of ["starter", "sorting", "pallet", "empty"]) {
    const project = createProject(template);
    assert.deepEqual(
      validateProject(JSON.parse(JSON.stringify(project))),
      project,
    );
    assert.notEqual(createProject(template).id, project.id);
    if (template !== "empty") assert.deepEqual(errors(project), []);
  }
  assert.throws(() => createProject("missing"), /未知方案/);
});

test("项目导入拒绝非JSON、未知字段、错误类型、越界参数、无效ID与日期", () => {
  const mutations = [
    (p) => {
      p.unknown = true;
    },
    (p) => {
      p.schemaVersion = 2;
    },
    (p) => {
      p.nodes[0].params.speed = NaN;
    },
    (p) => {
      p.nodes[0].position.x = Infinity;
    },
    (p) => {
      p.nodes[0].position.y = -1;
    },
    (p) => {
      p.nodes[0].type = "robot";
    },
    (p) => {
      p.nodes[0].params.length = "3";
    },
    (p) => {
      p.nodes[0].params.width = 300;
    },
    (p) => {
      p.nodes[0].params.foo = 1;
    },
    (p) => {
      p.nodes[0].id = "../bad";
    },
    (p) => {
      p.nodes[0].label = () => "x";
    },
    (p) => {
      p.nodes[0].rotation = undefined;
    },
    (p) => {
      p.simulation.gap = -1;
    },
    (p) => {
      p.simulation.seed = 1.5;
    },
    (p) => {
      p.quote.freight = 0.1;
    },
    (p) => {
      p.quote.taxRate = 1.01;
    },
    (p) => {
      p.quote.currency = "USD";
    },
    (p) => {
      p.floor.depth = 0;
    },
    (p) => {
      p.version = -1;
    },
    (p) => {
      p.id = "__proto__.invalid";
    },
    (p) => {
      p.createdAt = "2026-02-30T00:00:00.000Z";
    },
    (p) => {
      p.updatedAt = "2025-12-30T00:00:00.000Z";
    },
    (p) => {
      p.nodes[0].position = new Date();
    },
    (p) => {
      Object.defineProperty(p.nodes[0], "label", {
        get() {
          throw new Error("getter must not run");
        },
      });
    },
  ];
  for (const mutation of mutations) {
    const p = createProject("starter");
    mutation(p);
    assert.throws(() => validateProject(p));
  }
  const prototypeKey = JSON.parse(JSON.stringify(createProject("starter")));
  Object.defineProperty(prototypeKey, "__proto__", {
    value: {},
    enumerable: true,
  });
  assert.throws(() => validateProject(prototypeKey));
  const sparse = createProject("empty");
  sparse.nodes = new Array(1);
  assert.throws(() => validateProject(sparse), /连续数组/);
});

test("项目导入拒绝重复节点、占用端口、自环和不存在的连接端点", () => {
  const mutations = [
    (p) => {
      p.nodes[1].id = p.nodes[0].id;
    },
    (p) => {
      p.connections[1].id = p.connections[0].id;
    },
    (p) => {
      p.connections[0].from.portId = "in";
    },
    (p) => {
      p.connections[0].to.portId = "branch";
    },
    (p) => {
      p.connections[0].to.nodeId = "missing";
    },
    (p) => {
      p.connections[0].to.nodeId = p.connections[0].from.nodeId;
    },
    (p) => {
      p.connections[1].from = clone(p.connections[0].from);
    },
    (p) => {
      p.connections[1].to = clone(p.connections[0].to);
    },
  ];
  for (const mutation of mutations) {
    const p = createProject();
    mutation(p);
    assert.throws(() => validateProject(p));
  }
  const limit = createProject("empty");
  limit.nodes = Array.from({ length: 201 }, (_, i) =>
    createNode("belt", { id: `n${i}` }),
  );
  assert.throws(() => validateProject(limit), /200/);
});

test("数组导入拒绝用额外字段或访问器掩盖的稀疏项", () => {
  const project = createProject("empty");
  project.nodes = new Array(1);
  project.nodes.extra = createNode("belt");
  assert.throws(() => validateProject(project), /连续数组/);
  const accessor = createProject("empty");
  accessor.nodes = [createNode("belt")];
  let invoked = false;
  Object.defineProperty(accessor.nodes, "0", {
    get() {
      invoked = true;
      return createNode("belt");
    },
    enumerable: true,
  });
  assert.throws(() => validateProject(accessor), /访问器/);
  assert.equal(invoked, false);
  const catalog = clone(DEFAULT_CATALOG);
  catalog.products[0].features.extra = "unexpected";
  assert.throws(() => validateCatalog(catalog), /纯JSON数组/);
});

test("可选设备参数规范化默认值，深复制不共享数据", () => {
  const project = singleNode("lift");
  delete project.nodes[0].params.capacity;
  delete project.nodes[0].params.serviceSeconds;
  const normalized = validateProject(project);
  assert.equal(normalized.nodes[0].params.capacity, 1);
  assert.equal(
    normalized.nodes[0].params.serviceSeconds,
    getProduct("lift").defaults.serviceSeconds,
  );
  const copied = cloneProject(normalized);
  copied.nodes[0].params.length = 4;
  assert.notEqual(
    copied.nodes[0].params.length,
    normalized.nodes[0].params.length,
  );
});

test("八类路径端点与世界接口一致，旋转与提升高度正确", () => {
  for (const product of PRODUCTS) {
    const node = createNode(product.type, {
      position: { x: 2, y: 1, z: -3 },
      rotation: 1.2,
    });
    const ports = portsFor(node);
    for (const entry of ports.filter((port) => port.kind === "input"))
      for (const exit of ports.filter((port) => port.kind === "output")) {
        const path = pathFor(node, exit.id, entry.id);
        pointNear(path[0], entry.position);
        pointNear(path.at(-1), exit.position);
        assert.ok(pathLength(path) > 0);
      }
  }
  const node = createNode("belt", {
    rotation: Math.PI / 2,
    params: { length: 4 },
  });
  pointNear(portsFor(node)[0].position, { x: 0, y: 0.8, z: -2 });
  pointNear(portsFor(node)[1].position, { x: 0, y: 0.8, z: 2 });
  const lift = createNode("lift");
  near(
    portsFor(lift)[1].position.y - portsFor(lift)[0].position.y,
    lift.params.liftHeight,
  );
});

test("路径采样支持边界、重复点、三维长度与合理偏航", () => {
  const points = [
    { x: 0, y: 0, z: 0 },
    { x: 0, y: 0, z: 0 },
    { x: 3, y: 4, z: 0 },
    { x: 3, y: 4, z: 2 },
  ];
  near(pathLength(points), 7);
  pointNear(samplePath(points, -1), points[0]);
  pointNear(samplePath(points, 100), points.at(-1));
  pointNear(samplePath(points, 2.5), { x: 1.5, y: 2, z: 0 });
  near(samplePath(points, 6).yaw, Math.PI / 2);
  assert.deepEqual(samplePath([{ x: 1, y: 2, z: 3 }], 0), {
    x: 1,
    y: 2,
    z: 3,
    yaw: 0,
  });
  assert.throws(() => samplePath(points, NaN));
  assert.throws(() => pathLength([]));
});

test("连接校验拒绝不对齐与已占接口，函数不修改输入", () => {
  const original = createProject();
  const copy = clone(original);
  assert.throws(
    () => connectNodes(original, original.nodes[0].id, original.nodes[1].id),
    /已有连接/,
  );
  let project = disconnectNode(original, original.nodes[1].id);
  assert.equal(project.connections.length, 1);
  project.nodes[1].position.z = 1;
  assert.throws(
    () => connectNodes(project, project.nodes[0].id, project.nodes[1].id),
    /接口未对齐/,
  );
  assert.deepEqual(original, copy);
});

test("吸附移动姿态并建立真实连接，移除旧连接且失败无副作用", () => {
  let project = createProject("empty");
  const anchor = createNode("belt", {
    id: "anchor",
    position: { x: 0, y: 0, z: 0 },
  });
  const moving = createNode("belt", {
    id: "moving",
    position: { x: 3.2, y: 0, z: 0.3 },
    rotation: 0.1,
  });
  project.nodes = [anchor, moving];
  const original = clone(project);
  const snapped = snapNode(project, moving.id);
  assert.ok(snapped.snapped);
  assert.equal(snapped.project.connections.length, 1);
  assert.deepEqual(errors(snapped.project), []);
  assert.deepEqual(project, original);
  const detached = disconnectNode(snapped.project, moving.id);
  detached.nodes[1].position = { x: 40, y: 0, z: 40 };
  const failure = snapNode(detached, moving.id);
  assert.equal(failure.snapped, false);
  assert.deepEqual(failure.project, detached);
  const oldEdgeId = snapped.project.connections[0].id;
  const again = snapNode(snapped.project, moving.id);
  assert.ok(again.snapped);
  assert.equal(again.project.connections.length, 1);
  assert.notEqual(again.project.connections[0].id, oldEdgeId);
});

test("吸附能同时重建设备两端真实连接", () => {
  const project = createProject();
  const scanner = project.nodes[1];
  const detached = disconnectNode(project, scanner.id);
  detached.nodes[1].position.z += 0.2;
  const snapped = snapNode(detached, scanner.id);
  assert.ok(snapped.snapped);
  assert.equal(snapped.project.connections.length, 3);
  assert.deepEqual(errors(snapped.project), []);
});

test("工程检查报告断线、带宽、高度、方向、载荷和场地问题", () => {
  const project = createProject();
  project.nodes[1].position.x += 1;
  project.nodes[1].position.y = 0.2;
  project.nodes[1].rotation = Math.PI / 2;
  project.nodes[1].params.width = 0.6;
  project.simulation.parcelWidth = 0.7;
  project.simulation.parcelWeight = 60;
  project.nodes[3].position.z = 100;
  const codes = new Set(inspectProject(project).map((issue) => issue.code));
  for (const code of [
    "PORT_GAP",
    "HEIGHT_MISMATCH",
    "DIRECTION_MISMATCH",
    "WIDTH_MISMATCH",
    "PARCEL_TOO_WIDE",
    "LOAD_EXCEEDED",
    "OUTSIDE_FLOOR",
  ])
    assert.ok(codes.has(code), code);
  assert.throws(
    () => createSimulation(project),
    (error) => error.code === "SIMULATION_BLOCKED",
  );
});

test("三维距离容差在连接和工程检查中一致，未连分流口明确计作出料口", () => {
  const project = createProject();
  project.nodes[1].position.z += 0.04;
  project.nodes[1].position.y += 0.04;
  assert.ok(errors(project).some((issue) => issue.code === "PORT_GAP"));
  const detached = disconnectNode(project, project.nodes[1].id);
  assert.throws(
    () => connectNodes(detached, project.nodes[0].id, project.nodes[1].id),
    /接口未对齐/,
  );
  const diverter = singleNode("diverter");
  assert.ok(
    inspectProject(diverter).some((issue) => issue.code === "OPEN_BRANCH_EXIT"),
  );
  assert.ok(runSimulation(diverter).metrics.completed > 0);
});

test("工程检查识别孤岛、输送面干涉、过短货物路径与无效转弯/支路几何", () => {
  const project = createProject("empty");
  project.nodes = [createNode("belt"), createNode("roller")];
  const codes = new Set(inspectProject(project).map((issue) => issue.code));
  assert.ok(codes.has("ISOLATED_NODE"));
  assert.ok(codes.has("DISCONNECTED_COMPONENTS"));
  assert.ok(codes.has("EQUIPMENT_OVERLAP"));
  const short = singleNode("belt", { params: { length: 0.6 } });
  short.simulation.parcelLength = 0.7;
  assert.ok(errors(short).some((issue) => issue.code === "PARCEL_TOO_LONG"));
  const curve = singleNode("curve", { params: { length: 0.6, width: 2 } });
  assert.ok(
    errors(curve).some((issue) => issue.code === "INVALID_TURN_GEOMETRY"),
  );
  for (const type of ["merge", "diverter"])
    assert.ok(
      errors(singleNode(type, { params: { length: 0.6, width: 2 } })).some(
        (issue) => issue.code === "INVALID_TRANSFER_GEOMETRY",
      ),
    );
});

test("正式目录收紧参数后，旧方案须重新选型才能仿真", () => {
  const catalog = approvedCatalog();
  catalog.products[0].bounds.length.max = 2.5;
  catalog.products[0].defaults.length = 2.5;
  validateCatalog(catalog);
  const project = createProject();
  assert.ok(
    errors(project, catalog).some(
      (issue) => issue.code === "CATALOG_PARAMETER_RANGE",
    ),
  );
  assert.throws(() => createSimulation(project, { catalog }), /方案检查未通过/);
});

test("无出口闭环阻止运行，不默默把货物移除", () => {
  const project = loopProject();
  assert.ok(
    errors(project).some((issue) => issue.code === "CYCLE_WITHOUT_EXIT"),
  );
  assert.throws(
    () => createSimulation(project),
    (error) => error.code === "SIMULATION_BLOCKED",
  );
});

test("有出口环路达到转运上限时保留在线货物和告警", () => {
  const project = loopProject(true);
  assert.deepEqual(errors(project), []);
  const snapshot = runSimulation(project, { maxHops: 1, eventLimit: 5000 });
  conserved(snapshot);
  assert.ok(snapshot.metrics.wip > 0);
  assert.ok(snapshot.warnings.some((warning) => warning.includes("转运上限")));
  assert.ok(snapshot.events.some((event) => event.type === "hop-limit"));
  assert.ok(snapshot.metrics.waiting > 0);
});

for (const template of ["starter", "sorting", "pallet"])
  test(`${template}模板可批量运行并保持守恒`, () => {
    const project = createProject(template);
    const snapshot = runSimulation(project);
    conserved(snapshot);
    assert.equal(snapshot.time, project.simulation.duration);
    assert.equal(snapshot.finished, true);
    assert.ok(snapshot.metrics.completed > 0);
    assert.equal(
      snapshot.metrics.offered,
      Math.floor(
        (project.simulation.duration * project.simulation.arrivalPerHour) /
          3600,
      ),
    );
  });

test("同种子在60FPS、混合帧长和一次加速下得到完全一致的状态和事件", () => {
  const project = createProject("sorting");
  project.simulation.duration = 73.37;
  project.simulation.arrivalPerHour = 1800;
  const expected = runSimulation(project, { eventLimit: 5000 });
  const sixty = createSimulation(project, { eventLimit: 5000 });
  for (
    let index = 0;
    index < Math.ceil(project.simulation.duration * 60);
    index += 1
  )
    sixty.step(1 / 60);
  assert.deepEqual(sixty.snapshot(), expected);
  const mixed = createSimulation(project, { eventLimit: 5000 });
  const pattern = [0.013, 0.017, 0.31, 1.7, 0, 0.004, 0.063];
  for (let index = 0; !mixed.snapshot().finished; index += 1)
    mixed.step(pattern[index % pattern.length]);
  assert.deepEqual(mixed.snapshot(), expected);
});

test("高到货量和停机背压保持有限容量、设备内及跨边界间距、全程货物守恒", () => {
  const project = createProject();
  project.simulation.duration = 100;
  project.simulation.arrivalPerHour = 9000;
  const simulation = createSimulation(project);
  simulation.setBlocked(project.nodes.at(-1).id, true);
  let snapshot;
  for (let index = 0; index < 600; index += 1) {
    snapshot = simulation.step(0.1);
    conserved(snapshot);
    spacing(project, snapshot);
  }
  assert.ok(snapshot.metrics.waiting > 0);
  assert.ok(snapshot.metrics.maxQueue > 0);
  assert.equal(snapshot.metrics.completed, 0);
  assert.ok(snapshot.nodes.some((node) => node.blockedSeconds > 0));
  simulation.setBlocked(project.nodes.at(-1).id, false);
  for (let index = 0; index < 400; index += 1) {
    snapshot = simulation.step(0.1);
    conserved(snapshot);
    spacing(project, snapshot);
  }
  assert.ok(snapshot.metrics.completed > 0);
});

test("双入口合流均获服务，分流路线使用固定种子且不会因堵塞重抽", () => {
  const project = createProject("sorting");
  project.simulation.duration = 180;
  project.simulation.arrivalPerHour = 1800;
  const merge = project.nodes.find((node) => node.type === "merge");
  const diverter = project.nodes.find((node) => node.type === "diverter");
  const snapshot = runSimulation(project, { eventLimit: 5000 });
  const arrivals = snapshot.events.filter(
    (event) => event.type === "transferred" && event.nodeId === merge.id,
  );
  const main = arrivals.filter((event) => event.entryPort === "in").length;
  const branch = arrivals.filter(
    (event) => event.entryPort === "branch",
  ).length;
  assert.ok(main > 5 && branch > 5);
  assert.ok(Math.abs(main - branch) <= 1);
  const choices = snapshot.events
    .filter(
      (event) => event.type === "transferred" && event.nodeId === diverter.id,
    )
    .map((event) => event.exitPort);
  assert.ok(choices.includes("out") && choices.includes("branch"));
  const another = runSimulation(project, {
    seed: project.simulation.seed + 1,
    eventLimit: 5000,
  });
  const choices2 = another.events
    .filter(
      (event) => event.type === "transferred" && event.nodeId === diverter.id,
    )
    .map((event) => event.exitPort);
  assert.notDeepEqual(choices2, choices);
  const simulated = createSimulation(project);
  const downstream = project.connections
    .filter((edge) => edge.from.nodeId === diverter.id)
    .map((edge) => edge.to.nodeId);
  downstream.forEach((id) => simulated.setBlocked(id, true));
  let parcel;
  for (let i = 0; i < 500 && !parcel; i += 1)
    parcel = simulated
      .step(0.1)
      .parcels.find((item) => item.nodeId === diverter.id);
  assert.ok(parcel);
  const after = simulated.step(15);
  const same = after.parcels.find((item) => item.id === parcel.id);
  assert.equal(same.exitPort, parcel.exitPort);
  assert.equal(same.nodeId, diverter.id);
  conserved(after);
});

test("零到货与完全堵塞源不会凭空产货，reset恢复种子和停机状态", () => {
  const project = singleNode();
  project.simulation.duration = 10;
  project.simulation.arrivalPerHour = 0;
  const snapshot = runSimulation(project);
  conserved(snapshot);
  assert.equal(snapshot.metrics.offered, 0);
  project.simulation.arrivalPerHour = 3600;
  const simulation = createSimulation(project);
  simulation.setBlocked(project.nodes[0].id, true);
  const blocked = simulation.step(10);
  conserved(blocked);
  assert.equal(blocked.metrics.entered, 0);
  assert.equal(blocked.metrics.waiting, 10);
  simulation.reset();
  assert.deepEqual(simulation.step(10), runSimulation(project));
  assert.throws(() => simulation.setBlocked("missing", true));
  assert.throws(() => simulation.setBlocked(project.nodes[0].id, "true"));
  assert.throws(() => simulation.step(-1));
  assert.throws(() => simulation.step(Infinity));
});

test("有限空间容量按货物长度和间距计算，服务时间确实降低通过能力", () => {
  const project = singleNode("buffer", {
    params: { length: 2, capacity: 100 },
  });
  project.simulation.duration = 60;
  project.simulation.arrivalPerHour = 3000;
  assert.equal(createSimulation(project).snapshot().nodes[0].capacity, 3);
  const fast = singleNode("scanner", { params: { serviceSeconds: 0 } });
  fast.simulation.duration = 120;
  fast.simulation.arrivalPerHour = 3000;
  const slow = clone(fast);
  slow.nodes[0].params.serviceSeconds = 8;
  assert.ok(
    runSimulation(fast).metrics.completed >
      runSimulation(slow).metrics.completed,
  );
});

test("BOM按完整配置分组，长度变化不会错误合并单价", () => {
  const project = createProject("empty");
  project.nodes = [
    createNode("belt", { params: { length: 3 } }),
    createNode("belt", { params: { length: 3 } }),
    createNode("belt", { params: { length: 4 } }),
  ];
  const lines = buildBOM(project);
  assert.equal(lines.length, 2);
  assert.equal(lines[0].quantity, 2);
  assert.equal(lines[0].lengthM, 6);
  assert.equal(lines[0].totalMinor, lines[0].unitMinor * 2);
  assert.notEqual(lines[0].unitMinor, lines[1].unitMinor);
  assert.equal(lines.flatMap((line) => line.nodeIds).length, 3);
});

test("金额使用整数分与十进制半入，避免1.005类二进制误差", () => {
  const project = singleNode("belt", { params: { length: 1.005 } });
  const catalog = clone(DEFAULT_CATALOG);
  catalog.products[0].pricing = {
    basis: "meter",
    baseMinor: 0,
    perMeterMinor: 100,
  };
  project.quote = {
    taxRate: 0.13,
    discountRate: 0.5,
    freight: 1,
    installation: 2,
    currency: "CNY",
  };
  const quote = calculateQuote(project, catalog);
  assert.equal(quote.lines[0].unitMinor, 101);
  assert.equal(quote.knownSubtotalMinor, 101);
  assert.equal(quote.discountMinor, 51);
  assert.equal(quote.taxMinor, 7);
  assert.equal(quote.totalMinor, 60);
  for (const key of [
    "knownSubtotalMinor",
    "discountMinor",
    "taxMinor",
    "freightMinor",
    "installationMinor",
    "totalMinor",
  ])
    assert.ok(Number.isSafeInteger(quote[key]));
  assert.equal(money(101), "¥1.01");
  assert.equal(money(null), "待核价");
  assert.equal(money(-125), "-¥1.25");
  assert.equal(money(Number.MAX_SAFE_INTEGER), "¥90,071,992,547,409.91");
  assert.throws(() => money(1.5));
});

test("未知单价不当作零，完整总价null且保留已知部分和演示身份", () => {
  const project = createProject();
  const catalog = clone(DEFAULT_CATALOG);
  catalog.products.find(
    (product) => product.type === "belt",
  ).pricing.perMeterMinor = null;
  const quote = calculateQuote(project, catalog);
  assert.equal(quote.status, "INCOMPLETE");
  assert.equal(quote.demo, true);
  assert.equal(quote.totalMinor, null);
  assert.equal(quote.pendingCount, 1);
  assert.ok(quote.knownSubtotalMinor > 0);
  const line = quote.lines.find((item) => item.type === "belt");
  assert.equal(line.unitMinor, null);
  assert.equal(line.totalMinor, null);
  assert.equal(line.pending, true);
  assert.ok(quote.notes.some((note) => note.includes("已知部分")));
  const free = singleNode("curve");
  const freeCatalog = approvedCatalog();
  freeCatalog.products.find(
    (product) => product.type === "curve",
  ).pricing.baseMinor = 0;
  const freeQuote = calculateQuote(free, freeCatalog);
  assert.equal(freeQuote.totalMinor, 0);
  assert.equal(freeQuote.pendingCount, 0);
  assert.equal(freeQuote.status, "READY");
});

test("演示与正式预算状态沿用已核准目录，不会根据有价自动批准", () => {
  const project = createProject();
  const demo = calculateQuote(project);
  assert.equal(demo.status, "DEMO");
  assert.equal(demo.demo, true);
  assert.equal(demo.approvedBy, null);
  const approved = calculateQuote(project, approvedCatalog());
  assert.equal(approved.status, "READY");
  assert.equal(approved.demo, false);
  assert.equal(approved.catalogStatus, "approved");
  assert.equal(approved.approvedBy, "test-fixture");
  assert.deepEqual(approved.projectSnapshot, project);
});

test("CSV保留中文与未知价并防止客户名、目录名称、型号触发表格公式", () => {
  const project = singleNode();
  project.name = '=HYPERLINK("https://example.invalid","x")';
  const catalog = clone(DEFAULT_CATALOG);
  catalog.products[0].name = "@SUM(1,2)";
  catalog.products[0].sku = "\t=1+1";
  catalog.products[0].pricing.baseMinor = null;
  const csv = quoteToCsv(calculateQuote(project, catalog));
  assert.ok(csv.startsWith("\uFEFF"));
  assert.ok(csv.includes('"\'=HYPERLINK(""https://example.invalid"",""x"")"'));
  assert.ok(csv.includes('"\'@SUM(1,2)"'));
  assert.ok(csv.includes('"\'\t=1+1"'));
  assert.ok(csv.includes("待核价"));
  assert.ok(csv.includes("INCOMPLETE"));
});

test("CPQ输出为版本化需求文件，来源、型号和单位完整，未发送生产", () => {
  const project = createProject("sorting");
  const quote = calculateQuote(project);
  const request = projectToCpqRequest(project, quote);
  assert.equal(request.schemaVersion, "studio-cpq-request/1");
  assert.equal(request.kind, "requirements-request");
  assert.equal(request.devices.length, project.nodes.length);
  assert.equal(request.connections.length, project.connections.length);
  assert.ok(
    request.devices.every((device) => device.requestedSku.startsWith("DEMO-")),
  );
  assert.equal(request.budget.amountUnit, "minor");
  assert.equal(request.budget.demo, true);
  assert.equal(request.catalog.source, DEFAULT_CATALOG.source);
  assert.equal(request.requiresCommercialApproval, true);
  assert.equal(request.integration.sentToProduction, false);
  const changed = clone(project);
  changed.nodes[0].params.length += 1;
  assert.throws(() => projectToCpqRequest(changed, quote), /重新计算/);
  const fees = clone(project);
  fees.quote.taxRate = 0.09;
  assert.throws(() => projectToCpqRequest(fees, quote), /重新计算/);
  assert.throws(() => projectToCpqRequest(createProject(), quote), /同一项目/);
});

test("金额与仿真计算不会修改原始项目或活动目录", () => {
  const project = createProject("sorting");
  const catalog = approvedCatalog();
  const projectCopy = clone(project);
  const catalogCopy = clone(catalog);
  calculateQuote(project, catalog);
  runSimulation(project, { catalog, duration: 20 });
  assert.deepEqual(project, projectCopy);
  assert.deepEqual(catalog, catalogCopy);
});
