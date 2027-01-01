# Conveyor Studio Frontend v2 → Codex 集成与资产交接文档

## 2027-01-01 大规模三维折返线

原有界面与设计流程保留。超过 80 台时统计面板合并刷新，三维独立更新。拖动预览同步辊筒标记，取消或撤销可复原。详见[大线实测](LARGE_3D.md)。

## 2027-01-01 客户端流畅度与低配置运行

App 提供 motionFrame，SceneView 独立绘制运动帧。工艺仿真可选运行图，使用 Canvas 2D 并卸载 WebGL 视图。软件渲染时优先用运行图。保留原有设备和工况数据。详见[验证记录](CLIENT_PLAYBACK.md)。

## 2027-01-01 双层循环与提升机剖面

本轮获授权在 App、SceneView、SeriesPicker、SimulationView、局部 CSS 和渲染引擎中接入视图与工况。未修改产品网站。liftSection 为当前会话的视图状态，近景按钮指向当前提升机的直接下游。详见[操作和集成](INSTALLED_LOOPS.md)。

## 2027-01-01 进出料与空返近景

[READ] 集成基线 f88a56f，已核对前端 10d06a0。保留 SeriesPicker 中分组后的 12 条新增样线，以及 SimulationView 的整箱装卸和侧移阶段。仅录制脚本使用跟随机位。未改产品站、主相机和 CSS。 详见 [升降方向样线](LIFT_PORTS.md)。

## 2027-01-01 双层循环与选中删除

[READ] 基于 f18306b，复核前端 10d06a0。共同文件保留 App 的 delete-selected、SeriesPicker 与 PlannerPanels 的 liftMode、SimulationView 的回圈与等待显示、QuoteView 的方向，以及 engine.mjs 中 1 号箱标记。未改产品站、相机与 CSS。 详见 [操作与验证](LOOP_REVIEW.md)。

## 2027-01-01 选型预览、整线改宽与出料诊断

[READ] 以集成分支 28dac37 为本轮起点，核对前端 10d06a0 和产品站 07727b1。按新授权，设备建模、选型、规划、运动、仿真及必要的前端接入可跨文件集成，先核对共同文件最新提交。产品网站、整体视觉和体验仍由反重力负责。保留原样式和主场景相机。合入时保留 App 的 onResizeLine、PlannerPanels 的整线宽度入口、SeriesPicker 实时模型、CatalogView 的有效宽度说明及 SimulationView 的出料诊断。

## 前端 v2 原交接记录

- **日期**：2026-12-31
- **前端工作分支**：
  - `ygao1981/3d-builds` → `feature/conveyor-studio-frontend-v2`（基于 `118e522b2cc930ecd770c21837442af782d9e232`）
  - `ygao1981/Lisen` → `feat/conveyor-studio-integration`（基于 `46c830f0740bf93acf32b3958b23aff9b078b963`）
- **协作边界遵守情况**：
  - **未改动** `shared/*`、`server/*`、`src/scene/geometry.mjs`、`src/scene/models.mjs`、数据库结构、报价/仿真核心算法或 API 契约。
  - **仅优化**前端界面、样式系统、官方品牌资产、三维灯光/背景/标签避让/视角预设，以及与 Lisen 产品中心之间的双向深链集成。

---

## 1. 本轮前端已完成交付与验收证据

### 1.1 Conveyor Studio v2（`apps/conveyor-studio`）
- **视觉与品牌升级**：引入官方 `/lisen-logo.svg`、统一力生蓝 `#005BAC` 令牌、将全站 muted 文本对比度由 `#8290a3`（未达 AA）提升至 `#4a5e73`（≥ 5.7:1 WCAG 2.2 AA）；目录首屏升级为深蓝工业旗舰展示条，报价单升级为 Twenty 风格细线表格与官方抬头。
- **半噪点减负与画布释放**：压缩冗余 `planner-heading` 为 40px 紧凑指令栏，显著扩大三维规划画布可视面积。
- **三维标签避让与双场景背景**：
  - `src/scene/engine.mjs` 增加屏幕空间标签碰撞避让算法与 `showLabels` 开关；仿真页默认仅突出当前焦点设备（蓝底白字胶囊），彻底消除基线 `simulation-result.png` 中 8 个大白框堆叠遮挡包裹的问题。
  - 新增 `sceneTheme` 切换（`明亮展厅` / `蓝图深景`），仅改变背景色、地面网格与曝光参数，不改变任何设备几何、端口位置或仿真轨迹。
- **产品中心双向集成**：
  - 支持 URL 深链参数：`?view=catalog|planner|simulation|quote&template=starter|sorting|pallet|empty&productUrl=<LisenBaseUrl>`。
  - `CatalogView` 为 8 类参数化模块补充对应力生官方画册系列跳转（`LRCA`、`TRCB`、`SBCB`、`BRCA`、`RSSA / DSYZ`、`LS-W / LS-L` 等）；左侧栏新增「输送产品专区 ↗」返回入口。
- **实测结果**：
  - `npm test`：**50 / 50 PASS**
  - `npm run build`：**PASS（382 ms）**
  - `npm run test:browser`（Edge 159 + WebGL2 + SQLite + 390/320 窄屏）：**11 / 11 PASS，0 控制台错误**

