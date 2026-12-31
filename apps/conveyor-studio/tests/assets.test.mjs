import test from "node:test";
import assert from "node:assert/strict";
import { buildDirectory, verifyDirectory } from "../scripts/assets.mjs";
import { disposeGroupGeometry } from "../src/scene/geometry.mjs";
import { loadAsset } from "../src/scene/assets.mjs";
import { createMaterials, disposeMaterials, ModelCache } from "../src/scene/models.mjs";
import { createNode, createProject, inspectProject } from "../shared/project.mjs";
import { calculateQuote } from "../shared/quote.mjs";
import { DEFAULT_CATALOG } from "../shared/catalog.mjs";

test("资产目录逐字复核端口、外廓、文件和编号", async () => {
  const files = await buildDirectory();
  const data = JSON.parse(files.get("catalog.json"));
  assert.equal(data.assets.length, 21);
  for (const { versions: [full, compact] } of data.assets) {
    assert.ok(full.triangles > compact.triangles, full.id);
    assert.deepEqual(full.ports, compact.ports);
    assert.ok(full.bounds.min[1] >= -0.00001);
  }
  const copy = new Map(files);
  copy.delete(data.assets[0].versions[0].thumbnail);
  assert.throws(() => verifyDirectory(copy, files), /缺少/);
  for (const mutate of [
    (a) => a.push(a[0]),
    (a) => a[0].versions[0].ports[0].position.x++,
    (a) => a[0].versions[0].bounds.max[1] = -2,
  ]) {
    const damaged = structuredClone(data);
    mutate(damaged.assets);
    const changed = new Map(files);
    changed.set("catalog.json", Buffer.from(JSON.stringify(damaged, null, 2) + "\n"));
    assert.throws(() => verifyDirectory(changed, files), /重复|不符/);
  }
  assert.throws(() => loadAsset("missing"), /未注册/);
  assert.throws(() => loadAsset("studio.belt", null, { params: { length: -1 } }), /length/);
  assert.throws(() => createNode("lift", { assetId: "studio.chain" }), /类型/);
});

test("同参数异构设备不共用网格或报价，核准目录按资产匹配", () => {
  const p = createProject("empty");
  p.nodes = ["studio.chain", "studio.telescopic", "studio.belt"].map(
    (assetId) => createNode("belt", { assetId }),
  );
  const materials = createMaterials();
  const cache = new ModelCache(materials);
  const models = p.nodes.map((n) => cache.acquire(n));
  assert.equal(cache.entries.size, 3);
  const duplicate = cache.acquire(p.nodes[0]);
  cache.release(duplicate);
  cache.release(duplicate);
  assert.equal(cache.entries.size, 3);
  models.forEach((g) => cache.release(g));
  disposeMaterials(materials);
  assert.ok(inspectProject(p).some((issue) => issue.code === "CHAIN_SUPPORT"));
  p.simulation.parcelWidth = 0.6;
  assert.ok(!inspectProject(p).some((issue) => issue.code === "CHAIN_SUPPORT"));
  const quote = calculateQuote(p);
  assert.equal(quote.lines.length, 3);
  assert.equal(quote.pendingCount, 2);
  assert.equal(quote.totalMinor, null);
  const catalog = structuredClone(DEFAULT_CATALOG);
  catalog.products[0].assetId = "studio.chain";
  assert.deepEqual(calculateQuote(p,catalog).lines.map((l) => l.pending), [false,true,true]);
  catalog.products[0].bounds.length.min = 3;
  p.nodes[0].params.length = 2;
  assert.equal(calculateQuote(p,catalog).lines[0].unitMinor, null);
});

test("CPQ 文件往返按受信目录独立重算，拒绝金额、单位、SKU 和版本漂移", async () => {
  const { projectToCpqRequest, reconcileCpqRequest } = await import("../shared/quote.mjs");
  const p = createProject("sorting");
  Object.assign(p.quote, {freight:1925, installation:293, discountRate:0.031});
  const quote = calculateQuote(p);
  const request = JSON.parse(JSON.stringify(projectToCpqRequest(p,quote)));
  const result = reconcileCpqRequest(request,DEFAULT_CATALOG);
  assert.deepEqual(result.lines,quote.lines);
  assert.equal(result.sentToProduction,false);
  for (const change of [
    r=>r.budget.totalMinor++, r=>r.terms.freight++, r=>r.project.units.length="mm",
    r=>r.devices[0].requestedSku="other", r=>r.catalog.version="other",
    r=>r.devices[0].id=r.devices[1].id, r=>delete r.terms,
  ]) {
    const copy=structuredClone(request);
    change(copy);
    assert.throws(()=>reconcileCpqRequest(copy,DEFAULT_CATALOG));
  }
});

test("定距辊道参数驱动辊数、半径及报价，拒绝缺项和不整除的长度", () => {
  const m = createMaterials();
  const params = { length: 2.4, rollerPitch: 0.1, rollerDiameter: 0.064 };
  const {group,node,descriptor} = loadAsset("studio.roller",m,{params});
  disposeGroupGeometry(group);
  assert.equal(descriptor.motion[0].count,24);
  assert.equal(descriptor.motion[0].radius,0.032);
  for(const bad of [{rollerPitch:0.1},{rollerDiameter:0.064},
    {...params,length:2.41},{...params,rollerDiameter:0.1}])
    assert.throws(()=>createNode("roller",{params:bad}));
  assert.throws(()=>createNode("belt",{params}));
  const p = createProject("empty");
  p.nodes=[node];
  assert.equal(calculateQuote(p).totalMinor,null);
  const book = structuredClone(DEFAULT_CATALOG);
  const line=book.products.find(l=>l.type==="roller");
  Object.assign(line.defaults,params);
  for(const key of ["rollerPitch","rollerDiameter"])
    line.bounds[key]={min:params[key],max:params[key],step:0.001};
  assert.ok(calculateQuote(p,book).totalMinor>0);
  p.nodes=[createNode("roller")];
  assert.equal(calculateQuote(p,book).totalMinor,null);
  assert.ok(inspectProject(p,book).some(d=>d.code==="CATALOG_PARAMETER_RANGE"));
  disposeMaterials(m);
});
