import * as T from "three";

// The originals stay in the editor for picking, bounds, ports and undo. Batch
// only rigid parts directly attached to a machine. Shafts and moving groups
// keep their own transforms, including every lift, its housing and its drives.
export function batchEquipment(project, models, scene) {
  const sets = new Map();
  for (const node of project.nodes) {
    if (node.type === "lift") continue;
    const root = models.get(node.id);
    const ports = root.getObjectByName("ports");
    for (const part of [...root.children, ...ports.children]) {
      if (!part.isMesh || part.isInstancedMesh || (part.material.transparent && part.name !== "flow")) continue;
      const key = [part.geometry.id, part.material.id, part.castShadow, part.receiveShadow, part.renderOrder].join("/");
      if (!sets.has(key)) sets.set(key, []);
      sets.get(key).push(part);
    }
  }
  const batches = [], hidden = [];
  const clip = new T.Frustum(), matrix = new T.Matrix4(), sphere = new T.Sphere();
  for (const parts of sets.values()) {
    if (parts.length < 2) continue;
    const source = parts[0];
    const mesh = new T.InstancedMesh(source.geometry, source.material, parts.length);
    mesh.castShadow = source.castShadow;
    mesh.receiveShadow = source.receiveShadow;
    mesh.renderOrder = source.renderOrder;
    mesh.frustumCulled = false;
    mesh.visible = false;
    if (!source.geometry.boundingSphere) source.geometry.computeBoundingSphere();
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    scene.add(mesh);
    batches.push({ mesh, parts });
  }
  return {
    prepare(camera, shadows, dirty) {
      // Shadow cameras need their own view. Small scenes with a mirror
      // never enter this path. For a still view reuse the prior GPU buffer.
      if (dirty && !shadows)
        clip.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      for (const { mesh, parts } of batches) {
        if (dirty) {
          mesh.count = 0;
          for (const part of parts) {
            if (!part.visible || !part.parent.visible) continue;
            if (!shadows && !clip.intersectsSphere(sphere.copy(part.geometry.boundingSphere).applyMatrix4(part.matrixWorld)))
              continue;
            mesh.setMatrixAt(mesh.count++, part.matrixWorld);
          }
          mesh.instanceMatrix.needsUpdate = true;
        }
        mesh.visible = mesh.count > 0;
        for (const part of parts) {
          if (part.visible) {
            part.visible = false;
            hidden.push(part);
          }
        }
      }
    },
    restore() {
      for (const part of hidden) part.visible = true;
      hidden.length = 0;
      for (const { mesh } of batches) mesh.visible = false;
    },
    dispose() {
      for (const { mesh } of batches) {
        mesh.removeFromParent();
        mesh.dispose();
      }
    },
  };
}