### 1.2 Lisen 产品中心输送专区（`feat/conveyor-studio-integration`）
- 新增 5 个中英文双语页面：`conveying.html`（输送事业部旗舰中枢）、`conveying-roller.html`、`conveying-belt.html`、`conveying-transfer.html`、`conveying-lifter.html`，并在 `products.html#conveying` 接入专区入口与 4 大系列卡片。
- 内置 **工艺筛选器**、**官方 6 机型编码实时解码器**（`LRCA`/`TRCB`/`SBCB`/`BRCA`/`DSYZ`/`RSSA`）、**4 段脱敏工厂实拍视频**、**`LS-W` / `LS-L` 升降机参数矩阵** 及 **Conveyor Studio 模板一键直达入口**。
- 实测：`node catalog/build.mjs` PASS，`scripts/check-10096-handoff.py` 3/3 回归套件 PASS，输送专区 5 页中英文 + 390/320 窄屏 + 零坏图 + 零报错 PASS。

---

## 2. 提交给 Codex 的三维资产清单与契约需求

当前 Conveyor Studio 使用 8 类程序化几何模型；结合本轮整理的力生官方参数册（`产品参数.pdf` 与 `升降机规格参数.xlsx`），建议 Codex 按以下优先级补充/校准三维资产与工程节点，前端按统一 `assetId` / `catalog` 契约无缝接入，无需重做 UI：

| 优先级 | 对应官方系列 | 建议 `type` / `assetId` | 关键几何与端口契约要求 | 前端展示视角建议 |
|---|---|---|---|---|
| **P0** | **LRCA 直线辊道** | `roller` / `lisen-lrca-v1` | BF 400–800 mm，辊径 Ø50 mm，P=60/90/120/150 mm，总长 ≤ 3.6 m，DC24V 电辊筒细节 + 侧导轨 HSG 50–120 mm | 3/4 等轴 + 端面接口特写 |
| **P0** | **TRCB 转弯辊道** | `curve` / `lisen-trcb-v1` | 内径 r=830 mm，3.6° 锥形辊筒，支持 30°/45°/60°/90°（当前仅固定 90° 左转，建议扩展角度与左/右向） | 俯视 2D + 外侧弧线 3/4 |
| **P0** | **SBCB 斜坡皮带机** | `incline-belt`（或扩展 `belt.inclineDeg`） | 爬坡角 6°/9°/12°/15°/18°，底/顶部各 720 mm 水平过渡段，出口高度 `y + liftDelta` 自动抬升，SEW/Nord 侧装电机 | 侧立面 25° 展示高差与水平过渡 |
| **P0** | **LS-W 往复式 / LS-L 连续式升降机** | `lift` / `lisen-lsw-v1` & `lisen-lsl-v1` | 区分往复轿厢（C/Z/L 进出、最高 50 m）与连续托板链（Z/C 进出、最高 15 m），外框力生蓝防护网井道 | 仰角 3/4 展现井道与跨层出口 |
| **P1** | **BRCA 斜口合流/分流辊道** | `merge` / `lisen-brca-v1` | 30° / 45° 斜口，支持左侧 A / 右侧 B 衔接方向 | 俯视 2D 强调合流切角 |
| **P1** | **DSYZ 嵌入式顶升移载机** | `diverter` / `lisen-dsyz-v1` | 嵌入主辊道下方，90° 正交顶升皮带组（YL = BF - 60 mm），顶升动画与直行/移载互斥 | 近景 45° 突出顶升机构 |
| **P1** | **RSSA 圆带轮转向分拣机** | `diverter` / `lisen-rssa-v1` | 5 排 (610 mm) / 10 排 (1000 mm) 包胶摆轮矩阵，支持 ±30°/±45° 摆轮偏转动画 | 俯视 45° 展示摆轮联动 |
| **P2** | **伸缩皮带装车机 & 单件分离机** | `telescopic` / `singulator` | 多级伸缩节动画（月台装车场景）；单件分离多单元差速皮带阵列 + 上方力生视觉龙门 | 月台对接视角 / 龙门正面 |

### 2.1 给 Codex 后端 / 域模型的 3 项小协同需求（非阻塞）
1. **`?add=<type>` 自动定位与添加**：当前前端已支持 `?view=` 与 `?template=` 预载；若需要从产品页点击「在 3D 工作台配置此机型」时在现有草稿上直接追加对应模块并聚焦，建议在 `shared/project.mjs` 确认多角度转弯与斜坡高度端口后再联动开启。
2. **正式核准目录（`approved` Catalog）接入**：当前 Studio 仍诚实标注 `demo-2026.12.30-1` 样例价；待商务与机械部门签核 `LRCA / TRCB / SBCB / BRCA / DSYZ / RSSA / LS-W / LS-L` 正式单价后，可直接通过 `PUT /api/catalog` 发布正式版本，前端已原生支持正式/样例/待核价三态展示。
3. **跨站点部署配置**：生产或内网联调部署时，Lisen 静态站只需在页头注入 `window.LISEN_STUDIO_URL = "https://<studio-host>"`（或 URL 传参 `?studio=...`），Conveyor Studio 通过 `?productUrl=https://<lisen-host>` 即可实现零改码跨域名互通。
