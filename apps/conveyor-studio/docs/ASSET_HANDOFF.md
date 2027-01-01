# 三维资产交接 · 2026-12-31

## 2027-01-01 大规模三维折返线

刚性重复部件使用实例绘制。共享几何体保留原始索引。新增活动件须确认是否应排除合批，并核对工作视图的世界矩阵更新。详见[大线实测](LARGE_3D.md)。

## 2027-01-01 客户端流畅度与低配置运行

LS-L 客户端动画改为按链行程插值。默认光影保留链节孔、齿形和托板截面，链板使用无损索引并按相机裁剪。新增扫掠间隙报告。详见[验证记录](CLIENT_PLAYBACK.md)。

## 2027-01-01 双层循环与提升机剖面

LS-L 双链剖面 1.1 已接入方案设计和工艺仿真。外观和剖面共用机构，升降方向由 liftMode 控制，保留已有资产编号和静态目录模型。设备交接段缩至端口，外侧安装板、联轴段、减速机和防护网随外观切换。详见[双层循环接入](INSTALLED_LOOPS.md)。

## 2027-01-01 双链三维剖面

[READ] 新增独立 LS-L 三维剖面 1.0。createChainSection 提供 A 内链、B 外链、槽形件、两侧链轮和可剖切组件。使用 lslUp1、lslUp2，保留默认 2.6.1 和产品站。 详见[绕链与干涉验证](CHAIN_SECTION.md)。

## 2027-01-01 连续式提升机透明侧剖

[READ] studio.lsl 2.6.1。C 型上下两端绕错位轮折返，回升与下卷间距 72 mm。Z 型回程未变。loadAsset、slatPose 和项目格式兼容。规划尺寸未获制造核准。 详见[动作、来源与复测](LIFT_SECTIONS.md)。

## 2027-01-01 现场动作与全目录复核

[READ] studio.lsl 2.6.0，studio.merge、studio.diverter、studio.scanner 2.0.1。loadAsset及方向键不变。原 C 型内部 tablePose、tableN、tableRollers 由 slatPose 和 traySlats 替代，含两侧销轴、连接片及上部导向。目录图已更新。实拍无法确认完整绕链结构，按规划级交接。 详见[复核记录](MECHANISM_REVIEW.md)。

## 2027-01-01 进出料与空返近景

[READ] studio.lsl 与 studio.lsw 版本 2.5.0，通用 studio.lift 版本 2.1.1。沿用 loadAsset 接口，C 型增加尾轮与托板标记，Z 型收窄折返板条背面，LS-W 侧向移载增加 cassette、sideBelts 和 beltMarks。目录图从模型重绘。示例 createLine("lswDown4")。未导入外部模型或图纸。 详见 [升降方向样线](LIFT_PORTS.md)。

## 2027-01-01 双层循环与选中删除

[READ] studio.lsl 与 studio.lsw 升至 2.4.0，沿用 loadAsset。新参数 liftMode 参与缓存键。C 型连续式按 tableN 与 tableRollers 绑定，Z 型沿用 traySlats。下降轿厢从上层起步。原目录默认视角不变。 详见 [操作与验证](LOOP_REVIEW.md)。

## 2027-01-01 选型预览、整线改宽与出料诊断

[READ] src/scene/asset-preview.mjs 复用 loadAsset 与目录灯光。选型窗口只在有效参数或视角改变后重绘，关闭时释放实例、几何、材质、环境和 WebGL 上下文。无 WebGL 明示默认机型图。21 项资产的版本、目录文件和接口保持不变。node scripts/catalog-thumbnails.mjs --render-check 可在相同显卡与浏览器环境下重绘并比对指纹，不写入目录。

## 2026-12-31 产品选型与整线接驳

[READ] 交付版本以集成分支为准。现有 8 种行为继续兼容，含链条变体共 21 项资产、42 个精度版本。调用 loadAsset("studio.rssa", materials, {quality:"full",params:{length:3.6,branchAngle:Math.PI/6}})。坐标 Y 向上、X 前进，米与弧度。端口由 portsFor 生成，动画由 EquipmentMotion.update(snapshot) 驱动。参数、机型限值和选型提示在 shared/series.mjs，边界见 [整线说明](LINE_SELECTION.md)。

