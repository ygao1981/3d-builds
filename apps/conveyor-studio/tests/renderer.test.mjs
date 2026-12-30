import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { createNode, portsFor } from "../shared/project.mjs";
import { PRODUCTS } from "../shared/catalog.mjs";
import {
  createMaterials,
  disposeMaterials,
  createModel,
  ModelCache,
} from "../src/scene/models.mjs";
import {
  ribbonGeometry,
  disposeGroupGeometry,
} from "../src/scene/geometry.mjs";

test("all eight industrial models contain finite geometry and align their visible ports with domain ports", () => {
  const materials = createMaterials();
  try {
    for (const product of PRODUCTS) {
      const node = createNode(product.type, {
        position: { x: 8.5, y: 0.4, z: -3.2 },
        rotation: 1.13,
      });
      const model = createModel(node, materials);
      model.position.set(node.position.x, node.position.y, node.position.z);
      model.rotation.y = -node.rotation;
      model.updateMatrixWorld(true);
      let triangles = 0;
      model.traverse((mesh) => {
        if (!mesh.geometry) return;
        const values = mesh.geometry.attributes.position.array;
        assert.ok(
          Array.from(values).every(Number.isFinite),
          `${product.type}: non-finite vertex`,
        );
        triangles += (mesh.geometry.index?.count || values.length / 3) / 3;
      });
      assert.ok(
        triangles > 500 && triangles < 12000,
        `${product.type}: detail/complexity budget ${triangles}`,
      );
      for (const port of portsFor(node)) {
        const visible = model
          .getObjectByName(`port-${port.id}`)
          .getWorldPosition(new THREE.Vector3());
        assert.ok(
          Math.abs(visible.x - port.position.x) < 1e-6,
          `${product.type}: ${port.id} X alignment`,
        );
        assert.ok(
          Math.abs(visible.z - port.position.z) < 1e-6,
          `${product.type}: ${port.id} Z alignment`,
        );
        assert.ok(
          Math.abs(visible.y - port.position.y - 0.018) < 1e-6,
          `${product.type}: ${port.id} elevation`,
        );
      }
      const bounds = new THREE.Box3().setFromObject(model);
      assert.ok(
        bounds.min.y >= node.position.y - 1e-5,
        `${product.type}: feet under floor`,
      );
      disposeGroupGeometry(model);
    }
  } finally {
    disposeMaterials(materials);
  }
});

test("swept conveyor surface faces upward and stays joined at a bend", () => {
  const geometry = ribbonGeometry(
    [
      { x: 0, y: 0.8, z: 0 },
      { x: 1, y: 0.8, z: 0 },
      { x: 1.5, y: 1.1, z: 0.5 },
    ],
    -0.4,
    0.4,
    0,
    0.05,
  );
  const normals = geometry.attributes.normal;
  assert.ok(normals.getY(0) > 0.99, "the top face must be visible from above");
  geometry.computeBoundingBox();
  assert.ok(geometry.boundingBox.max.y > 1.09);
  const positions = geometry.attributes.position;
  const seamTop = [positions.getX(2), positions.getY(2), positions.getZ(2)];
  let copies = 0;
  for (let i = 0; i < positions.count; i += 1) {
    if (
      [positions.getX(i), positions.getY(i), positions.getZ(i)].every(
        (v, axis) => Math.abs(v - seamTop[axis]) < 1e-6,
      )
    )
      copies += 1;
  }
  assert.ok(copies >= 4, "adjacent panels must use the same mitered section");
  geometry.dispose();
});

test("model cache shares geometry and disposes it only after the last instance is released", () => {
  const materials = createMaterials(),
    cache = new ModelCache(materials);
  const node = createNode("roller");
  const first = cache.acquire(node, "full"),
    second = cache.acquire({ ...node, id: "second" }, "full");
  const geometry = first.children[0].geometry;
  assert.equal(geometry, second.children[0].geometry);
  let disposals = 0;
  geometry.addEventListener("dispose", () => {
    disposals += 1;
  });
  cache.release(first);
  assert.equal(disposals, 0);
  cache.release(second);
  assert.equal(disposals, 1);
  assert.equal(cache.entries.size, 0);
  cache.dispose();
  disposeMaterials(materials);
});

test("200-node compact scene reuses eight prototypes within a bounded triangle budget", () => {
  const materials = createMaterials(),
    cache = new ModelCache(materials),
    groups = [];
  let triangles = 0;
  for (let i = 0; i < 200; i += 1) {
    const node = createNode(PRODUCTS[i % PRODUCTS.length].type);
    const group = cache.acquire(node, "compact");
    groups.push(group);
    group.traverse((mesh) => {
      if (mesh.geometry)
        triangles +=
          (mesh.geometry.index?.count ||
            mesh.geometry.attributes.position.count) / 3;
    });
  }
  assert.equal(cache.entries.size, 8);
  assert.ok(triangles < 500000, `200-node mesh budget exceeded: ${triangles}`);
  groups.forEach((group) => cache.release(group));
  assert.equal(cache.entries.size, 0);
  disposeMaterials(materials);
});
