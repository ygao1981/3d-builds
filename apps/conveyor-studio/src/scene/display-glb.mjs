import { Box3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

function release(scene) {
  const resources = new Set();
  scene.traverse(({geometry, material}) => {
    if (geometry) resources.add(geometry);
    for (const mat of Array.isArray(material) ? material : material ? [material] : []) {
      resources.add(mat);
      for (const value of Object.values(mat)) if (value?.isTexture) resources.add(value);
    }
  });
  scene.removeFromParent();
  for (const resource of resources) {
    resource.dispose();
    if (resource.isTexture) resource.image?.close?.();
  }
}

/** The host supplies its trusted prepare-assets index, never a project URL. */
export async function loadDisplayGlb(index, id, signal) {
  const matches = index.models.filter((m) => m.id === id);
  const entry = matches[0];
  if (index.schemaVersion !== 1 || matches.length !== 1 ||
      !index.source?.revision || !index.source.license || !entry.attribution ||
      !/^[a-zA-Z0-9_-]+\.glb$/.test(entry.file))
    throw new Error("展示模型未安装、编号重复或来源不完整");
  const url = import.meta.env.BASE_URL + "simready/" + entry.file;
  const response = await fetch(url, {signal, mode:"same-origin", redirect:"error"});
  if (!response.ok) throw new Error("无法读取展示模型，请重新准备资产");
  const data = await response.arrayBuffer();
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256",data));
  const sha256 = Array.from(digest, (b) => b.toString(16).padStart(2,"0")).join("");
  if (data.byteLength !== entry.bytes || sha256 !== entry.sha256)
    throw new Error("展示模型内容与登记指纹不一致");
  signal?.throwIfAborted();
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const {scene} = await loader.parseAsync(data,"");
  try {
    signal?.throwIfAborted();
    const box = new Box3().setFromObject(scene, true);
    const bounds = {min:box.min.toArray(), max:box.max.toArray()};
    if (box.isEmpty() || ![...bounds.min,...bounds.max].every(Number.isFinite))
      throw new Error("展示模型没有有效几何");
    return { group:scene, descriptor:{
      id, source:index.source, attribution:entry.attribution, sha256,
      approval:"display-only", unit:"m", up:"+Y", origin:"source",
      bounds, ports:[], motion:[],
    }, dispose:()=>release(scene) };
  } catch(error) {
    release(scene);
    throw error;
  }
}
