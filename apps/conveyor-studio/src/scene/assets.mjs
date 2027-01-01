import { assetDefinitions } from "../../shared/assets.mjs";
import { getProduct, optionalBounds } from "../../shared/catalog.mjs";
import { createNode, portsFor } from "../../shared/project.mjs";
import { createModel } from "./models.mjs";

export function loadAsset(id, materials, { params = {}, quality = "full" } = {}) {
  const spec = assetDefinitions.find((entry) => entry.id === id);
  if (!spec) throw new Error("未注册的三维资产");
  if (!["full", "compact"].includes(quality)) throw new Error("不支持的模型精度");
  const node = createNode(spec.type, { assetId: id, label: spec.name, params });
  const { length, width } = node.params;
  if (node.type === "curve" && length <= width / 2 + 0.05)
    throw new Error("转弯半径不足");
  if (["merge", "diverter"].includes(node.type) && length < width + 0.1)
    throw new Error("侧向接口空间不足");
  const group = createModel(node, materials, quality);
  const product = getProduct(node.type);
  const source=["belt","sbcb","telescopic","singulator","trcb","mrca","srca"].includes(spec.family)?"line-parts":
    ["brca","dsyz","rssa"].includes(spec.family)?"junction":spec.family==="lsl"?"carriers":
    ["roller","lrca"].includes(spec.family)?"roller":["lift","lsw"].includes(spec.family)?"lift":"models";
  const descriptor = {
    ...spec, version: spec.family==="lsl"?"2.6.0":["merge","diverter","scanner"].includes(spec.family)?"2.0.1":spec.family==="lsw"?"2.5.0":spec.family==="lrca"?"2.2.1":spec.family==="lift"?"2.1.1":spec.family==="roller"?"2.1.0" : source==="models"?"2.0.0":"2.2.0", quality,
    unit: "m", up: "+Y", forward: "+X", origin: "base-center",
    bounds: group.userData.machineBounds, editorBounds: group.userData.bounds, parameters: node.params, ranges: { ...product.bounds, ...optionalBounds[spec.type] },
    ports: portsFor(node), motion: group.userData.motion,
    source: "src/scene/"+source+".mjs", license: "MIT", approval: "planning-only",
    uses: ["display", "planning", "simulation"],
  };
  return { group, descriptor, node };
}
