import {seriesById} from "./series.mjs";
import { PRODUCTS } from "./catalog.mjs";

// Leave the eight v1 transport behaviours intact. Equipment families can share
// a transport behaviour without sharing a price or a geometric prototype.
export const variants = Object.freeze({
  "studio.chain": { type: "belt", family: "chain", name: "双轨链条输送机" },
  "studio.telescopic": { type:"belt", family:"telescopic", name:seriesById["studio.telescopic"].name },
  ...Object.fromEntries(Object.entries(seriesById).filter(([id])=>id!=="studio.telescopic").map(([id,{type,name}])=>
    [id,{type,family:id.slice(7),name}])),
});
export function assetFor(node) {
  const variant = Object.hasOwn(variants, node.assetId) && variants[node.assetId];
  if ((variant && node.type !== variant.type) || (!variant && node.assetId?.startsWith("studio.") && node.assetId !== "studio." + node.type)) throw new Error("资产与输送类型不匹配");
  return variant || { type: node.type, family: node.type };
}

export const assetDefinitions = [
  ...PRODUCTS.map(({ type, name }) => ({ id: "studio." + type, type, family: type, name })),
  ...Object.entries(variants).map(([id, variant]) => ({ id, ...variant })),
];

export function rollerLayout({length, rollerPitch, rollerDiameter}) {
  const count = rollerPitch ? Math.round(length / rollerPitch) : Math.max(2, Math.ceil(length / 0.16));
  return { count, radius: (rollerDiameter ?? 0.076) / 2, pitch: length / count };
}
export const chainOffset = (width) => width * 0.29;
