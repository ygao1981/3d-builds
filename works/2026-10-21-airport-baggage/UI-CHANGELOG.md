# 郑州新郑国际机场货站工艺系统 · 前端界面变更与客户定稿记录

- 文档类型：界面变更记录与客户定稿（`UI-CHANGELOG` / 客户定稿主入口）
- 文档状态：已确认（随本轮客户正式版文案与界面清理提交入库）
- 更新时间：2026-11-30（UTC+08:00；触屏自由平移修复，部署状态另见下文）
- 维护者：Antigravity（与 Codex、项目负责人共同维护）
- 适用范围：作品 `works/2026-10-21-airport-baggage` 面向客户的货站工艺正式界面（`src/src/cargo/`）
- 仓库与分支：`ygao1981/3d-builds` · `feature/airport-simready-v2`；作品入口 `works/2026-10-21-airport-baggage`
- 当前已部署源码：`8405625fde05c391fe2d5cf14b8d6e14ec734368`；保留此前正式版视觉与文案，并已部署触屏自由平移修复。后续文档提交与线上源码版本分别记录。
- 关联入口：[README.md](README.md)（运行说明与「来源」章节）、[PROJECT-DOCS-STANDARD.md](design/PROJECT-DOCS-STANDARD.md)（项目文档与跨 Agent 协作规范 v1.0 仓库版）、[PLAN.md](PLAN.md)（早期版本说明）、[simready-assets.json](src/src/simready-assets.json)、[worker-asset.json](src/src/cargo/worker-asset.json)
- 替代关系：本文件中的 `UI-D-*` 客户定稿条款优先于旧交接中“在客户端界面侧栏显示模型来源面板 / 直接暴露工程待确认提示”的约定；不替代 [README.md](README.md)「来源」章节及 JSON 校验清单。

---

## 1. 客户定稿与禁止误回退记录

以下条目采用 [PROJECT-DOCS-STANDARD.md](design/PROJECT-DOCS-STANDARD.md) 第 6 节格式。凡标注「已确认」的定稿项，**未经项目负责人明确更新本记录，不得以旧交接基线、历史审图惯例或个人偏好擅自回退**。客户确认目标、本地实现、Git 提交与远端部署状态分别记录，互不替代。

### UI-D-001 · 客户端界面移除「模型来源 / 模型来源与说明」区块

- 决策状态：已确认
- 确认日期与确认者：2026-11-28 首次确认，2026-11-29 复查再次确认并授权提交；项目负责人
- 确认依据：2026-11-28 用户针对侧栏截图明确要求移除该块（面向客户需呈正式版观感，大段开源注释显得像 AI 生成的 demo 半成品）；2026-11-29 复查截图再次指认该块并要求同步维护受追踪变更文档。
- 适用范围：面向客户的货站工艺正式界面（[CargoApp.jsx](src/src/cargo/CargoApp.jsx) 桌面侧栏与移动端资料抽屉）；不适用于项目仓库说明文档与资产清单。
- 最终表现：桌面侧栏与移动端资料抽屉仅保留业务参数与图纸/设备表编号，不渲染 `<details className="cargo-sources">` 或第三方开源来源/免责折叠块。
- 禁止擅自回退项：禁止以旧交接要求、[PLAN.md](PLAN.md) 早期检查项或 [check_cargo_workers.mjs](src/check_cargo_workers.mjs) 旧断言为由，重新向 `CargoApp.jsx` 侧栏或移动端抽屉加入「模型来源」「模型来源与说明」或同类开源许可面板。
- 取代的旧约定：取代早期要求在前端 UI 展示模型来源折叠块的约定；[check_cargo_workers.mjs](src/check_cargo_workers.mjs) 第 17、19 行对页面内 `模型来源` 文本与 `人物模型与授权` 链接的旧断言已被本定稿取代（本轮未改动测试脚本）。
- 工程信息保留位置：NVIDIA SimReady（CC BY 4.0，CodePawl 转换）与 tevy Road Worker v1（CC0 1.0）的完整署名、原始地址、revision 与 SHA-256 校验值完整保留在 [README.md](README.md) 的「来源」章节、[simready-assets.json](src/src/simready-assets.json) 和 [worker-asset.json](src/src/cargo/worker-asset.json)。
- 实施状态：已实现并验证（`[RUN]`：`CargoApp.jsx` 已移除 `<details className="cargo-sources">` 及未使用的 `manifest`、`workerAsset` 导入；本机 `dist/` 重建通过，Playwright 核验 `hasSources=0`、`overviewHasSourcesText=false`，`check_cargo.mjs` 等 4 项回归脚本 PASS）。
- 版本状态：随本轮提交入库并推送至 `origin/feature/airport-simready-v2`（基于 `4af9bb26f2127d66ffe013596a0e65d869e037b1`）。
- 发布状态：本机预览 `http://127.0.0.1:5426/` 已加载最新 `dist/`；外部/线上环境未部署（本轮仅提交推送源码与文档）。
- 后续变更条件：如后续确因合同、法务或交付规范要求必须在客户端界面呈现版权声明，须先由项目负责人确认并更新本条目替代关系后再修改。

