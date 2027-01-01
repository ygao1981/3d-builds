import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// Adapted from the existing airport project's cargo/belt-path.js at c4600b0.
// The mitered cross sections keep the complete belt width continuous at turns.
// This implementation uses the domain's {x,y,z} coordinates and emits UVs so
// that industrial parts with the same material can share one GPU draw call.
export function sections(points) {
  const path = points.filter(
    (point, i) =>
      !i ||
      Math.hypot(point.x - points[i - 1].x, point.z - points[i - 1].z) > 1e-7,
  );
  const direction = (a, b) => {
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    return [(b.x - a.x) / length, (b.z - a.z) / length];
  };
  return path.map((point, i) => {
    const before = i ? direction(path[i - 1], point) : null;
    const after = i + 1 < path.length ? direction(point, path[i + 1]) : null;
    const along = after || before;
    if (!along)
      return {
        point,
        at: (side, elevation) => [point.x, point.y + elevation, point.z + side],
      };
    let across = [-along[1], along[0]];
    if (before && after) {
      const factor =
        1 / Math.max(0.05, 1 + before[0] * after[0] + before[1] * after[1]);
      across = [
        (-before[1] - after[1]) * factor,
        (before[0] + after[0]) * factor,
      ];
    }
    return {
      point,
      at: (side, elevation) => [
        point.x + side * across[0],
        point.y + elevation,
        point.z + side * across[1],
      ],
    };
  });
}

export function ribbonGeometry(
  points,
  lo,
  hi,
  elevation = 0,
  thickness = 0.05,
) {
  const rows = sections(points);
  const vertices = [];
  const uv = [];
  const quad = (a, b, c, d) => {
    vertices.push(...a, ...b, ...c, ...a, ...c, ...d);
    for (const point of [a, b, c, a, c, d]) uv.push(point[0], point[2]);
  };
  for (let i = 1; i < rows.length; i += 1) {
    const a = rows[i - 1],
      b = rows[i];
    const l = a.at(lo, elevation),
      r = a.at(hi, elevation);
    const s = b.at(lo, elevation),
      t = b.at(hi, elevation);
    const L = a.at(lo, elevation - thickness),
      R = a.at(hi, elevation - thickness);
    const S = b.at(lo, elevation - thickness),
      T = b.at(hi, elevation - thickness);
    // Preserve the authored helper's outward winding, including the top face.
    quad(l, r, t, s);
    quad(L, S, T, R);
    quad(l, s, S, L);
    quad(r, R, T, t);
    if (i === 1) quad(l, L, R, r);
    if (i === rows.length - 1) quad(s, t, T, S);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(vertices, 3),
  );
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.computeVertexNormals();
  return geometry;
}

export class GeometryBatch {
  constructor() {
    this.parts = new Map();
  }

  add(materialKey, geometry, position = null, rotation = null) {
    if (rotation)
      geometry.applyMatrix4(
        new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rotation)),
      );
    if (position) geometry.translate(...position);
    if (!this.parts.has(materialKey)) this.parts.set(materialKey, []);
    this.parts.get(materialKey).push(geometry);
  }

  box(material, x, y, z, length, height, width, yaw = 0) {
    if ([length, height, width].some((value) => value <= 0)) return;
    this.add(
      material,
      new THREE.BoxGeometry(length, height, width),
      [x, y, z],
      [0, -yaw, 0],
    );
  }

  cylinder(material, x, y, z, radius, length, yaw = 0, sides = 12) {
    // CylinderGeometry's Y axis becomes local Z, the physical roller axle.
    const geometry = new THREE.CylinderGeometry(
      radius,
      radius,
      length,
      sides,
      1,
    );
    geometry.rotateX(Math.PI / 2);
    geometry.rotateY(-yaw);
    this.add(material, geometry, [x, y, z]);
  }

  ribbon(material, points, lo, hi, elevation, thickness) {
    if (points.length >= 2)
      this.add(material, ribbonGeometry(points, lo, hi, elevation, thickness));
  }

  finish(materials) {
    const group = new THREE.Group();
    for (const [key, parts] of this.parts) {
      // Keep authored indices. For mixed batches only, give triangle soup
      // a sequential index so mergeGeometries can retain exact seams/UVs.
      if (parts.some(part => part.index)) {
        for (const part of parts) if (!part.index)
          part.setIndex(Array.from({ length: part.attributes.position.count }, (_, i) => i));
      }
      const geometry = mergeGeometries(parts, false);
      for (const part of parts) part.dispose();
      if (!geometry)
        throw new Error(`Unable to combine conveyor geometry: ${key}`);
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      const mesh = new THREE.Mesh(geometry, materials[key]);
      mesh.name = key;
      mesh.castShadow = !["glass", "light", "flow"].includes(key);
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    this.parts.clear();
    return group;
  }
}

export function arrowGeometry(x, y, z, yaw, size = 0.19, pitch = 0) {
  const vertices = [
    -size * 0.65,
    0,
    -size * 0.13,
    size * 0.04,
    0,
    -size * 0.13,
    size * 0.04,
    0,
    size * 0.13,
    -size * 0.65,
    0,
    -size * 0.13,
    size * 0.04,
    0,
    size * 0.13,
    -size * 0.65,
    0,
    size * 0.13,
    -size * 0.04,
    0,
    -size * 0.47,
    size * 0.66,
    0,
    0,
    -size * 0.04,
    0,
    size * 0.47,
  ];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(vertices, 3),
  );
  geometry.setAttribute(
    "uv",
    new THREE.Float32BufferAttribute(Array(18).fill(0), 2),
  );
  geometry.computeVertexNormals();
  geometry.rotateZ(pitch);
  geometry.rotateY(-yaw);
  geometry.translate(x, y, z);
  return geometry;
}

export function disposeGroupGeometry(group) {
  const geometries = new Set();
  group.traverse((object) => {
    if (object.isInstancedMesh) object.dispose();
    if (object.geometry) geometries.add(object.geometry);
  });
  for (const geometry of geometries) geometry.dispose();
}

// Read-only equipment overview. The caller retains the source groups and
// their shared geometry/materials until this layer has been disposed.
export function instanceOverview(groups) {
  const layer = new THREE.Group();
  const batches = new Map();
  for (const group of groups) {
    group.updateWorldMatrix(true, true);
    group.traverseVisible((part) => {
      if (!part.isMesh || part.userData.portId) return;
      const key = part.geometry.uuid + ":" + part.material.uuid;
      if (!batches.has(key)) batches.set(key, { part, matrices: [] });
      const matrices = batches.get(key).matrices;
      if (!part.isInstancedMesh) matrices.push(part.matrixWorld.clone());
      else for (let i=0;i<part.count;i++) {
        const pose = new THREE.Matrix4();
        part.getMatrixAt(i,pose);
        matrices.push(pose.premultiply(part.matrixWorld));
      }
    });
  }
  for (const { part, matrices } of batches.values()) {
    const mesh = new THREE.InstancedMesh(part.geometry, part.material, matrices.length);
    matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
    mesh.castShadow = part.castShadow;
    mesh.receiveShadow = part.receiveShadow;
    mesh.computeBoundingSphere();
    layer.add(mesh);
  }
  return {
    layer,
    dispose() {
      layer.removeFromParent();
      for (const mesh of layer.children) mesh.dispose();
      layer.clear();
    },
  };
}