| 资产编号（均以 studio. 开头） | 模型版本 | 来源与参数 |
| --- | --- | --- |
| lrca | 2.2.1 | roller.mjs 的定距辊道与高架斜撑。rollerPitch、rollerDiameter |
| lsl | 2.5.0 | carriers.mjs 的随链托板、折返导向、交接辊与防护网。length、width、liftHeight 控制几何，speed 驱动共链 |
| trcb、mrca、srca | 2.2.0 | line-parts.mjs 的锥套、分列斜辊。turnAngle 或辊距与辊径 |
| brca、rssa、dsyz | 2.2.0 | junction.mjs 的合流裁切辊、转向轮与顶升带组。前两种可调 branchAngle，直角移载保持箱向 |
| belt、sbcb、telescopic、singulator | 2.2.0 | line-parts.mjs 的水平、坡段、伸缩与分离机。坡段用 rise 和 landing，伸缩按展开 length |
| lsw | 2.5.0 | lift.mjs 随行辊、配重与平层机构。liftHeight、speed 与 serviceSeconds |

[RUN] 锁定设计台工程生成 public/studio-assets/index.json 和图像，执行 node scripts/assets.mjs 再执行 node scripts/catalog-thumbnails.mjs。分别追加 --check 可核验。原创程序化规划模型，不包含公司 CAD、非公开模型或第三方文件。新增 [两种提升机运行说明](LIFT_CHAIN_REVIEW.md)。选型基线见 [前版实测](evidence-v2/selection.json)。

起点 feature/conveyor-studio-v1 @ 118e522b2cc930ecd770c21837442af782d9e232。开发分支 feature/conveyor-studio-backend-v2。以实际提交及测试为准。

## 双层线标杆 · 提升机 2.1.0

[READ] 调用 loadAsset("studio.lift", materials, {quality:"full",params:{length:1.2,width:0.72,height:0.64,liftHeight:1.35}})。src/scene/lift.mjs 生成双侧导向架、折边围板、顶部同步轴、驱动、配重和随行辊台。尺寸为米，原点、端口和 carriage 名称不变。full 提供散热片、传感器、接线与紧固件，compact 保留主体和相同运动轴线。原创规划装配，带长、载荷、传动和防护没有制造核准。未引入第三方 CAD 或其衍生几何。

[READ] EquipmentMotion 使用原 liftOffset，新增只读快照字段 deckTravel（累计水平输送米数），旧快照缺此字段时辊面保持静止。ModelCache 按辊道安装标高区分门架和普通支腿。两条路径均从低侧装载、高侧出料、空程回落。tests/double-line.mjs 可重建合成样例，独立线路提示符合设计。没有增加下降出料或虚拟回路。

[RUN] tests/lift.test.mjs 覆盖上下层门架净空、故障、升降回程与参数极值。五个相关测试文件合计 17 项通过。node scripts/assets.mjs --check 校验 20 个版本。目录指纹 87d7573af40afd31f0d966bb0ec11837de6ecaf6308840d5576cd53da0c904d1。

本次集成仅接管 engine.mjs 的光照、地面材质、阴影更新和相关资源释放。反重力保留 SceneView、交互、相机、页面、CSS 与产品站。双方以该记录和分支差异为准，合入时保留前端主题逻辑。

## 文件归属

本次共享入口范围以顶部双层线约定为准。原接口及前端文件归属不变。完整实测和重放步骤见 [双层线验收](LIFT_REVIEW.md)。

本分支维护 src/scene/models.mjs、geometry.mjs、assets.mjs、motion.mjs、共享业务模型及资产脚本。首批 engine.mjs 由本分支迁出 RollerMotion 和接入快照，保留构造和 update 接口、相机、交互、标签及场景所有权。请前端保留这两个运动调用点，SceneView.jsx 和界面归前端。冲突由集成分支按符号复核。未收到对端回执。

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

## 批次 C · 参数和展示资产

新增可选参数（共享域模型、几何、报价和文件）。旧项目省略字段时保持原默认值，含扩展字段的文件要求新版读取。调用 loadAsset 的 params 示例均为合成数据。