### UI-D-002 · 视觉体系定稿为「天际航蓝 × Apple Pro」、顶栏齐平排版与「工艺仿真」标识（仅限本项目）

- 决策状态：已确认（仅适用于本机场货站项目，不推广至其他项目）
- 确认日期与确认者：2026-11-28 定稿视觉体系，2026-11-29 确认保持「工艺仿真」；项目负责人
- 确认依据：2026-11-28 用户先后否决早期“深墨绿 + 粗黄线 + 重圆角框套框”与“黑白冷素配色”，并要求放大加粗顶栏「货站工艺系统」、统一右上状态标视觉风格；2026-11-29 明确确认右上状态文字保持 `工艺仿真`。
- 适用范围：`works/2026-10-21-airport-baggage` 的 [cargo.css](src/src/cargo/cargo.css)、[CargoApp.jsx](src/src/cargo/CargoApp.jsx)、[FreightFlows.jsx](src/src/cargo/FreightFlows.jsx)。
- 最终表现：天际蓝渐变飞机标、深航海军蓝主字、晴空浅冰蓝顶栏与侧栏、克制建筑感微圆角、原生分段控件、浅色航蓝薄玻场内浮标；顶栏「郑州新郑国际机场 | 货站工艺系统」字号与字重齐平加粗；右上角与移动端资料抽屉均统一显示航蓝风格 `工艺仿真` 状态标；保留 `4af9bb2` 在 `641px–1024px` 的 `--foot: auto` 防裁切修复及 ≤640px 移动端 3×2 区域网格、顶栏资料抽屉与 390px/320px 零横向溢出。
- 禁止擅自回退项：禁止改回墨绿+黄线+重圆角风格、黑底白机或黑白冷素标签、突兀浅绿状态框或细小副标；禁止回退 `4af9bb2` 的 `641px` 底栏 `--foot: auto` 修复与 `b65df5e` 的子路径资源加载修复。
- 取代的旧约定：取代 `896bdab` 之前的墨绿圆角主题及未提交的黑白单色试改版。
- 工程信息保留位置：样式与断点见 [cargo.css](src/src/cargo/cargo.css)，结构见 [CargoApp.jsx](src/src/cargo/CargoApp.jsx) 与 [FreightFlows.jsx](src/src/cargo/FreightFlows.jsx)。
- 实施状态：已实现并验证（`[RUN]`：本轮 `check_cargo.mjs` 含 `641×844` / `390×844` PASS，DOM 核验 `headState="工艺仿真"`，视觉截图核对无溢出与裁切）。
- 版本状态：视觉主体位于 `896bdab98579eb978508e81faa818e73d99d0f8f`，经 `b65df5e`、`4af9bb2` 及本轮提交持续保持完整。
- 发布状态：本机预览 `http://127.0.0.1:5426/` 已加载；外部/线上环境未部署。
- 后续变更条件：如需更改主题色、布局断点或状态文案，须经项目负责人确认并更新本条目后再修改。

