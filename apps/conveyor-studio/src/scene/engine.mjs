import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { hasSectionSpace } from "../../shared/lift.mjs";
import { portsFor } from "../../shared/project.mjs";
import { applyRenderMode } from "./render-mode.mjs";
import { floorReflection } from "./floor-reflection.mjs";
import { batchEquipment } from "./equipment-batches.mjs";
import { EquipmentMotion } from "./motion.mjs";
import {
  ModelCache,
  createMaterials,
  disposeMaterials,
  modelKey,
} from "./models.mjs";

const up = new THREE.Vector3(0, 1, 0);
const parcelColors = [0xc29b6d, 0xd2ae7e, 0xbb9567, 0xd0a674].map(value => new THREE.Color(value));
const trackingColor = new THREE.Color(0x10c7dc);
const matrixObject = new THREE.Object3D();
const distance3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const finitePoint = (p) => p && [p.x, p.y, p.z].every(Number.isFinite);

function disposeTree(root, { materials = true } = {}) {
  const geometries = new Set(),
    shaders = new Set(),
    textures = new Set();
  root.traverse((object) => {
    if (object.geometry) geometries.add(object.geometry);
    if (object.isReflector) object.dispose();
    else if (materials && object.material) {
      for (const material of Array.isArray(object.material)
        ? object.material
        : [object.material]) {
        shaders.add(material);
        for (const value of Object.values(material))
          if (value?.isTexture) textures.add(value);
      }
    }
  });
  geometries.forEach((geometry) => geometry.dispose());
  shaders.forEach((material) => material.dispose());
  textures.forEach((texture) => texture.dispose());
  root.clear();
  root.removeFromParent();
}

function textSprite(text, colorValue = "#8b9da9", scale = 0.6) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const context = canvas.getContext("2d");
  context.font = "500 30px system-ui, sans-serif";
  context.fillStyle = colorValue;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(text, 128, 34);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
    }),
  );
  sprite.scale.set(scale * 4, scale, 1);
  return sprite;
}

function createGround(floor, dark = false) {
  const group = new THREE.Group();
  const width = floor.width,
    depth = floor.depth;
  const base = new THREE.Mesh(
    new THREE.PlaneGeometry(Math.max(width * 3, 180), Math.max(depth * 3, 180)),
    new THREE.MeshStandardMaterial({
      color: dark ? "#0d1826" : "#728291",
      roughness: dark ? 0.82 : 0.52,
      metalness: dark ? 0.04 : 0.23,
    }),
  );
  // Fade only outside the working area. Scene fog would also wash out
  // machines and handles on large layouts or when zooming out.
  base.material.onBeforeCompile = shader => {
    shader.uniforms.workHalf = {value:new THREE.Vector2(width/2,depth/2)};
    shader.uniforms.horizon = {value:new THREE.Color(dark ? "#0b1522" : "#edf2f7")};
    shader.fragmentShader = "uniform vec2 workHalf; uniform vec3 horizon;\n" +
      shader.fragmentShader.replace("#include <colorspace_fragment>", `
        vec2 groundXZ = (cameraPosition - vViewPosition * mat3(viewMatrix)).xz;
        float outside = length(max(abs(groundXZ) - workHalf, vec2(0.)));
        gl_FragColor.rgb = mix(gl_FragColor.rgb, horizon, smoothstep(0., 48., outside));
        #include <colorspace_fragment>
      `);
  };
  base.rotation.x = -Math.PI / 2;
  base.position.y = -0.011;
  base.receiveShadow = true;
  group.add(base);
  const step = Math.max(
    1,
    5 ** Math.floor(Math.log(Math.max(width, depth) / 35) / Math.log(5)),
  );
  const small = [],
    major = [];
  for (let x = Math.ceil(-width / 2 / step) * step; x <= width / 2; x += step) {
    const vertices =
      Math.abs(x / (step * 5) - Math.round(x / (step * 5))) < 0.001
        ? major
        : small;
    vertices.push(x, -0.008, -depth / 2, x, -0.008, depth / 2);
  }
  for (let z = Math.ceil(-depth / 2 / step) * step; z <= depth / 2; z += step) {
    const vertices =
      Math.abs(z / (step * 5) - Math.round(z / (step * 5))) < 0.001
        ? major
        : small;
    vertices.push(-width / 2, -0.008, z, width / 2, -0.008, z);
  }
  for (const [vertices, tint] of [
    [small, dark ? "#192b42" : "#dce5ef"],
    [major, dark ? "#284366" : "#c1d0df"],
  ]) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(vertices, 3),
    );
    group.add(
      new THREE.LineSegments(
        geometry,
        new THREE.LineBasicMaterial({
          color: tint,
          transparent: true,
          opacity: dark ? 0.8 : 0.44,
        }),
      ),
    );
  }
  const perimeter = [
    -width / 2,
    0,
    -depth / 2,
    width / 2,
    0,
    -depth / 2,
    width / 2,
    0,
    -depth / 2,
    width / 2,
    0,
    depth / 2,
    width / 2,
    0,
    depth / 2,
    -width / 2,
    0,
    depth / 2,
    -width / 2,
    0,
    depth / 2,
    -width / 2,
    0,
    -depth / 2,
  ];
  const boundary = new THREE.BufferGeometry();
  boundary.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(perimeter, 3),
  );
  group.add(
    new THREE.LineSegments(
      boundary,
      new THREE.LineDashedMaterial({
        color: dark ? "#3b6594" : "#9eb4c9",
        dashSize: 0.25,
        gapSize: 0.16,
      }),
    ).computeLineDistances(),
  );
  const labelStep = Math.max(5, step * 5);
  const labelSize = Math.min(0.7, Math.max(width, depth) / 70);
  for (
    let x = Math.ceil(-width / 2 / labelStep) * labelStep;
    x <= width / 2;
    x += labelStep
  ) {
    const label = textSprite(`${x} m`, "#91a2af", labelSize);
    label.position.set(x, 0.04, depth / 2 + labelSize * 0.7);
    group.add(label);
  }
  for (
    let z = Math.ceil(-depth / 2 / labelStep) * labelStep;
    z <= depth / 2;
    z += labelStep
  ) {
    const label = textSprite(`${z} m`, "#91a2af", labelSize);
    label.position.set(-width / 2 - labelSize * 1.5, 0.04, z);
    group.add(label);
  }
  const origin = new THREE.Vector3(-width / 2 + 0.6, 0.04, depth / 2 - 0.6);
  group.add(
    new THREE.ArrowHelper(
      new THREE.Vector3(1, 0, 0),
      origin,
      1.2,
      "#b4875c",
      0.16,
      0.09,
    ),
  );
  group.add(
    new THREE.ArrowHelper(
      new THREE.Vector3(0, 0, -1),
      origin,
      1.2,
      "#5c97ae",
      0.16,
      0.09,
    ),
  );
  const xLabel = textSprite("X", "#a47950", 0.28),
    zLabel = textSprite("−Z", "#5c8da1", 0.28);
  xLabel.position.copy(origin).add(new THREE.Vector3(1.45, 0, 0));
  zLabel.position.copy(origin).add(new THREE.Vector3(0, 0, -1.45));
  group.add(xLabel, zLabel);
  group.name = "floor-grid";
  return group;
}

function makeLabelTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 96;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#f8f7f2";
  ctx.fillRect(0, 0, 128, 96);
  ctx.fillStyle = "#536471";
  ctx.font = "bold 14px sans-serif";
  ctx.fillText("LISEN", 9, 20);
  ctx.fillStyle = "#dce2e4";
  ctx.fillRect(9, 28, 72, 5);
  ctx.fillRect(9, 38, 98, 4);
  ctx.fillStyle = "#303e48";
  for (let x = 9; x < 116; x += 5) ctx.fillRect(x, 54, (x % 3) + 1, 30);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export class ParcelLayer {
  constructor(scene) {
    this.scene = scene;
    this.capacity = 0;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.boxGeometry = new THREE.BoxGeometry(1, 1, 1);
    this.bodyMaterial = new THREE.MeshStandardMaterial({
      color: "#ffffff",
      roughness: 0.9,
      metalness: 0,
    });
    this.tapeMaterial = new THREE.MeshStandardMaterial({
      color: "#dfc18a",
      roughness: 0.66,
    });
    this.labelMaterial = new THREE.MeshStandardMaterial({
      map: makeLabelTexture(),
      roughness: 0.9,
    });
    this.count = 0;
  }
  ensure(count) {
    if (this.capacity >= count) return;
    for (const mesh of this.group.children) mesh.dispose();
    this.group.clear();
    this.capacity = Math.max(32, 2 ** Math.ceil(Math.log2(count)));
    this.body = new THREE.InstancedMesh(
      this.boxGeometry,
      this.bodyMaterial,
      this.capacity,
    );
    this.tape = new THREE.InstancedMesh(
      this.boxGeometry,
      this.tapeMaterial,
      this.capacity,
    );
    this.labels = new THREE.InstancedMesh(
      this.boxGeometry,
      this.labelMaterial,
      this.capacity,
    );
    for (const mesh of [this.body, this.tape, this.labels]) {
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.castShadow = mesh === this.body;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
  }
  update(snapshot, project, models) {
    const parcels = (snapshot?.parcels || []).filter(
      (parcel) => finitePoint(parcel.position) && Number.isFinite(parcel.yaw),
    );
    this.count = parcels.length;
    if (!parcels.length && !this.body) return;
    this.ensure(parcels.length);
    const length = project?.simulation?.parcelLength || 0.45;
    const width = project?.simulation?.parcelWidth || 0.35;
    const height = Math.max(0.16, Math.min(0.45, width * 0.65));
    const traceLift=project?.nodes?.some(n=>n.type==="lift");
    for (let i = 0; i < parcels.length; i += 1) {
      const parcel = parcels[i];
      matrixObject.rotation.set(0, -parcel.yaw, parcel.pitch ?? 0);
      const drive=models?.get(parcel.nodeId)?.driveUnit;
      if(drive&&!parcel.atPort)drive.cargo(parcel.distance,matrixObject.position);
      else matrixObject.position.copy(parcel.position);
      matrixObject.translateY(height / 2);
      matrixObject.scale.set(length, height, width);
      matrixObject.updateMatrix();
      this.body.setMatrixAt(i, matrixObject.matrix);
      const serial = Number(parcel.id.slice(parcel.id.lastIndexOf("_") + 1)) || i;
      this.body.setColorAt(i, (parcel.laps != null || traceLift) && parcel.id === "parcel_1"
        ? trackingColor : parcelColors[serial % 4]);
      matrixObject.translateY(height / 2 + 0.002);
      matrixObject.scale.set(
        length + 0.002,
        0.006,
        Math.min(width * 0.2, 0.065),
      );
      matrixObject.updateMatrix();
      this.tape.setMatrixAt(i, matrixObject.matrix);
      matrixObject.translateZ(width * 0.22);
      matrixObject.translateY(0.004);
      matrixObject.scale.set(length * 0.46, 0.003, width * 0.33);
      matrixObject.updateMatrix();
      this.labels.setMatrixAt(i, matrixObject.matrix);
    }
    for (const mesh of [this.body, this.tape, this.labels]) {
      mesh.count = parcels.length;
      mesh.instanceMatrix.needsUpdate = true;
    }
    if (this.body.instanceColor) this.body.instanceColor.needsUpdate = true;
  }
  dispose() {
    for (const mesh of this.group.children) mesh.dispose();
    this.group.removeFromParent();
    this.group.clear();
    this.boxGeometry.dispose();
    this.bodyMaterial.dispose();
    this.tapeMaterial.dispose();
    this.labelMaterial.map.dispose();
    this.labelMaterial.dispose();
  }
}

export class ConveyorScene {
  constructor(host, callbacks = {}) {
    this.host = host;
    this.callbacks = callbacks;
    this.disposed = false;
    this.contextLost = false;
    this.models = new Map();
    this.labels = new Map();
    this.project = null;
    this.selectedId = null;
    this.hoverId = null;
    this.viewMode = "3d";
    this.showLabels = true;
    this.sceneTheme = "light";
    this.cameraPreset = null;
    this.fitToken = undefined;
    this.drag = null;
    this.down = null;
    this.dirty = true;
    this.lastHover = 0;
    this.scene = new THREE.Scene();
    // Both roots stay at identity. Do not force a world-matrix update of
    // every fixed child when only the cargo and drives changed.
    this.scene.matrixAutoUpdate = false;
    this.scene.background = new THREE.Color("#edf2f7");
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: "default",
    });
    const gl=this.renderer.getContext(),info=gl.getExtension("WEBGL_debug_renderer_info");
    this.software=!!info&&/swiftshader|llvmpipe|software|basic render/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.info.autoReset = false;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.94;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.canvas = this.renderer.domElement;
    this.canvas.style.cssText =
      "width:100%;height:100%;display:block;touch-action:none;outline:none;";
    this.canvas.tabIndex = 0;
    this.canvas.setAttribute(
      "aria-label",
      "输送线三维设计视图，可拖动设备调整位置",
    );
    this.canvas.dataset.scene = "conveyor";
    host.append(this.canvas);
    this.labelLayer = document.createElement("div");
    this.labelLayer.style.cssText =
      "position:absolute;inset:0;pointer-events:none;overflow:hidden;";
    this.labelLayer.setAttribute("aria-hidden", "true");
    host.append(this.labelLayer);
    this.materials = createMaterials();
    this.cache = new ModelCache(this.materials);
    this.equipment = new THREE.Group();
    this.equipment.name = "equipment";
    this.equipment.matrixAutoUpdate = false;
    this.scene.add(this.equipment);
    this.connections = new THREE.Group();
    this.scene.add(this.connections);
    this.parcels = new ParcelLayer(this.scene);
    this.motion = new EquipmentMotion(this.scene);
    this.perspective = new THREE.PerspectiveCamera(42, 1, 0.05, 4000);
    this.orthographic = new THREE.OrthographicCamera(
      -10,
      10,
      10,
      -10,
      0.05,
      4000,
    );
    this.orthographic.up.set(0, 0, -1);
    this.camera = this.perspective;
    this.camera.position.set(10, 10, 12);
    this.camera.lookAt(0, 0, 0);
    // Capture listeners must run before OrbitControls, so picking equipment
    // cannot accidentally orbit the camera during a drag.
    this.listeners = [];
    this.listen(
      this.canvas,
      "pointerdown",
      (event) => this.pointerDown(event),
      true,
    );
    this.listen(
      this.canvas,
      "pointermove",
      (event) => this.pointerMove(event),
      true,
    );
    this.listen(
      this.canvas,
      "pointerup",
      (event) => this.pointerUp(event),
      true,
    );
    this.listen(
      this.canvas,
      "pointercancel",
      (event) => this.cancelDrag(event),
      true,
    );
    this.listen(this.canvas, "pointerleave", () => {
      if (!this.drag) this.setHover(null);
    });
    this.listen(this.canvas, "dblclick", (event) => {
      if (!this.pick(event)) this.fit();
    });
    this.listen(window, "keydown", (event) => {
      if (event.key === "Escape") this.cancelDrag();
    });
    this.listen(this.canvas, "webglcontextlost", (event) => {
      event.preventDefault();
      this.contextLost = true;
      this.cancelDrag();
      this.callbacks.onStatus?.({
        ready: false,
        error: "三维显示已暂停。请关闭其他占用显卡的页面，稍后重新加载视图。",
      });
    });
    this.listen(this.canvas, "webglcontextrestored", () => {
      this.contextLost = false;
      this.renderer.shadowMap.needsUpdate = true;
      this.invalidate();
      this.callbacks.onStatus?.({ ready: true });
    });
    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.035;
    this.controls.minDistance = 1;
    this.controls.maxDistance = 1200;
    this.controls.addEventListener("change", () => this.invalidate());
    this.scene.add(new THREE.HemisphereLight("#ffffff", "#aab5c2", 0.29));
    this.sun = new THREE.DirectionalLight("#fff4e3", 3.15);
    this.sun.position.set(9, 16, 8);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.normalBias = 0.002;
    this.sun.shadow.radius = 3;
    this.sun.shadow.bias = -0.00008;
    this.sun.shadow.camera.near = 0.2;
    this.sun.shadow.camera.far = 250;
    this.scene.add(this.sun, this.sun.target);
    const fill = new THREE.DirectionalLight("#d1eaff", 0.68);
    fill.position.set(3, 4, -4);
    this.scene.add(fill);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    // Three r186 defaults to a 256px cube and uses 256 GGX samples per pixel.
    // A 64px capture is sufficient for these rough industrial materials and
    // avoids a costly full-size environment convolution on every view mount,
    // especially when WebGL runs through a software renderer.
    this.environment = pmrem.fromScene(room, 0.025, 0.1, 100, { size: 64 });
    this.scene.environment = this.environment.texture;
    this.scene.environmentIntensity = 0.63;
    room.dispose();
    pmrem.dispose();
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.groundPlane = new THREE.Plane(up, 0);
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(host);
    this.resize();
    let lastDraw=-Infinity;
    this.tick = (now) => {
      if (this.disposed) return;
      this.frame = requestAnimationFrame(this.tick);
      this.controls.update();
      const live=this.motionFrame?.current;
      // Skip redundant animation work when power saving, never defer a camera
      // or UI edit. React owns the dashboard, not the individual render frames.
      const pending=live&&live!==this.snapshot;
      if (
        (this.dirty || (pending&&(!this.economy||now-lastDraw>=32))) &&
        !this.contextLost &&
        this.width > 0 &&
        this.height > 0
      ) {
        try {
          if(pending)this.present(live);
          lastDraw=now;
          this.camera.updateMatrixWorld();
          for(const model of this.models.values())if(model.driveUnit)
            model.driveUnit.unit.detail(this.viewMode==="3d"&&this.camera.position.distanceTo(model.position)<5,this.camera);
          if (this.dirty) this.updateLabels();
          // Count shadow, mirror and main passes together.
          this.renderer.info.reset();
          try {
            if (this.batches) {
              // On a fixed view only lifts, pop-up belts and newly allocated
              // cargo change scene transforms. Other motion uses GPU instances.
              if (this.dirty) this.scene.updateMatrixWorld();
              else {
                this.parcels.group.updateMatrixWorld();
                for (const model of this.movingGroups) model.updateMatrixWorld();
              }
              this.scene.matrixWorldAutoUpdate = false;
              this.batches.prepare(this.camera, this.renderer.shadowMap.enabled, this.dirty);
            }
            this.renderer.render(this.scene, this.camera);
          } finally {
            this.scene.matrixWorldAutoUpdate = true;
            this.batches?.restore();
          }
          this.dirty = false;
          this.canvas.dataset.simTime = String(this.snapshot?.time??0);
          this.canvas.dataset.drawCalls = String(
            this.renderer.info.render.calls,
          );
          this.canvas.dataset.triangles = String(
            this.renderer.info.render.triangles,
          );
        } catch (error) {
          this.contextLost = true;
          this.callbacks.onStatus?.({
            ready: false,
            error:
              "三维显示暂时不可用。请重新加载视图，或检查浏览器硬件加速设置。",
          });
          console.error("Conveyor frame rendering failed:", error);
        }
      }
    };
    this.frame = requestAnimationFrame(this.tick);
  }

  listen(target, type, handler, capture = false) {
    target.addEventListener(type, handler, capture);
    this.listeners.push([target, type, handler, capture]);
  }
  invalidate() {
    this.dirty = true;
  }
  resize() {
    this.width = Math.max(1, this.host.clientWidth);
    this.height = Math.max(1, this.host.clientHeight);
    const aspect = this.width / this.height;
    this.renderer.setSize(this.width, this.height, false);
    this.perspective.aspect = aspect;
    this.perspective.updateProjectionMatrix();
    const half = this.orthoHalf || 8;
    this.orthographic.left = -half * aspect;
    this.orthographic.right = half * aspect;
    this.orthographic.top = half;
    this.orthographic.bottom = -half;
    this.orthographic.updateProjectionMatrix();
    this.invalidate();
  }

  present(snapshot){
    this.snapshot=snapshot;
    this.parcels.update(snapshot,this.project,this.models);
    this.motion.update(snapshot);
    if(this.renderer.shadowMap.enabled)this.renderer.shadowMap.needsUpdate=true;
    this.canvas.dataset.parcelCount=String(this.parcels.count);
  }

  update(options) {
    if (this.disposed) return;
    this.motionFrame=options.motionFrame;
    const economy=options.economy===null?this.software:!!options.economy;
    const powerChanged=this.economy!==economy;
    this.economy=economy;
    this.canvas.dataset.power=economy?"economy":"full";
    const mode = options.renderMode;
    const previousMode = this.renderMode;
    this.renderMode = mode;
    this.editable = options.editable !== false && (!mode || mode === "engineering");
    const changed = this.project !== options.project;
    const oldId = this.project?.id;
    if (changed) this.setProject(options.project);
    else if(powerChanged)this.configurePower();
    this.selectedId = options.selectedId || null;
    if(changed||this.liftSection!==!!options.liftSection){
      this.liftSection=!!options.liftSection;
      for(const {driveUnit} of this.models.values())if(driveUnit)driveUnit.housing.visible=!this.liftSection;
      this.canvas.dataset.liftView=this.liftSection?"section":"exterior";
      this.renderer.shadowMap.needsUpdate=true;
    }
    const nextLabels = options.showLabels !== false;
    if (this.showLabels !== nextLabels) {
      this.showLabels = nextLabels;
      this.invalidate();
    }
    const nextTheme = options.sceneTheme === "blueprint" ? "blueprint" : "light";
    if (this.sceneTheme !== nextTheme) {
      this.sceneTheme = nextTheme;
      const isDark = nextTheme === "blueprint";
      this.scene.background = new THREE.Color(isDark ? "#0b1522" : "#edf2f7");
      this.renderer.toneMappingExposure = isDark ? 1.08 : 0.94;
      if (this.project) {
        if (this.ground) disposeTree(this.ground);
        this.ground = createGround(this.project.floor, isDark);
        this.scene.add(this.ground);
      }
      this.updateHighlights();
    }
    const showConnections = options.showConnections !== false;
    if (this.showConnections !== showConnections) {
      this.showConnections = showConnections;
      this.updateConnections();
    }
    this.updateHighlights();
    if(changed||(!this.motionFrame&&this.snapshot!==options.simulation))
      this.present(options.simulation);
    if (mode || previousMode) {
      applyRenderMode(mode || "engineering",this);
      this.labelLayer.hidden = !!mode && mode !== "engineering";
      this.connections.visible = !this.labelLayer.hidden;
      for (const part of this.ground.children)
        if (part.isLine || part.isLineSegments) part.visible = !this.labelLayer.hidden;
      if (!mode) {
        this.parcels.group.visible = true;
        if (this.motion.mesh) this.motion.mesh.visible = true;
      }
    }
    const nextView = options.viewMode === "2d" ? "2d" : "3d";
    if (this.ground) {
      const reflect = !this.economy && nextView === "3d" && this.sceneTheme === "light" &&
        this.models.size > 0 && this.models.size <= 12 &&
        this.renderer.extensions.has("EXT_color_buffer_float");
      let mirror = this.ground.children.find(part=>part.isReflector);
      if (reflect && !mirror) mirror = floorReflection(this.ground,this.ground.children[0]);
      if (mirror) mirror.visible = reflect;
    }
    const viewChanged = nextView !== this.viewMode;
    if (viewChanged) {
      this.cancelDrag();
      this.viewMode = nextView;
      this.camera = nextView === "2d" ? this.orthographic : this.perspective;
      this.controls.object = this.camera;
      this.controls.enableRotate = nextView !== "2d";
      this.controls.mouseButtons.LEFT =
        nextView === "2d" ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
      this.controls.touches.ONE =
        nextView === "2d" ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE;
      this.canvas.dataset.viewMode = nextView;
    }
    if (
      viewChanged ||
      oldId !== this.project?.id ||
      this.fitToken !== options.fitToken ||
      (options.cameraPreset && options.cameraPreset !== this.cameraPreset)
    ) {
      this.fitToken = options.fitToken;
      this.cameraPreset = options.cameraPreset || null;
      this.fit(options.cameraPreset);
    }
    if (options.focus !== this.focus) {
      this.focus=options.focus;
      if(this.focus&&nextView==="3d"){
        const model=this.models.get(this.focus.id);
        const lift=model?.driveUnit;
        if(lift){
          const g=lift.unit.drive;
          const {landing}=this.focus;
          const upper=landing==="upper";
          const x=landing?(upper&&!g.same?.37:-.37):0;
          const y=landing?(upper?g.stroke:.16):g.stroke/2;
          const p=lift.body.localToWorld(new THREE.Vector3(x,y,0));
          const distance=landing?2.32:Math.max(3.6,(g.stroke+1.4)*1.46);
          const offset=new THREE.Vector3(landing?-.32:-.46,landing?.39:.29,g.same?1:-1).normalize()
            .multiplyScalar(Math.max(distance,2.7/Math.max(.4,this.width/this.height)))
            .applyQuaternion(model.quaternion);
          this.controls.target.copy(p);
          this.camera.position.copy(p).add(offset);
          this.camera.lookAt(p);
          this.controls.update();
        }else this.fit(this.project.nodes.some(n=>Math.abs(n.params.liftMode)===1)?null:"front");
      }
    }
    this.invalidate();
  }

  setProject(project) {
    if (!project) return;
    this.batches?.dispose();
    this.project = project;
    const compact = project.nodes.length > 80;
    const live = new Set(project.nodes.map((node) => node.id));
    for (const [id, group] of this.models) {
      if (!live.has(id)) {
        this.cache.release(group);
        this.models.delete(id);
        this.labels.get(id)?.remove();
        this.labels.delete(id);
      }
    }
    for (const node of project.nodes) {
      const quality = node.assetId==="studio.lsl"&&!compact&&hasSectionSpace(node.params)?"working":compact?"compact":"full";
      let group = this.models.get(node.id);
      if (group && group.userData.cacheKey !== modelKey(node, quality)) {
        this.cache.release(group);
        group = null;
      }
      if (!group) {
        group = this.cache.acquire(node, quality);
        group.userData.nodeId = node.id;
        this.equipment.add(group);
        this.models.set(node.id, group);
      }
      if (this.drag?.id !== node.id) {
        group.position.set(node.position.x, node.position.y, node.position.z);
        group.rotation.y = -node.rotation;
        group.updateMatrix();
      }
      let label = this.labels.get(node.id);
      if (!label) {
        label = document.createElement("div");
        label.dataset.nodeLabel = node.id;
        label.style.cssText =
          "position:absolute;left:0;top:0;white-space:nowrap;max-width:170px;overflow:hidden;text-overflow:ellipsis;font:500 10px/1.4 system-ui,sans-serif;padding:3px 7px;border-radius:5px;color:#546b7b;background:rgba(250,252,254,.88);border:1px solid rgba(205,216,225,.75);box-shadow:0 2px 5px rgba(44,64,82,.03);transform:translate(-50%,-100%);";
        this.labelLayer.append(label);
        this.labels.set(node.id, label);
      }
      label.textContent = node.label;
    }
    const floorKey = `${project.floor.width}:${project.floor.depth}:${this.sceneTheme}`;
    if (floorKey !== this.floorKey) {
      if (this.ground) disposeTree(this.ground);
      this.floorKey = floorKey;
      this.ground = createGround(project.floor, this.sceneTheme === "blueprint");
      this.scene.add(this.ground);
    }
    this.motion.setProject(project, this.models);
    this.batches = project.nodes.length > 12 ? batchEquipment(project, this.models, this.scene) : null;
    this.movingGroups = project.nodes.filter(node => node.type === "lift" ||
      this.models.get(node.id).getObjectByName("crossBelts")).map(node => this.models.get(node.id));
    this.equipment.updateMatrixWorld(true);
    this.configurePower();
    this.updateShadow();
    this.updateConnections();
    this.canvas.dataset.nodeCount = String(project.nodes.length);
    this.canvas.dataset.viewMode = this.viewMode;
    this.callbacks.onReady?.({
      ready: true,
      renderer: "WebGL2",
      nodeCount: project.nodes.length,
      parcelCount: this.parcels.count,
    });
  }

  configurePower(){
    const size=this.project.nodes.length;
    this.renderer.shadowMap.enabled=!this.economy&&size<=120;
    this.renderer.shadowMap.needsUpdate=true;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,this.economy?1:size>80?1.25:1.75));
    this.resize();
  }

  updateShadow() {
    const box = this.models.size
      ? new THREE.Box3().setFromObject(this.equipment)
      : new THREE.Box3(
          new THREE.Vector3(-5, 0, -5),
          new THREE.Vector3(5, 1, 5),
        );
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const extent = Math.max(3, size.length() * 0.72);
    this.sun.position
      .copy(center)
      .add(new THREE.Vector3(-extent * 0.62, extent * 1.4, extent * 0.7));
    this.sun.target.position.copy(center);
    Object.assign(this.sun.shadow.camera, {
      left: -extent,
      right: extent,
      top: extent,
      bottom: -extent,
      far: extent * 5,
    });
    this.sun.shadow.camera.updateProjectionMatrix();
    this.renderer.shadowMap.needsUpdate = true;
  }

  updateConnections() {
    disposeTree(this.connections);
    this.connections = new THREE.Group();
    this.scene.add(this.connections);
    if (!this.project || this.showConnections === false) return;
    const nodes = new Map(
      this.project.nodes.map((node) => {
        const group = this.models.get(node.id);
        return [
          node.id,
          this.drag?.id === node.id && group
            ? {
                ...node,
                position: {
                  x: group.position.x,
                  y: group.position.y,
                  z: group.position.z,
                },
                rotation: -group.rotation.y,
              }
            : node,
        ];
      }),
    );
    const valid = [],
      gaps = [];
    for (const edge of this.project.connections) {
      const source = nodes.get(edge.from.nodeId),
        target = nodes.get(edge.to.nodeId);
      if (!source || !target) continue;
      const a = portsFor(source).find((port) => port.id === edge.from.portId);
      const b = portsFor(target).find((port) => port.id === edge.to.portId);
      if (!a || !b) continue;
      const values = distance3(a.position, b.position) <= 0.12 ? valid : gaps;
      const start = new THREE.Vector3(
        a.position.x - Math.cos(a.direction) * 0.19,
        a.position.y + 0.037,
        a.position.z - Math.sin(a.direction) * 0.19,
      );
      const end = new THREE.Vector3(
        b.position.x - Math.cos(b.direction) * 0.19,
        b.position.y + 0.037,
        b.position.z - Math.sin(b.direction) * 0.19,
      );
      if (values === valid) values.push(...start.toArray(), ...end.toArray());
      else {
        const middle = start.clone().lerp(end, 0.5);
        middle.y =
          Math.max(start.y, end.y) +
          Math.min(distance3(start, end) * 0.12, 0.6);
        const curve = new THREE.QuadraticBezierCurve3(start, middle, end);
        const points = curve.getPoints(16);
        for (let i = 1; i < points.length; i += 1)
          values.push(...points[i - 1].toArray(), ...points[i].toArray());
      }
    }
    for (const [vertices, tint, opacity] of [
      [valid, "#36a58d", 0.72],
      [gaps, "#e3883a", 0.9],
    ]) {
      if (!vertices.length) continue;
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute(
        "position",
        new THREE.Float32BufferAttribute(vertices, 3),
      );
      const material = new THREE.LineDashedMaterial({
        color: tint,
        opacity,
        transparent: true,
        dashSize: 0.16,
        gapSize: 0.075,
        depthTest: false,
      });
      const line = new THREE.LineSegments(geometry, material);
      line.computeLineDistances();
      line.renderOrder = 4;
      this.connections.add(line);
    }
  }

  updateHighlights() {
    for (const [id, group] of this.models) {
      group.getObjectByName("ports").visible=this.editable||!!this.renderMode;
      const selected = id === this.selectedId;
      const highlight = group.getObjectByName("highlight");
      highlight.visible = (!this.renderMode || this.renderMode === "engineering") &&
        (selected || id === this.hoverId);
      highlight.traverse((object) => {
        if (object.isMesh)
          object.material = selected
            ? this.materials.selected
            : this.materials.hover;
      });
      const label = this.labels.get(id);
      const isDark = this.sceneTheme === "blueprint";
      label.style.color = selected ? "#ffffff" : isDark ? "#e2ecf7" : "#1e344b";
      label.style.borderColor = selected
        ? "#005bac"
        : isDark
          ? "rgba(96,142,190,.42)"
          : "rgba(182,199,218,.82)";
      label.style.background = selected
        ? "rgba(0,91,172,.94)"
        : isDark
          ? "rgba(15,27,44,.86)"
          : "rgba(255,255,255,.9)";
      label.style.fontWeight = selected ? "650" : "550";
      label.style.zIndex = selected ? "3" : "1";
    }
    this.invalidate();
  }
  setHover(id) {
    if (id === this.hoverId) return;
    this.hoverId = id;
    this.canvas.style.cursor = this.drag
      ? "grabbing"
      : id && this.editable
        ? "grab"
        : "default";
    this.updateHighlights();
  }

  updateLabels() {
    this.camera.updateMatrixWorld();
    const projected = new THREE.Vector3();
    const showAll = this.showLabels && this.models.size <= 24;
    const placed = [];
    // Prioritize selected & hovered nodes first so collision declutter never hides active equipment.
    const entries = [...this.labels.entries()].filter(([id, label]) => {
      if (showAll || id === this.selectedId || id === this.hoverId) return true;
      if (label.style.display !== "none") label.style.display = "none";
      return false;
    }).sort(([a], [b]) => {
      const score = (id) => (id === this.selectedId ? 2 : id === this.hoverId ? 1 : 0);
      return score(b) - score(a);
    });
    for (const [id, label] of entries) {
      const group = this.models.get(id),
        bounds = group.userData.bounds;
      projected.set(
        (bounds.min[0] + bounds.max[0]) / 2,
        bounds.max[1] + 0.16,
        (bounds.min[2] + bounds.max[2]) / 2,
      );
      group.localToWorld(projected);
      projected.project(this.camera);
      const isFocus = id === this.selectedId || id === this.hoverId;
      let visible =
        (showAll || isFocus) &&
        projected.z < 1 &&
        projected.z > -1 &&
        Math.abs(projected.x) < 1.12 &&
        Math.abs(projected.y) < 1.12;
      const sx = (projected.x * 0.5 + 0.5) * this.width;
      const sy = (-projected.y * 0.5 + 0.5) * this.height;
      if (visible && !isFocus) {
        const overlaps = placed.some(
          ([px, py]) => Math.abs(px - sx) < 92 && Math.abs(py - sy) < 26,
        );
        if (overlaps) visible = false;
      }
      label.style.display = visible ? "block" : "none";
      if (visible) {
        placed.push([sx, sy]);
        label.style.left = `${sx}px`;
        label.style.top = `${sy}px`;
      }
    }
  }

  fit(preset = null) {
    if (!this.project) return;
    this.equipment.updateMatrixWorld(true);
    const box = this.models.size
      ? new THREE.Box3().setFromObject(this.equipment)
      : new THREE.Box3(
          new THREE.Vector3(-3, 0, -3),
          new THREE.Vector3(3, 1, 3),
        );
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    center.y *= 0.6;
    const aspect = Math.max(0.25, this.width / this.height);
    if (this.viewMode === "2d") {
      this.orthoHalf = Math.max(2.8, size.z / 2 + 1, (size.x / 2 + 1) / aspect);
      this.orthographic.zoom = 1;
      this.resize();
      this.camera.position.set(
        center.x,
        Math.max(30, size.length() * 2),
        center.z,
      );
    } else {
      // Fit the projected box, rather than a bounding sphere. A long, nearly
      // flat conveyor would otherwise occupy only half the available viewport.
      const presetDir =
        preset === "front"
          ? new THREE.Vector3(0, 0.36, 1.55)
          : preset === "side"
            ? new THREE.Vector3(1.55, 0.42, 0.08)
            : new THREE.Vector3(1.1, 1.0, 1.38);
      const back = presetDir.normalize();
      const right = new THREE.Vector3().crossVectors(up, back).normalize();
      const screenUp = new THREE.Vector3()
        .crossVectors(back, right)
        .normalize();
      const tangent = Math.tan((this.perspective.fov * Math.PI) / 360);
      let distance = 4;
      for (const x of [box.min.x, box.max.x]) {
        for (const y of [box.min.y, box.max.y]) {
          for (const z of [box.min.z, box.max.z]) {
            const corner = new THREE.Vector3(x, y, z).sub(center);
            const required = Math.max(
              Math.abs(corner.dot(right)) / (tangent * aspect),
              Math.abs(corner.dot(screenUp)) / tangent,
            );
            distance = Math.max(distance, corner.dot(back) + required);
          }
        }
      }
      this.camera.position
        .copy(center)
        .add(back.multiplyScalar(distance * 1.12));
    }
    this.controls.target.copy(center);
    this.camera.lookAt(center);
    this.controls.update();
    this.invalidate();
  }

  setPointer(event) {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      (-(event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.pointer, this.camera);
  }
  pick(event) {
    if (!this.raycaster) return null;
    this.setPointer(event);
    this.equipment.updateMatrixWorld(true);
    const hits = this.raycaster.intersectObjects(this.equipment.children, true);
    for (const hit of hits) {
      let object = hit.object;
      while (object && !object.userData.nodeId) object = object.parent;
      if (object) return object.userData.nodeId;
    }
    return null;
  }
  planePoint(event, height = 0) {
    this.setPointer(event);
    this.groundPlane.constant = -height;
    return this.raycaster.ray.intersectPlane(
      this.groundPlane,
      new THREE.Vector3(),
    );
  }

  pointerDown(event) {
    if (event.button !== 0 || !this.project) return;
    if (this.drag) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    const id = this.pick(event);
    this.down = {
      id,
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
    };
    if (
      !id ||
      !this.editable ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    )
      return;
    const group = this.models.get(id);
    const point = this.planePoint(event, group.position.y);
    if (!point) return;
    this.callbacks.onSelect?.(id);
    this.drag = {
      id,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      position: group.position.clone(),
      rotation: group.rotation.y,
      offset: point.sub(group.position),
      moved: false,
    };
    this.controls.enabled = false;
    this.canvas.setPointerCapture(event.pointerId);
    this.canvas.style.cursor = "grabbing";
    event.preventDefault();
    event.stopImmediatePropagation();
  }
  pointerMove(event) {
    if (this.drag && this.drag.pointerId === event.pointerId) {
      const drag = this.drag;
      if (
        !drag.moved &&
        Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 4
      )
        return;
      const point = this.planePoint(event, drag.position.y);
      if (!point) return;
      drag.moved = true;
      const group = this.models.get(drag.id);
      const snap = (value) =>
        Math.max(
          -10000,
          Math.min(
            10000,
            event.altKey ? value : Math.round(value / 0.05) * 0.05,
          ),
        );
      group.position.set(
        snap(point.x - drag.offset.x),
        drag.position.y,
        snap(point.z - drag.offset.z),
      );
      group.updateMatrix();
      this.motion.previewDrag(drag, group.position);
      this.updateConnections();
      this.renderer.shadowMap.needsUpdate = true;
      this.invalidate();
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    if (event.buttons || performance.now() - this.lastHover < 45) return;
    this.lastHover = performance.now();
    this.setHover(this.pick(event));
  }
  pointerUp(event) {
    if (this.drag?.pointerId === event.pointerId) {
      const drag = this.drag,
        group = this.models.get(drag.id);
      this.drag = null;
      this.controls.enabled = true;
      this.canvas.style.cursor = "grab";
      if (this.canvas.hasPointerCapture(event.pointerId))
        this.canvas.releasePointerCapture(event.pointerId);
      if (
        drag.moved &&
        group &&
        group.position.distanceTo(drag.position) > 0.0001
      ) {
        this.callbacks.onNodeTransform?.(drag.id, {
          position: {
            x: group.position.x,
            y: group.position.y,
            z: group.position.z,
          },
          rotation: -group.rotation.y,
        });
      }
      this.down = null;
      this.updateShadow();
      this.invalidate();
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    if (
      this.down?.pointerId === event.pointerId &&
      Math.hypot(event.clientX - this.down.x, event.clientY - this.down.y) < 4
    ) {
      this.callbacks.onSelect?.(this.down.id);
    }
    this.down = null;
  }
  cancelDrag(event) {
    if (!this.drag || (event && event.pointerId !== this.drag.pointerId))
      return;
    const drag = this.drag,
      group = this.models.get(drag.id);
    if (group) {
      group.position.copy(drag.position);
      this.motion.previewDrag(drag, group.position);
      group.rotation.y = drag.rotation;
      group.updateMatrix();
    }
    if (this.canvas.hasPointerCapture(drag.pointerId))
      this.canvas.releasePointerCapture(drag.pointerId);
    this.drag = null;
    this.down = null;
    if (this.controls) this.controls.enabled = true;
    this.canvas.style.cursor = "default";
    this.updateConnections();
    this.updateShadow();
    this.invalidate();
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.resizeObserver.disconnect();
    for (const [target, type, handler, capture] of this.listeners)
      target.removeEventListener(type, handler, capture);
    this.controls.dispose();
    this.batches?.dispose();
    for (const model of this.models.values()) this.cache.release(model);
    this.cache.dispose();
    this.models.clear();
    this.equipment.clear();
    disposeMaterials(this.materials);
    this.parcels.dispose();
    this.motion.dispose();
    if (this.ground) disposeTree(this.ground);
    disposeTree(this.connections);
    this.environment.dispose();
    this.sun.shadow.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.canvas.remove();
    this.labelLayer.remove();
    this.labels.clear();
    this.scene.clear();
  }
}