- studio.roller 支持 { length: 2.4, rollerPitch: 0.1, rollerDiameter: 0.064 }。辊径和辊距必须同时给出，总长为辊距整数倍，规划最小净隙 0.002 米。显式辊径同时驱动几何、转速和运动标记。
- studio.curve 支持 { length: 2, turnAngle: -Math.PI/4 }，弧度符号决定左右，支持绝对值 15 至 90 度。长度为中心线半径，原点对准两个端口的中点。为带面弯道，非锥形辊道。
- studio.belt 支持 { length: 4, rise: 0.6, landing: 0.5 }，长度为水平投影，两端各留 landing 米，rise 为有符号出口高差。货物俯仰依前后接触点计算，折点检查箱底支撑。平带仍使用原长度口径。
- 对新增配置，目录的 defaults 和 bounds 需同时声明相应可选字段才能匹配价格。前端需给可选字段配中文名、单位和成组编辑，原八项默认目录不变。升降为单轿厢直进直出；连续式、斜口、视觉分离、摆轮转向及完整工程型号仍待型号映射和机械确认。
- src/scene/display-glb.mjs 的 loadDisplayGlb(index, id, signal) 仅接收部署方信任的 assets:prepare 索引。核验来源、文件字节数及 SHA-256，返回 group、descriptor 和 dispose。第三方静态展示不生成运动和端口，沿用源坐标。需安全上下文及允许 Meshopt 解码的浏览器环境；主站默认未加载，未放宽主站 CSP。
- [RUN] 设置 SIMREADY_ROOT 后运行 node tests/assets-browser.mjs，在本机 Vite 浏览器测试中按固定版本读取 10 项 GLB、验证错误指纹。未将 GLB 放入公开分支。

## 联合交接 · 2.0.0 历史基线

[RUN] 后端交付 6bc4759，前端 10d06a0，合并点 f59efa5。批次 A 至 C 同属 2.0.0 的开发过程，复现最终配方须同时固定提交和 [源码清单](evidence/source-manifest.json)。集成版目录 SHA-256 为 56eb4c4bc9bf0ea410a8f9968ab2eed50265c9ce63d0e252ddaeba5ed0d15655。浏览器增加辊面间隙、上下坡面、左右出口网格复核。[实测明细](evidence-v2/integration.json) 记录对照数据。

[READ] 现有模板和菜单仍使用八种基础输送行为。采用新增机型时保留 loadAsset 返回的 assetId，不可只复制 type。端口箭头高于输送面 0.018 米，业务连接使用 descriptor.ports。第三方展示文件不继承机械参数。

## 标杆辊道 2.1.0 · 2026-12-31

[READ] 直接按原方式调用 loadAsset("studio.roller", materials, {quality:"full", params:{length:2.7, width:0.7, height:0.85, rollerPitch:0.09, rollerDiameter:0.05}})。示例为合成尺寸，返回 30 根辊筒。旧工程无需改写。新增 src/scene/roller.mjs，full 与 compact 共享轴线、安装高度、辊距、支撑站位和端口。compact 省略紧固件、线束和传动细节。展示级电动辊筒仅表示外观，减速机构未剖开。驱动、护栏及安装尺寸是规划假设，未获制造核准。运动只表现整段转速，未模拟独立分区、打滑和皮带张力。

[READ] 可选传入 ConveyorScene.update 的 renderMode。engineering 显示网格、端口、连接和选中，product 隐去编辑标记与货物，simulation 隐去编辑标记并显示运行货物。宿主继续负责提供 simulation 快照和决定何时播放。未传时保持原交互。SceneView、相机、页面和站点没有新增控件。无编辑器宿主时可调用 src/scene/render-mode.mjs。实例几何交由 ModelCache.release，独立加载用 disposeGroupGeometry。缩略图运行 node scripts/assets.mjs 后用 --check 比对。索引 SHA-256 为 94cb9dabf3224036cfca4fd061a3cb602976db81f012fe7ad98fe39a8d4effaa。

[RUN] 本地程序 62 项通过，浏览器检查了三种模式与还原、旋转和故障恢复。实际浏览器对照见 [标杆验收](ROLLER_REVIEW.md)。第三方整机和零件仅用于本地对照，主版本无需外部模型。

### 目录图片 · 集成分支

[RUN] public/studio-assets/index.json 列出 10 个全精度模型对应的 768×480 透明 WebP 图。图片按默认配置从真实网格渲染。前端按目录条目的 file 字段取图，地址为 import.meta.env.BASE_URL + "studio-assets/" + file。优先按 node.assetId 找变体，省略时使用 "studio." + type。目录图表达默认规格，查看指定参数应调用 loadAsset。经授权，仅将 ProductSketch.jsx 的绘制内容换为 SVG 容器中的 WebP。保留 type、compact、原 viewBox、类名和样式。目录卡片、详情和规划侧栏共用同一图源。现有组件只传 type，无法区分共用 belt 行为的变体，独立接入时应按完整 assetId 选图。

模型变动时执行 node scripts/catalog-thumbnails.mjs，可设置 STUDIO_BROWSER。使用 --check 对照本地确定性几何目录及已发布图片字节。不同 GPU 渲染结果允许存在像素差异。不要把第三方、内部试选及客户文件加入公开目录。