### UI-D-003 · 客户端正式界面清除“待确认 / 演示设定 / 示意 / 图测”类工程措辞

- 决策状态：已确认
- 确认日期与确认者：2026-11-28 提出正式版要求，2026-11-29 明确指示一并清理并提交推送；项目负责人
- 确认依据：2026-11-28 用户要求客户演示页呈现正式版观感，避免半成品/demo 类注释；2026-11-29 针对清单明确指示“1. 一并清理，保持工艺仿真；2. 提交并推送”。
- 适用范围：客户端可见的侧栏参数、顶部标题卡、工位说明与地面点选反馈（[CargoApp.jsx](src/src/cargo/CargoApp.jsx)、[floor-operations.js](src/src/cargo/floor-operations.js)）。
- 最终表现：
  - [CargoApp.jsx](src/src/cargo/CargoApp.jsx)：`图示货位` → `规划货位`；`平台图示板位` → `平台板位`；移除辅房 `建筑立面: 待建筑图核对`；`独立工序示意` → `专项作业区`；`货载与动作: 演示设定` → `作业模式: 标准工艺流程`；`与环线夹角（图测）` / `短带区总宽（图测）` 去除 `（图测）`；`利旧作业平台` 说明改为正式业务表述并将 `台面图示板位` 改为 `台面规划板位`；顶部标签 `作业工位示意` → `作业工位视图`。保留 `周转作业示例` 复选框文案（兼容 3 项自动化脚本）。
  - [floor-operations.js](src/src/cargo/floor-operations.js)：`货运设备操作间` 改为正式业务说明；`图示货位` → `规划货位`（去除演示免责句）；未归类地面由 `地面用途待对图确认` → `通用作业场坪`。
- 禁止擅自回退项：禁止以内部审图免责口径为由，将 `待建筑图核对`、`独立工序示意`、`货载与动作: 演示设定`、`作业工位示意`、`地面用途待对图确认`、`高度与滚珠外观用于演示`、`（图测）`、`图示货位`、`图示板位` 等措辞写回客户端界面。
- 取代的旧约定：取代 `4af9bb2` 在 [CargoApp.jsx](src/src/cargo/CargoApp.jsx) 与 [floor-operations.js](src/src/cargo/floor-operations.js) 中回补的上述工程审图提示文案。
- 工程信息保留位置：图纸依据、示意模型与演示边界说明均保留在 [README.md](README.md) 与 [PLAN.md](PLAN.md)。
- 实施状态：已实现并验证（`[RUN]`：`Select-String` 扫描确认 `CargoApp.jsx` 与 `floor-operations.js` 仅剩 `工艺仿真`；`npm.cmd run build -- --no-emptyOutDir` PASS；4 项受影响 Playwright 回归脚本与实时 DOM 核验全部 PASS）。
- 版本状态：随本轮提交入库并推送至 `origin/feature/airport-simready-v2`。
- 发布状态：本机预览 `http://127.0.0.1:5426/` 已更新至最新 `dist/`；外部/线上环境未部署。
- 后续变更条件：如后续需调整 `周转作业示例` 文案，须同步更新 `check_cargo_coverage.mjs`、`check_cargo_landside.mjs`、`check_cargo_workareas.mjs` 的复选框定位并记录本条目。

---

## 2. Git 与交付状态

### 当前线上发布（2026-11-30）

