# 三维资产交接 · 2026-12-31

起点 feature/conveyor-studio-v1 @ 118e522b2cc930ecd770c21837442af782d9e232。开发分支 feature/conveyor-studio-backend-v2。以实际提交及测试为准。

## 文件归属

本分支维护 src/scene/models.mjs、geometry.mjs、assets.mjs、motion.mjs、共享业务模型及资产脚本。engine.mjs 仅由本分支迁出 RollerMotion 和接入快照，保留构造和 update 接口、相机、交互、标签及场景所有权。请前端保留这两个运动调用点，SceneView.jsx 和界面归前端。冲突由集成分支按符号复核。未收到对端回执。

## 批次 A · studio-assets/2

从应用目录直接导入。保留 createModel(node, materials, quality) 和 ModelCache 接口。

```js
import { createMaterials, disposeMaterials } from "./src/scene/models.mjs";
import { loadAsset } from "./src/scene/assets.mjs";
import { disposeGroupGeometry } from "./src/scene/geometry.mjs";
const materials = createMaterials();
const { node, group, descriptor } = loadAsset("studio.chain", materials, {
  quality: "compact", params: { length: 4, width: 0.8 }
});
// group 为局部坐标，node 可写入项目。移除后释放独立模型，最后释放共享材质。
disposeGroupGeometry(group);
disposeMaterials(materials);
```

| ID 前缀 studio. | 用途与限制 |
|---|---|
| belt、roller、buffer、scanner | 直线皮带、动力辊道、积放、扫码。传感器和支撑为示意 |
| merge、diverter、curve | 合分流和 90° 弯道。branch 端口按输送方向区分输入与输出 |
| lift | 跨层，出口高差由 liftHeight 控制 |
| chain（新增） | 双承载轨和端轴，轨距为规划宽度的 58%，仿真要求货物跨越两轨，未校核底部形状 |
| telescopic（新增） | 三段不同截面的侧梁与底座，length 指当前展开总长，未模拟伸缩执行器 |

以上为自建 MIT 规划模型 2.0.0。局部底部中心、米、Y 向上、直行 +X，弯道 length 为半径。width 为输送宽度，height 为输送面标高，speed 为米/秒，capacity 为件数，serviceSeconds 为秒。范围与默认值来自 shared/catalog.mjs。bounds 为机械本体局部包围盒，editorBounds 另含操作标志。展示可隐藏 ports。full 与 compact 共用端口，精简版减少支脚细节、滚筒分段和链节。均未获制造核准。

执行 `node scripts/assets.mjs` 生成 test-results/assets/catalog.json 和 20 个 PNG，再执行 `node scripts/assets.mjs --check` 按同一环境重建比对。目录含参数、端口、运动、三角数、来源和 PNG 摘要。无需上传模型包。两个新增资产沿用 v1 的 belt 直线路由，通过 node.assetId 区分，前端可用 loadAsset 返回的 node 加入项目。价表与资产不匹配时分行并待核价。前端选型入口由反重力承接。

[RUN] 38 项原域与模型测试、2 项新增测试通过。可选 GLB 采用 `node scripts/prepare-assets.mjs --check <资产库根目录>`，本机核对 10/10，未安装入站点。许可见 [来源台账](ASSETS_AND_PROVENANCE.md)。

## 批次 B · 运动与总览

[READ] 入口 src/scene/motion.mjs 的 EquipmentMotion 接收 scene，setProject(project, models) 要求按 node.id 索引已放置模型。update(snapshot) 读取节点 driveSeconds 和 liftOffset，dispose() 释放标记实例。engine.mjs 只替换原 RollerMotion 的导入与调用。模型的 carriage 跟随同一仿真快照，空载回程、故障保持和复位均由域模型决定。滚筒按 v/r、传送带及两条链轨按速度更新标记。未实现分区独立启停、链节啮合或伸缩段动态变长。

[READ] 只读总览可用 geometry.mjs 的 instanceOverview(groups)，加入返回的 layer；原组保留在场景外持有几何，先 dispose() 总览再归还 ModelCache。批处理只用于静止姿态，不用于逐台编辑或动态平台。三维组件、产品卡片和相机未变。

[RUN] 复测入口 node tests/assets-browser.mjs。检查 20 个精度版本的实际尺寸和端口、升降暂停与随动、滚筒启停、200 台 10 原型混合场景。输出 test-results/assets-webgl.json 及截图。
