import * as THREE from "three";
import { pathFor, pathLength, samplePath } from "../../shared/project.mjs";
import { assetFor, chainOffset, rollerLayout } from "../../shared/assets.mjs";

const matrixObject = new THREE.Object3D();
// A single instanced draw call represents roller index marks. Their angular
// velocity follows v/r, the same physical relation used by airport SimReady
// rollers, while cargo always follows the authoritative simulation snapshot.
export class EquipmentMotion {
  constructor(scene) {
    this.scene = scene;
    this.geometry = new THREE.BoxGeometry(1, 1, 1);
    this.material = new THREE.MeshStandardMaterial({
      color: "#879eac",
      metalness: 0.6,
      roughness: 0.38,
    });
    this.entries = [];
    this.mesh = null;
  }
  setProject(project, models) {
    this.decks = new Map();
    this.drums = [];
    if (this.mesh) {
      this.mesh.removeFromParent();
      this.mesh.dispose();
      this.mesh = null;
    }
    this.entries = [];
    for (const node of project.nodes) {
      if (node.type === "lift") {
        this.decks.set(node.id, models.get(node.id).getObjectByName("carriage"));
        continue;
      }
      const path = pathFor(node),
        length = pathLength(path);
      if (!["roller", "buffer"].includes(node.type)) {
        const { width, speed } = node.params;
        const offsets = assetFor(node).family === "chain" ? [-chainOffset(width), chainOffset(width)] : [0];
        for (const z of offsets)
          this.entries.push({ id: node.id, path, length, speed, z, width: z ? 0.058 : width * 0.93 });
        continue;
      }
      const { count, radius } = rollerLayout(node.params);
      const assembly = models.get(node.id)?.userData.assembly;
      if (assembly) {
        const group = models.get(node.id);
        const parts = ["steel","phase"].map(name=>group.getObjectByName(name));
        this.drums.push({ parts, id:node.id, assembly, speed:node.params.speed });
        continue;
      }
      for (let i = 0; i < count; i += 1) {
        this.entries.push({
          id: node.id,
          radius,
          ...samplePath(path, (length * (i + 0.5)) / count),
          width: node.params.width,
          speed: node.params.speed,
        });
      }
    }
    if (this.entries.length) {
      this.mesh = new THREE.InstancedMesh(
        this.geometry,
        this.material,
        this.entries.length,
      );
      this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.mesh.frustumCulled = false;
      this.scene.add(this.mesh);
      this.update(null);
    }
  }
  update(snapshot) {
    const states = new Map(snapshot?.nodes?.map((state) => [state.id, state]));
    for (const [id, deck] of this.decks)
      deck.position.y = states.get(id)?.liftOffset ?? 0;
    for (const {parts,id,assembly,speed} of this.drums ?? []) {
      const {pitch,count,radius,shaftY} = assembly;
      const t = states.get(id)?.driveSeconds ?? snapshot?.time ?? 0;
      for (let i=0;i<count;i++) {
        matrixObject.matrix.makeRotationZ(-speed*t/radius-i*2.4);
        matrixObject.matrix.setPosition((i-(count-1)/2)*pitch,shaftY,0);
        for (const part of parts) part.setMatrixAt(i,matrixObject.matrix);
      }
      for (const part of parts) part.instanceMatrix.needsUpdate=true;
    }
    if (!this.mesh) return;
    for (let i = 0; i < this.entries.length; i += 1) {
      const entry = this.entries[i];
      const time = states.get(entry.id)?.driveSeconds ?? snapshot?.time ?? 0;
      if (entry.path) {
        const at = samplePath(entry.path, (entry.speed * time) % entry.length);
        matrixObject.position.set(at.x, at.y + 0.001, at.z + entry.z);
        matrixObject.rotation.set(0, -at.yaw, at.pitch ?? 0);
        matrixObject.scale.set(0.014, 0.001, entry.width);
        matrixObject.updateMatrix();
        this.mesh.setMatrixAt(i, matrixObject.matrix);
        continue;
      }
      const angle = (time * entry.speed) / entry.radius;
      const forward = Math.sin(angle) * (entry.radius + 0.0005);
      matrixObject.position.set(
        entry.x + Math.cos(entry.yaw) * forward,
        entry.y - entry.radius + Math.cos(angle) * (entry.radius + 0.0005),
        entry.z + Math.sin(entry.yaw) * forward,
      );
      matrixObject.rotation.set(0, -entry.yaw, -angle);
      matrixObject.scale.set(0.006, 0.0012, Math.max(0.08, entry.width - 0.07));
      matrixObject.updateMatrix();
      this.mesh.setMatrixAt(i, matrixObject.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  dispose() {
    if (this.mesh) {
      this.mesh.removeFromParent();
      this.mesh.dispose();
    }
    this.decks?.clear();
    this.drums = [];
    this.geometry.dispose();
    this.material.dispose();
    this.entries = [];
  }
}