| 项目 | 实际结果 |
|---|---|
| 客户地址 | [https://pm.aihearth.life/airport/](https://pm.aihearth.life/airport/) |
| 线上源码 | `[RUN]` `8405625fde05c391fe2d5cf14b8d6e14ec734368`，与公网 `release.json` 一致 |
| 发布标识 | `20261130T084344-8405625fde05` |
| 发布与回退 | `[RUN]` 触屏修复已切换，上一版 `608c9df` 和更早版本完整保留；未执行生产回退 |
| 资源与浏览器 | `[RUN]` 40 个公网文件哈希一致；本地六区域回归及本地/公网相机回归通过，触屏默认单指平移、双指缩放，切换旋转与放大后平移均正常 |
| 既有应用 | `[RUN]` PM/CPQ 既有入口正常；22 份 Nginx 配置、服务进程与受保护文件未变化 |
| 完整交接 | [VPS 部署与验证记录](design/VPS-DEPLOYMENT.md) |

### 历史快照（2026-11-29 20:48，提交前）

> 本表记录提交前已完成验证的本地事实；提交与推送完成后的实际提交 SHA 及远端核对结果见交付回复及 `git log` / `git ls-remote`。

| 项目 | 核对事实 |
|---|---|
| 本地源码 | `[RUN]` 作品入口 `works/2026-10-21-airport-baggage`，分支 `feature/airport-simready-v2`，父提交 HEAD `4af9bb26f2127d66ffe013596a0e65d869e037b1`；本次变更文件：`README.md`、`UI-CHANGELOG.md`、`design/PROJECT-DOCS-STANDARD.md`、`src/src/cargo/CargoApp.jsx`、`src/src/cargo/floor-operations.js`。 |
| 文件可见性 | `[RUN]` `UI-CHANGELOG.md` 与 `design/PROJECT-DOCS-STANDARD.md` 均未被 `.gitignore` 忽略，随本轮提交纳入 Git 索引与仓库；验证截图与 JSON 证据位于被忽略目录 `src/evidence/`（仅本机可见）。 |
| 本地提交 | 已获项目负责人授权，本文件定稿后立即与上述 5 个文件一并提交（提交 SHA 以 `git rev-parse HEAD` 为准）。 |
| 远端推送 | 已获项目负责人授权，提交后推送至 `origin/feature/airport-simready-v2` 并通过 `git ls-remote` 核对远端完整 SHA。 |
| 构建产物 | `[RUN]` 在 `src/` 执行 `npm.cmd run build -- --no-emptyOutDir` PASS（523ms，校验 10 份 SimReady 模型与 `road-worker-v1.glb` 通过），产物位于被忽略目录 `src/dist/`（核心产物 `dist/assets/CargoApp-DeJU5txi.js`）。 |
| 部署 | 本机预览 `http://127.0.0.1:5426/` 已加载最新 `dist/`；`http://127.0.0.1:5427/` 未运行；外部服务器/生产环境**未部署**（本轮无部署授权）。 |
| 技术验收 | `[RUN]` Windows + Playwright Chromium（`ANGLE / NVIDIA GeForce RTX 3060 Laptop GPU Direct3D11`）针对 `http://127.0.0.1:5426/` 执行以下检查并全部 **PASS**（本机未跟踪证据：`src/evidence/cargo/ui-review/20261129-final/`）：<br>1. `node .\check_cargo.mjs`：PASS（含 `641×844` 防裁切、`390×844` 零溢出、404 恢复，40 帧中位耗时 30.3ms）；<br>2. `node .\check_cargo_side_rooms.mjs`：PASS（2 间辅房）；<br>3. `node .\check_cargo_landside.mjs`：PASS（9 项）；<br>4. `node .\check_cargo_workareas.mjs`：PASS（10 个视口/工位）；<br>5. DOM 文案与截图核对：PASS（`headState="工艺仿真"`、`hasSources=0`、`sideRoomHasWaitCheck=false`、`legacyHasDemo=false`、`legacyHasPlanned=true`、`receiptHasPlanned=true`、`canopyCaptionHasIndependentDemo=false`）。<br>**未运行（`NOT RUN`）**：`check_cargo_camera.mjs`、`check_cargo_coverage.mjs`、`check_cargo_field.mjs`、`check_cargo_motion.mjs`（本轮未改 3D 几何、相机逻辑与路线数据，上次全量通过基线为 `896bdab`）；`check_cargo_workers.mjs`（第 17、19 行旧断言与 `UI-D-001` 冲突）。 |
| 客户验收 | 方案与清理范围已获项目负责人确认并授权提交推送；提交推送后最终客户验收待确认。 |

---

## 3. 版本与界面变更记录

### 2026-11-30 · 触屏自由平移与局部查看

- 依据：用户反馈手机端只能旋转和缩放，不能方便地平移到局部查看。此条记录交互修复，不改变 `UI-D-001`～`UI-D-003` 的正式文案与既定视觉。
- `[RUN]` 修复前原生触摸模拟确认，单指拖动的观察中心位移为 0；双指平移在 Chromium 模拟中有效，因此没有将问题归因为所有手机都禁用了双指平移。
- 改动：触屏默认单指平移，左上角增加「平移 / 旋转」切换，双指继续支持平移缩放。切换方式保留当前相机位置、朝向和放大比例；工位切换与二维/三维切换保留手势选择。桌面鼠标、键盘、相机边界和设备布局保持原行为。
- 验证：`[RUN]` 子路径构建和 `check_cargo_camera.mjs` 通过。覆盖单指平移、选择旋转、双指平移缩放、放大后平移、AGV 工位近景、320/390/430px 按钮可见性、视角恢复、回到全场及桌面操作。模拟中单指观察中心移动约 31.89m，近景平移约 1.74m；平移没有改变朝向和放大比例。
- `[RUN]` 同一成品的 `check_cargo.mjs` 也已通过，六个工艺区域、设备分层、窄屏和失败恢复未出现回归。控制配置参考 [Three.js OrbitControls 官方说明](https://threejs.org/docs/pages/OrbitControls.html)，按项目现有版本实现，没有修改第三方库。
- `[RUN]` 已部署至原地址，公网相机回归与 40 文件校验通过，旧版保留；运行版本为 `8405625fde05c391fe2d5cf14b8d6e14ec734368`。
- 原始证据保留本地；使用桌面 Chromium 的原生触摸事件模拟，尚未进行用户实际手机或 Safari 的真机验收。
- 提交范围：相机控制、触屏按钮及样式、相机回归和使用/变更说明；三维设备模型、工艺数据与客户定稿来源规则未变。运行版本与实际部署结果按后续 [VPS 部署记录](design/VPS-DEPLOYMENT.md) 核对。

### 2026-11-29 · 客户正式版部署到 VPS

- 运行源码：`608c9df564fc99bcc166fa044e7097cd60dd1d4b`；客户界面定稿与实际运行保持一致。
- `[RUN]` 已发布至 `https://pm.aihearth.life/airport/`，完成本地子路径回归、服务器/公网 40 文件校验、线上六区域回归和来源栏目专项验收。
- `[RUN]` 不修改 Nginx、PM/CPQ 源码、数据库或证书；旧版本和回退入口完整保留。
- 文档更新：README 增加线上入口，本文件补充当前发布状态，新增 [VPS-DEPLOYMENT.md](design/VPS-DEPLOYMENT.md)。原始图纸、完整资产库和配套包不进入本轮 Git 提交。
- 证据与剩余验证范围见部署交接；本条是部署后的文档回写，无需再次部署运行产物。

### 2026-11-29 · 文档可移交修订（基于 `fa8bd29f8ea5a90e6dc5ef3bf840c5a3d53a6c02`）

- 状态：本轮仅修订本文件；此前由并行协作者提交并推送的五文件版本完整保留。后续提交仅更新文档，不改变该版本运行源码。
- 变化与原因：遵循仓库 `CONTRIBUTING.md`，将本机绝对路径改为仓库和作品相对入口，维护人使用角色名称；保留客户定稿、历史版本与资产来源记录。
- 验证对象：远端分支已核对的 `fa8bd29f8ea5a90e6dc5ef3bf840c5a3d53a6c02`，在隔离工作区独立构建和验证，避免共享暂存区并发改动混入。
- 独立验证（2026-11-29 20:55 UTC+08:00）：
  - `[RUN]` 10 个 NVIDIA 模型与作业员完整性检查、Vite 构建通过。
  - `[RUN]` `check_cargo.mjs` 通过，覆盖六个工艺区域、上下层切换和现有窄屏回归；实际使用 RTX 3060 Laptop GPU。
  - `[RUN]` 桌面与 390px 手机设备资料抽屉检查通过，来源面板数量为 0，页面异常为 0。
  - `[RUN]` 隔离工作区 `gitleaks dir works --no-banner` 扫描无命中；提交前再检查文档相对链接、暂存内容与格式。
- 本地证据：`src/evidence/cargo/docs-release-20261129/final-browser/`、同批 `gitleaks-isolated-worktree.json`，完整证据留本地；本条必要结论随 Git 交付。
- 交付边界：只推送 `feature/airport-simready-v2`，不合并其他分支，不部署；原始图纸、模型和配套包不进入本轮提交。最终远端完整 SHA 与文档内容在推送后独立核对。

### 2026-11-29 · 客户正式版定稿与协作规范入库（基于 `4af9bb26f2127d66ffe013596a0e65d869e037b1`）

- 状态：已验证，待随本次提交推送至 `origin/feature/airport-simready-v2`
- 变化：
  - [CargoApp.jsx](src/src/cargo/CargoApp.jsx)：落实 `UI-D-001`（移除 `<details className="cargo-sources">` 及 `manifest`、`workerAsset` 导入）与 `UI-D-003`（清理 `待建筑图核对`、`独立工序示意`、`演示设定`、`作业工位示意`、`（图测）`、`图示货位`、`图示板位`、`高度与滚珠外观用于演示`），按 `UI-D-002` 保留 `工艺仿真`；
  - [floor-operations.js](src/src/cargo/floor-operations.js)：落实 `UI-D-003`（清理 `货运设备操作间`、`规划货位`、`通用作业场坪` 处的演示/待对图确认措辞）；
  - [UI-CHANGELOG.md](UI-CHANGELOG.md)（新增）：建立 `UI-D-001`～`UI-D-003` 客户定稿记录、Git 与交付状态表及历史版本脉络；
  - [PROJECT-DOCS-STANDARD.md](design/PROJECT-DOCS-STANDARD.md)（新增，仓库版 v1.0，由 Codex 写入并保留原样）：纳入跨 Agent 文档与交接规范；
  - [README.md](README.md)：顶部增加 [UI-CHANGELOG.md](UI-CHANGELOG.md) 与 [PROJECT-DOCS-STANDARD.md](design/PROJECT-DOCS-STANDARD.md) 必读入口。
- 原因：落实用户 2026-11-28 / 2026-11-29 客户正式版定稿要求，并将规范与定稿边界写入受 Git 追踪文档，避免多 Agent 协作误回退。
- 兼容与影响：完整保留 `b65df5e` 子路径部署支持与 `4af9bb2` 的 `641px` 底栏 `--foot: auto` 修复；保留 `周转作业示例` 复选框标签以维持测试兼容；[check_cargo_workers.mjs](src/check_cargo_workers.mjs) 第 17、19 行旧断言与 `UI-D-001` 冲突，暂未修改该测试脚本。
- 验证：见第 2 节技术验收明细（`build --no-emptyOutDir` + 4 项 Playwright 回归脚本 + 实时 DOM 与截图核验 PASS；其余 5 项脚本 `NOT RUN`）。
- 剩余事项：如需让 `check_cargo_workers.mjs` 与 `UI-D-001` 对齐，需经授权后将第 17–19 行的页面来源断言调整为校验文档/清单。

### 2026-11-29 · `4af9bb26f2127d66ffe013596a0e65d869e037b1`（Codex）

- 状态：已提交并推送至 `origin/feature/airport-simready-v2`（`[RUN]` 核对）
- 变化：[cargo.css](src/src/cargo/cargo.css) 在 `@media (max-width: 1024px)` 将 `--foot` 改为 `auto` 并在 [check_cargo.mjs](src/check_cargo.mjs) 新增 `641×844` 回归断言；同时在 [CargoApp.jsx](src/src/cargo/CargoApp.jsx) 与 [floor-operations.js](src/src/cargo/floor-operations.js) 回写了工程审图提示文案。
- 原因：修复窄桌面底栏裁切回归，并在尚无受追踪客户定稿记录时按历史审图口径回补提示。
- 兼容与影响：`641px` 响应式修复已完整保留；工程审图提示文案已在本轮按 `UI-D-003` 清理。
- 验证：其 `641×844` 回归已在本次 `check_cargo.mjs` 中再次验证 PASS。
- 剩余事项：无。

### 2026-11-28 · `b65df5e`（Codex）

- 状态：已提交并推送至 `origin/feature/airport-simready-v2`（`[READ]` `git log`）
- 变化：[scene.js](src/src/cargo/scene.js)、[Scene.jsx](src/src/world/Scene.jsx) 支持非根路径（子路径）部署时的相对资源加载。
- 原因：适配子路径部署场景。
- 兼容与影响：完整保留。
- 验证：`NOT RUN`（本轮未单独测子路径部署）。
- 剩余事项：无。

### 2026-11-28 · `896bdab98579eb978508e81faa818e73d99d0f8f`（Antigravity）

- 状态：已提交并推送至 `origin/feature/airport-simready-v2`（`[READ]` `git log`）
- 变化：[cargo.css](src/src/cargo/cargo.css)、[CargoApp.jsx](src/src/cargo/CargoApp.jsx)、[FreightFlows.jsx](src/src/cargo/FreightFlows.jsx)、[floor-operations.js](src/src/cargo/floor-operations.js)、[inbound-work.js](src/src/cargo/inbound-work.js) 完成「天际航蓝 × Apple Pro」视觉改版、顶栏主副标题平衡与右上状态标统一、移动端 3×2 区域网格与顶栏资料抽屉重构、390px 散件单行齐平与 320px 零溢出适配。
- 原因：落实 `UI-D-002` 及首轮 `UI-D-001` / `UI-D-003` 客户反馈。
- 兼容与影响：推送前共享工作区混入的「模型来源与说明」区块已在本轮彻底清理。
- 验证：`896bdab` 当时通过除 `workers` 外的 7 项回归脚本（本机未跟踪证据：`src/evidence/cargo/ui-review/20261128-231100/`）。
- 剩余事项：无。

---

## 4. 跨 Agent 交接摘要（Antigravity → Codex / 后续协作者）

- 接手前必做：先执行 `git branch --show-current`、`git rev-parse HEAD`、`git status --short`，阅读 [README.md](README.md)、[PROJECT-DOCS-STANDARD.md](design/PROJECT-DOCS-STANDARD.md) 与本文件第 1 节 `UI-D-001`～`UI-D-003`。
- 保护边界：严守 `UI-D-001`（禁止加回 `cargo-sources`）、`UI-D-002`（保持天际航蓝 × Apple Pro、「工艺仿真」及 641px/390px/320px 响应式修复）、`UI-D-003`（禁止写回工程待核对/演示措辞）及 `b65df5e` 子路径加载。
- 后续可选动作：若需统一全量自动化测试通过，经项目负责人确认后可将 [check_cargo_workers.mjs](src/check_cargo_workers.mjs) 第 17–19 行调整为校验文档/JSON 资产署名，并补跑 `camera`/`coverage`/`field`/`motion`/`workers`。
