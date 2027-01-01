import { installedLift } from "./installed-lift.mjs";
import { carriers } from "./carriers.mjs";
import { junction } from "./junction.mjs";
import { beltDeck,specialtyRollers } from "./line-parts.mjs";
import { createLiftAssembly } from "./lift.mjs";
import { createRollerAssembly, rollerMaterials } from "./roller.mjs";
import { assetFor, chainOffset, rollerLayout } from "../../shared/assets.mjs";
import * as THREE from "three";
import {
  pathFor,
  pathLength,
  samplePath,
  portsFor,
} from "../../shared/project.mjs";
import {
  GeometryBatch,
  arrowGeometry,
  disposeGroupGeometry,
} from "./geometry.mjs";

function surfaceTexture() {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#89949d";
  ctx.fillRect(0, 0, 128, 128);
  for (let x = 0; x < 128; x += 4) {
    ctx.fillStyle = x % 8 ? "#8e98a1" : "#808c96";
    ctx.fillRect(x, 0, 1, 128);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 2);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createMaterials() {
  const surface = surfaceTexture();
  const standard = (color, metalness = 0.2, roughness = 0.6, other = {}) =>
    new THREE.MeshStandardMaterial({ color, metalness, roughness, ...other });
  const materials = {
    ...rollerMaterials(),
    tread: standard("#396b73",0.08,0.56),
    grip: standard("#2c685e",0.05,0.66,{map:surface}),
    frame: standard("#7c919f", 0.55, 0.46),
    rail: standard("#cedce3", 0.7, 0.32),
    steel: standard("#b2c4ce", 0.76, 0.26),
    belt: standard("#24333f", 0.04, 0.86, { map: surface }),
    traceBand:new THREE.MeshStandardMaterial({color:"#00d5e6",emissive:"#006878"}),
    rubber: standard("#26333b", 0.02, 0.84),
    blue: standard("#205673", 0.4, 0.4),
    safety: standard("#e9a431", 0.18, 0.45),
    light: standard("#50c5a2", 0.1, 0.25, {
      emissive: "#1b7457",
      emissiveIntensity: 0.65,
    }),
    sensor: standard("#202b37", 0.35, 0.33),
    flow: new THREE.MeshBasicMaterial({
      color: "#97b6c2",
      transparent: true,
      opacity: 0.7,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
    glass: standard("#41bada", 0.04, 0.24, {
      transparent: true,
      opacity: 0.12,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    selected: new THREE.MeshBasicMaterial({
      color: "#f38a35",
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
    hover: new THREE.MeshBasicMaterial({
      color: "#428eb8",
      transparent: true,
      opacity: 0.7,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
    input: standard("#3d98cc", 0.16, 0.42, {
      emissive: "#173f59",
      emissiveIntensity: 0.2,
    }),
    output: standard("#4da98b", 0.16, 0.42, {
      emissive: "#164d3a",
      emissiveIntensity: 0.2,
    }),
  };
  return materials;
}

export function disposeMaterials(materials) {
  const textures = new Set();
  for (const material of Object.values(materials)) {
    for (const value of Object.values(material))
      if (value?.isTexture) textures.add(value);
    material.dispose();
  }
  for (const texture of textures) texture.dispose();
}

// The standalone asset has a local base. The installed model also needs
// floor-reaching supports when the project raises an entire roller run.
function floorDrop(node) {
  return node.type==="roller"||node.type==="belt"||node.type==="curve"||
    ["studio.lsl","studio.lsw","studio.dsyz","studio.brca","studio.rssa"].includes(node.assetId)
    ? Math.max(0,node.position.y) : 0;
}

export function modelKey(node, quality = "full") {
  const p = node.params;
  return JSON.stringify([
    assetFor(node).family,
    p.length,
    p.width,
    p.height,
    p.liftHeight ?? 0,
    p.liftMode ?? 1,
    floorDrop(node),
    p.rollerPitch, p.rollerDiameter, p.turnAngle, p.rise, p.landing, p.branchAngle,
    quality,
  ]);
}

function pointAt(path, distance) {
  return samplePath(path, Math.max(0, Math.min(pathLength(path), distance)));
}

function trimPath(path, start, end) {
  const length = pathLength(path);
  const from = Math.min(length, Math.max(0, start));
  const to = Math.max(from, length - Math.max(0, end));
  if (to - from < 1e-4) return [];
  const result = [pointAt(path, from)];
  let travelled = 0;
  for (let i = 1; i < path.length; i += 1) {
    travelled += Math.hypot(
      path[i].x - path[i - 1].x,
      path[i].y - path[i - 1].y,
      path[i].z - path[i - 1].z,
    );
    if (travelled > from && travelled < to) result.push(path[i]);
  }
  result.push(pointAt(path, to));
  return result;
}

function support(batch, at, width, compact) {
  const half = width * 0.42;
  const legTop = at.y - 0.19;
  if (legTop <= 0.08) return;
  for (const side of [-1, 1]) {
    const x = at.x - Math.sin(at.yaw) * half * side;
    const z = at.z + Math.cos(at.yaw) * half * side;
    batch.box(
      "frame",
      x,
      (legTop + 0.07) / 2,
      z,
      0.075,
      legTop - 0.07,
      0.075,
      at.yaw,
    );
    batch.box("rubber", x, 0.035, z, 0.17, 0.07, 0.16, at.yaw);
    if (!compact) batch.box("steel", x, 0.085, z, 0.047, 0.07, 0.047, at.yaw);
  }
  batch.box(
    "frame",
    at.x,
    Math.max(0.17, legTop * 0.35),
    at.z,
    0.055,
    0.055,
    width * 0.9,
    at.yaw,
  );
}

function motor(batch, at, width) {
  const offset = width / 2 + 0.16;
  const x = at.x - Math.sin(at.yaw) * offset;
  const z = at.z + Math.cos(at.yaw) * offset;
  batch.box("blue", x, at.y - 0.14, z, 0.25, 0.21, 0.2, at.yaw);
  batch.cylinder(
    "blue",
    x - 0.14 * Math.sin(at.yaw),
    at.y - 0.14,
    z + 0.14 * Math.cos(at.yaw),
    0.095,
    0.19,
    at.yaw,
  );
  for (let i = 0; i < 4; i += 1) {
    const delta = (i - 1.5) * 0.035;
    batch.box(
      "steel",
      x + Math.cos(at.yaw) * delta,
      at.y - 0.028,
      z,
      0.012,
      0.011,
      0.15,
      at.yaw,
    );
  }
}

function railSegments(path, width, openSide = 0) {
  if (!openSide) return [{ path, sides: [-1, 1] }];
  // The branch attaches to the trunk's side face, so its mouth has no rail.
  const p = path[0],
    last = path[path.length - 1];
  const gap = Math.min(width / 2 + 0.035, (last.x - p.x) / 2 - 0.02);
  return [
    { path, sides: [-openSide] },
    { path: [p, { x: -gap, y: p.y, z: p.z }], sides: [openSide] },
    { path: [{ x: gap, y: p.y, z: p.z }, last], sides: [openSide] },
  ];
}

function addRun(
  batch,
  path,
  width,
  { family, rollers = false, compact = false, openSide = 0, arrows = true } = {},
) {
  if (path.length < 2) return;
  const distance = pathLength(path);
  const chain = family === "chain";
  const telescopic = family === "telescopic";
  if (chain) {
    for (const side of [-1, 1]) {
      const z = side * chainOffset(width);
      batch.box("frame", 0, path[0].y - 0.119, z, distance, 0.15, 0.1);
      batch.box("rubber", 0, path[0].y - 0.026, z, distance, 0.04, 0.067);
      const links = Math.ceil(distance / (compact ? 0.16 : 0.08));
      for (let i = 0; i < links; i++)
        batch.box("steel", distance * ((i + 0.5) / links - 0.5),
          path[0].y - 0.006, z, distance / links * 0.83, 0.012, 0.06);
    }
    for (const end of [-1, 1])
      batch.cylinder("steel", end * (distance / 2 - 0.055), path[0].y - 0.095, 0, 0.034, width);
  } else {
    batch.ribbon(
      "frame",
      path,
      -width / 2 - 0.032,
      width / 2 + 0.032,
      -0.09,
      0.105,
    );
    batch.ribbon(
      rollers ? "rubber" : "belt",
      path,
      -width / 2,
      width / 2,
      rollers ? -0.07 : 0,
      rollers ? 0.055 : 0.065,
    );
  }
  if (telescopic) {
    for (const side of [-1, 1]) {
      for (let stage = 0; stage < 3; stage++) {
        const x = distance * (stage - 1) / 3;
        const z = side * (width / 2 + 0.09 - stage * 0.025);
        batch.box("blue", x, path[0].y - 0.13, z, distance / 3, 0.22 - stage * 0.04, 0.055);
        batch.box("safety", x + distance / 6 - 0.035, path[0].y - 0.13,
          z + side * 0.03, 0.06, 0.12, 0.008);
      }
    }
  }
  for (const rail of railSegments(path, width, openSide)) {
    for (const side of rail.sides) {
      const offset = side * (width / 2 + 0.025);
      batch.ribbon(
        "rail",
        rail.path,
        offset - 0.018,
        offset + 0.018,
        0.055,
        0.14,
      );
    }
  }
  const supportCount = telescopic ? 2 : Math.max(2, Math.ceil(distance / 2.2) + 1);
  for (let i = 0; i < supportCount; i += 1) {
    const d =
      0.18 +
      ((Math.max(0.18, distance - 0.18) - 0.18) * i) / (supportCount - 1);
    const at = pointAt(path, telescopic ? distance * (0.08 + i * 0.24) : d);
    support(batch, at, width, compact);
    if (chain) batch.box("frame", at.x, at.y - 0.185, 0, 0.08, 0.04, width);
  }
  if (rollers) {
    const { count, radius: rollerRadius } = rollers;
    for (let i = 0; i < count; i += 1) {
      const at = pointAt(path, (distance * (i + 0.5)) / count);
      batch.cylinder(
        "steel",
        at.x,
        at.y - rollerRadius,
        at.z,
        rollerRadius,
        Math.max(0.08, width - 0.055),
        at.yaw,
        compact ? 8 : 12,
      );
      if (!compact) {
        for (const side of [-1, 1]) {
          const offset = side * (width / 2 - 0.045);
          batch.cylinder(
            "rubber",
            at.x - Math.sin(at.yaw) * offset,
            at.y - rollerRadius,
            at.z + Math.cos(at.yaw) * offset,
            rollerRadius,
            0.025,
            at.yaw,
            8,
          );
        }
      }
    }
  } else if (!chain) {
    for (const at of [
      pointAt(path, 0.07),
      pointAt(path, Math.max(0, distance - 0.07)),
    ]) {
      batch.cylinder(
        "steel",
        at.x,
        at.y - 0.047,
        at.z,
        0.046,
        width + 0.04,
        at.yaw,
        12,
      );
    }
  }
  if (arrows) {
    const count = Math.max(1, Math.floor(distance / 1.5));
    for (let i = 0; i < count; i += 1) {
      const at = pointAt(path, (distance * (i + 0.5)) / count);
      batch.add(
        "flow",
        arrowGeometry(
          at.x,
          at.y + 0.012,
          at.z,
          at.yaw,
          Math.min(width * 0.35, 0.27), at.pitch,
        ),
      );
    }
  }
  motor(batch, pointAt(path, Math.max(0.12, distance - 0.3)), width);
  // Photoelectric sensor and its bracket, positioned above the real belt.
  const sensor = pointAt(path, Math.max(0.18, distance - 0.5));
  const sx = sensor.x + Math.sin(sensor.yaw) * (width / 2 + 0.065);
  const sz = sensor.z - Math.cos(sensor.yaw) * (width / 2 + 0.065);
  batch.box("steel", sx, sensor.y + 0.06, sz, 0.032, 0.16, 0.032, sensor.yaw);
  batch.box("sensor", sx, sensor.y + 0.14, sz, 0.065, 0.06, 0.08, sensor.yaw);
  batch.box("light", sx, sensor.y + 0.174, sz, 0.03, 0.012, 0.04, sensor.yaw);
}

function addScanner(batch, node) {
  const { width, height } = node.params;
  const clear = Math.max(0.7, width * 0.78);
  const z = width / 2 + 0.14;
  for (const side of [-1, 1]) {
    batch.box("blue", 0, height + clear / 2, side * z, 0.25, clear, 0.17);
    batch.box(
      "rail",
      0,
      height + clear * 0.45,
      side * z - side * 0.09,
      0.16,
      clear * 0.75,
      0.025,
    );
    batch.box("safety", 0, height + 0.11, side * z, 0.26, 0.16, 0.185);
  }
  batch.box("blue", 0, height + clear, 0, 0.27, 0.19, width + 0.45);
  batch.box("sensor", 0, height + clear - 0.135, 0, 0.1, 0.09, 0.2);
  batch.box("light", 0.15, height + clear + 0.02, z, 0.035, 0.07, 0.065);
  batch.box(
    "glass",
    0,
    height + clear - 0.19,
    0,
    0.018,
    0.02,
    0.17,
  );
}

function addTransfer(batch, node) {
  const { width, height } = node.params;
  const bank = node.type === "merge" ? -1 : 1;
  // Low-profile transfer wheels sit within the junction without closing it.
  for (let row = -1; row <= 1; row += 1) {
    for (let column = -1; column <= 1; column += 1) {
      const at = width * 0.2;
      batch.cylinder(
        "steel",
        row * at,
        height - 0.031,
        column * at,
        0.031,
        width * 0.13,
        (Math.PI / 4) * bank,
        10,
      );
    }
  }
  batch.box(
    "safety",
    0,
    height - 0.16,
    -bank * (width / 2 + 0.1),
    width * 0.58,
    0.19,
    0.12,
  );
  batch.box("blue", 0, Math.max(0.08, height - 0.31), 0, width * 0.7, 0.14, width * 0.7);
}

function addBuffer(batch, node, path) {
  const { width } = node.params;
  const length = pathLength(path);
  const zones = Math.max(2, Math.floor(length / 0.85));
  for (let i = 1; i < zones; i += 1) {
    const at = pointAt(path, (length * i) / zones);
    batch.box(
      "safety",
      at.x,
      at.y + 0.058,
      width / 2 + 0.027,
      0.08,
      0.018,
      0.05,
    );
    batch.box(
      "light",
      at.x + 0.09,
      at.y + 0.056,
      width / 2 + 0.027,
      0.035,
      0.018,
      0.04,
    );
  }
}

export function createModel(node, materials, quality = "full", drop = 0) {
  const normalized = { ...node, position: { x: 0, y: 0, z: 0 }, rotation: 0 };
  const path = pathFor(normalized);
  const { width, length } = node.params;
  const batch = new GeometryBatch();
  const compact = quality === "compact";
  const { family } = assetFor(node);
  const isTransfer = ["merge", "diverter"].includes(node.type);
  const lift = node.type === "lift";
  const deckPath = lift ? [-1,1].map(sign=>({x:sign*node.params.length/2,y:node.params.height,z:0})) : path;
  const isRoller = node.type === "roller";
  const skew = ["trcb","srca","mrca"].includes(family);
  const fork = ["brca","dsyz","rssa"].includes(family);
  const belt = node.type==="belt" && family!=="chain";
  if (belt) beltDeck(batch,normalized,path,drop,compact,family);
  else if (!lift && !isRoller && !skew && !fork) addRun(batch, path, width, {
    family, arrows: family !== "chain",
    rollers: node.type === "buffer" && rollerLayout(node.params),
    compact,
    openSide: node.type === "merge" ? -1 : node.type === "diverter" ? 1 : 0,
  });
  const visiblePaths = [deckPath];
  if (isTransfer && !fork) {
    const branchPath =
      node.type === "merge"
        ? pathFor(normalized, "out", "branch")
        : pathFor(normalized, "branch");
    const branch =
      node.type === "merge"
        ? trimPath(branchPath, 0, length / 2 + width / 2)
        : trimPath(branchPath, length / 2 + width / 2, 0);
    addRun(batch, branch, width, { compact });
    visiblePaths.push(branch);
    addTransfer(batch, normalized);
  }
  if (node.type === "scanner") addScanner(batch, normalized);
  if (node.type === "buffer") addBuffer(batch, normalized, path);
  if(fork)visiblePaths.push(node.type==="merge"?pathFor(normalized,"out","branch"):pathFor(normalized,"branch"));
  const group = fork ? junction(normalized,path,materials,drop,compact,family)
    : skew ? specialtyRollers(normalized,path,materials,drop,compact,family)
    : family==="lsl"&&quality==="working" ? installedLift(node.params,materials,drop)
    : family==="lsl" ? carriers(node.params,materials,compact,drop)
    : lift ? createLiftAssembly(node.params, materials, compact,family==="lsw",drop)
    : isRoller ? createRollerAssembly(node.params, materials, compact, drop) : batch.finish(materials);
  group.name = `conveyor-${node.type}`;
  // Capture the machine envelope before adding selection and port handles.
  const physical = new THREE.Box3().setFromObject(group);
  group.userData.machineBounds = { min: physical.min.toArray(), max: physical.max.toArray() };
  const highlight = new GeometryBatch();
  for (const line of visiblePaths) {
    for (const side of [-1, 1]) {
      const offset = side * (width / 2 + 0.069);
      highlight.ribbon(
        "selected",
        line,
        offset - 0.02,
        offset + 0.02,
        0.07,
        0.018,
      );
    }
  }
  const highlightGroup = highlight.finish(materials);
  highlightGroup.name = "highlight";
  highlightGroup.visible = false;
  highlightGroup.traverse((mesh) => {
    mesh.castShadow = mesh.receiveShadow = false;
    mesh.renderOrder = 2;
  });
  (lift && family!=="lsl" ? group.getObjectByName("carriage") : group).add(highlightGroup);
  const ports = new THREE.Group();
  ports.name = "ports";
  for (const port of portsFor(normalized)) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(Math.min(width * 0.15, 0.09), 0.012, 5, 16),
      materials[port.kind],
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(
      port.position.x,
      port.position.y + 0.018,
      port.position.z,
    );
    ring.userData.portId = port.id;
    ring.name = `port-${port.id}`;
    ports.add(ring);
  }
  group.add(ports);
  group.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(group);
  group.userData.bounds = {
    min: bounds.min.toArray(),
    max: bounds.max.toArray(),
  };
  group.userData.path = path;
  group.userData.motion = group.driveUnit ? [{part:"deck",axis:"XY"},{part:"drums",axis:"Z",radius:.026}]
    : family==="lsl" ? [{part:"traySlats",axis:"XY",...group.userData.cycle},
      {part:"transferRollers",axis:"Z",radius:0.026}]
    : family==="rssa" ? [{part:"tyres",axis:"Y",angle:node.params.branchAngle}]
    : family==="dsyz" ? [{part:"crossBelts",axis:"+Y",stroke:0.018}]
    : family==="brca" ? []
    : skew ? [{part:"sleeves",axis:"local Z",radius:group.userData.shaftRadius}]
    : lift
    ? [{ part: "carriage", axis: "+Y", stroke: node.params.liftHeight },
       { part: "counterweight", axis: "-Y", stroke: node.params.liftHeight },
       { part: "hoist", axis: "+Z", radius: group.userData.hoistRadius },
       { part: "deckRollers", axis: "Z", ...group.userData.deck },
       ...(Math.abs(node.params.liftMode)>2?[{part:"sideBelts",axis:"Z",stroke:0.008}]:[])]
    : ["roller", "buffer"].includes(node.type)
    ? [{ part: "rollers", axis: "Z", ...rollerLayout(node.params) }]
    : [{ part: family === "chain" ? "chains" : "belt", axis: "path" }];
  return group;
}

export class ModelCache {
  constructor(materials) {
    this.materials = materials;
    this.entries = new Map();
  }
  acquire(node, quality) {
    const key = modelKey(node, quality);
    // Live drives own mutable per-chain buffers and cannot be cloned with Object3D.
    if(quality==="working"&&assetFor(node).family==="lsl"){
      const group=createModel(node,this.materials,quality,floorDrop(node));
      group.userData.cacheKey=key;
      return group;
    }
    let entry = this.entries.get(key);
    if (!entry) {
      entry = {
        prototype: createModel(node, this.materials, quality, floorDrop(node)),
        references: 0,
      };
      this.entries.set(key, entry);
    }
    entry.references += 1;
    const group = entry.prototype.clone(true);
    group.userData.cacheKey = key;
    return group;
  }
  release(group) {
    if(group.driveUnit){
      const {unit}=group.driveUnit;
      unit.root.removeFromParent();
      unit.dispose();disposeGroupGeometry(group);
      group.removeFromParent();
      return;
    }
    const key = group.userData.cacheKey;
    const entry = this.entries.get(key);
    group.traverse((part) => { if (part.isInstancedMesh) part.dispose(); });
    delete group.userData.cacheKey;
    if (entry && --entry.references <= 0) {
      disposeGroupGeometry(entry.prototype);
      this.entries.delete(key);
    }
    group.removeFromParent();
  }
  dispose() {
    for (const entry of this.entries.values())
      disposeGroupGeometry(entry.prototype);
    this.entries.clear();
  }
}
