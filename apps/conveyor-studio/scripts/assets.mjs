import * as THREE from "three";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { deflateSync, crc32 } from "node:zlib";
import { fileURLToPath } from "node:url";
import { assetDefinitions } from "../shared/assets.mjs";
import { loadAsset } from "../src/scene/assets.mjs";
import { createMaterials, disposeMaterials } from "../src/scene/models.mjs";
import { disposeGroupGeometry } from "../src/scene/geometry.mjs";

const output = new URL("../test-results/assets/", import.meta.url);
const digest = (data) => createHash("sha256").update(data).digest("hex");
const u32 = (n) => {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
};
function chunk(type, data) {
  const bytes = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([u32(data.length), bytes, u32(crc32(bytes))]);
}

// Orthographic z-buffer, independent of browser, driver and WebGL availability.
function thumbnail(group) {
  const w = 256, h = 176;
  const rows = Buffer.alloc((4 * w + 1) * h);
  const depths = new Float64Array(w * h).fill(-Infinity);
  const view = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.52, -0.65, 0));
  const box = new THREE.Box3().setFromObject(group).applyMatrix4(view);
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const scale = 0.94 * Math.min(w / size.x, h / size.y);
  group.traverseVisible((mesh) => {
    if (!mesh.isMesh || mesh.material.transparent || mesh.userData.portId) return;
    const pose = new THREE.Matrix4();
    for (let instance=0; instance<(mesh.isInstancedMesh ? mesh.count : 1);instance++) {
      if (mesh.isInstancedMesh) mesh.getMatrixAt(instance,pose);
      draw(mesh, pose.clone().premultiply(mesh.matrixWorld));
    }
  });
  function draw(mesh, world) {
    const pos = mesh.geometry.attributes.position;
    const color = mesh.material.color.clone().convertLinearToSRGB();
    const point = (i) => {
      const v = new THREE.Vector3().fromBufferAttribute(pos, mesh.geometry.index?.getX(i) ?? i)
        .applyMatrix4(world).applyMatrix4(view).sub(center).multiplyScalar(scale);
      return v.set(w / 2 + v.x, h / 2 - v.y, v.z);
    };
    for (let i = 0; i < (mesh.geometry.index?.count ?? pos.count); i += 3) {
      const a = point(i), b = point(i + 1), c = point(i + 2);
      const u = b.clone().sub(a), v = c.clone().sub(a);
      const normal = new THREE.Vector3().crossVectors(u, v);
      if (normal.z >= -1e-8) continue;
      const light = 0.57 + 0.42 * normal.dot(new THREE.Vector3(-0.3, 0.7, -0.64)) / normal.length();
      const rgb = color.toArray().map((n) => Math.round(255 * n * light));
      for (let y = Math.max(0, Math.ceil(Math.min(a.y,b.y,c.y))); y <= Math.min(h-1, Math.max(a.y,b.y,c.y)); y++)
        for (let x = Math.max(0, Math.ceil(Math.min(a.x,b.x,c.x))); x <= Math.min(w-1, Math.max(a.x,b.x,c.x)); x++) {
          const s = ((x-a.x)*v.y - (y-a.y)*v.x) / normal.z;
          const t = ((y-a.y)*u.x - (x-a.x)*u.y) / normal.z;
          if (s < 0 || t < 0 || s+t > 1) continue;
          const z = a.z + s*u.z + t*v.z;
          const index = y*w+x;
          if (z <= depths[index]) continue;
          depths[index] = z;
          rows.set([...rgb,255], index*4 + y + 1);
        }
    }
  }
  return Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"),
    chunk("IHDR", Buffer.concat([u32(w),u32(h),Buffer.from([8,6,0,0,0])])),
    chunk("IDAT", deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]);
}

export async function buildDirectory() {
  const files = new Map();
  const materials = createMaterials();
  const assets = [];
  try {
    for (const { id } of assetDefinitions) {
      const versions = [];
      for (const quality of ["full", "compact"]) {
        const { group, descriptor } = loadAsset(id, materials, { quality });
        try {
          let triangles = 0;
          group.traverse((mesh) => {
            if (!mesh.geometry) return;
            const { attributes, index } = mesh.geometry;
            if (!attributes.position.array.every(Number.isFinite)) throw new Error(id + " 顶点无效");
            triangles += (index?.count ?? attributes.position.count) / 3 * (mesh.isInstancedMesh ? mesh.count : 1);
          });
          const name = id + "." + quality + ".png";
          const bytes = thumbnail(group);
          files.set(name, bytes);
          versions.push({ ...descriptor, triangles, thumbnail: name, sha256: digest(bytes) });
        } finally {
          disposeGroupGeometry(group);
        }
      }
      assets.push({ id, versions });
    }
  } finally {
    disposeMaterials(materials);
  }
  files.set("catalog.json", Buffer.from(JSON.stringify({ schemaVersion: "studio-assets/2", assets }, null, 2) + "\n"));
  return files;
}

export function verifyDirectory(actual, expected) {
  const data = JSON.parse(actual.get("catalog.json"));
  if (new Set(data.assets.map((a) => a.id)).size !== data.assets.length)
    throw new Error("资产编号重复");
  for (const [name, bytes] of expected) {
    if (!actual.has(name)) throw new Error("缺少文件 " + name);
    if (!bytes.equals(actual.get(name))) throw new Error("尺寸、端口、模型或文件与生成结果不符 " + name);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = await buildDirectory();
  const check = process.argv.includes("--check");
  if (!check) await mkdir(output, { recursive: true });
  const actual = new Map();
  for (const [name, bytes] of files) {
    const url = new URL(name, output);
    if (!check) await writeFile(url, bytes);
    actual.set(name, await readFile(url));
  }
  verifyDirectory(actual, files);
  console.log(files.size - 1, "个精度版本及缩略图已校验", digest(files.get("catalog.json")));
}
