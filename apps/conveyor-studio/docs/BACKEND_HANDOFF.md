# 输送设计台后端交接 · 2026-12-31

## 2027-01-01 大规模三维折返线

新旧引擎在大线和停机恢复试验中逐秒快照一致。未改服务、数据格式或部署，三维和仿真在浏览器内执行。详见[大线实测](LARGE_3D.md)。

## 2027-01-01 客户端流畅度与低配置运行

仿真对象新增只读 elapsed，表示累计请求时间。固定步长和事件顺序不变。三维、运行图和播放计算在客户端执行，VPS 无需渲染帧。详见[验证记录](CLIENT_PLAYBACK.md)。

## 2027-01-01 双层循环与提升机剖面

新增 duplexC、duplexZ，沿用 loopSize、固定步长和原项目格式。下降机出料后的第一台是装载和回圈统计站。短 C 型机增加 APRON_CLEARANCE 提示。服务接口和数据库未变。详见[接驳与口径](INSTALLED_LOOPS.md)。

## 2027-01-01 连续式提升机透明侧剖

[READ] C 型按首辊位置增加短箱支承检查 TRAY_GAP，RETURN_HEIGHT 计入折返直段和半径。旧方案需复核。API、数据表和节距算法的业务含义不变。 详见[动作、来源与复测](LIFT_SECTIONS.md)。

## 2027-01-01 现场动作与全目录复核

[READ] 前后端同步更新 shared 中的 C 型托板节距、回转净空判定、斜辊横移和坡顶支撑。没有引入新数据库字段或更改 API。历史方案打开后需重新运行几何和工艺检查。 详见[复核记录](MECHANISM_REVIEW.md)。

## 2027-01-01 进出料与空返近景

[READ] v1 的 simulation.loadOnRollers 可选，1 在开放 LRCA 首尾按整箱装卸，0 或缺省保持原来计量边界。shared/project.mjs 严格校验。新仿真快照提供 trackedCarrier、sidePhase、sideTravel 和移载交接状态。没有数据库迁移。导入新版项目时同步更新共享校验器。 详见 [升降方向样线](LIFT_PORTS.md)。

## 2027-01-01 双层循环与选中删除

[READ] 保存、导入、仿真和 CPQ 对账须一起升级共享校验器。项目新增可选 simulation.loopSize 与 params.liftMode，设备配置区分升降方向。未改数据库结构。旧客户端可能拒绝带新字段的文件，回退时保留新版原件。 详见 [操作与验证](LOOP_REVIEW.md)。

## 2027-01-01 选型预览、整线改宽与出料诊断

[READ] resizeLineWidth 基于项目副本和当前目录校验，按连接关系成组改宽。项目格式、报价、数据库和 HTTP 接口不变。仿真快照的提升机增加 liftPhase，供前端显示等待出料、箱尾离开、空返等状态，不参与历史项目存储。

## 2026-12-31 提升机与双层线 2.3.0

[READ] 沿用项目格式与数据库。LS-L 的 params.capacity=1 表示单板一件，仿真快照 nodes[].capacity 为含接驳段的动态容量，不能从输入参数直接读取整机容量。旧项目的连续式处理时间若不为零，请先留存原件，再设为零。共享前后端需一起更新。 详见 [工艺与验收](LIFT_CHAIN_REVIEW.md)。

## 2026-12-31 产品选型与整线接驳

[READ] 基础资产批次 16da507，后续补强与选型接入在集成分支。沿用 v1 项目和数据库，新增可选 assetId 与参数。旧客户端不认识新系列和支路角度，回退前保留新版 JSON 并用对应版本重新打开。CPQ 按机型、参数和价格版本重算，保留待核价。无外部下单或生产接入。

[READ] 允许改动设计台 App、CatalogView、PlannerPanels 和 SeriesPicker 的选型、接驳、相关提示及 ProductSketch 图源。未改产品站、CSS、SceneView、相机或场景入口。四类入口添加后将 template 转为同名 draftTemplate，保持草稿分区。重新点击原始模板链接仍会重新初始化该模板，重要方案应先保存或导出。通用按钮保留原语义，系列接入示例见 [使用说明](LINE_SELECTION.md)。

起点 118e522b2cc930ecd770c21837442af782d9e232。后端 feature/conveyor-studio-backend-v2。联调对象为设计台 feature/conveyor-studio-frontend-v2 与独立产品站 feat/conveyor-studio-integration。集成阶段须核对两方提交和 [当前检查点](CHECKPOINT.md)。模型调用见 [资产交接](ASSET_HANDOFF.md)。

## 接口与所有权

- 前端保留所有视觉和交互文件。本分支仅在 engine.mjs 迁出运动层、同步坡段箱体和标签姿态，未改相机、灯光、标签布局和主题。src/api.mjs、storage.mjs 仅处理路径和数据契约。
- SQLite 结构仍为 v1，每工作区独占一个 STUDIO_DATA_DIR、端口和实例。只开放 admin 的工作区读取与写入。匿名仍可读销售目录、会话状态及健康检查。不得将成本或客户数据放入销售目录。同源前缀仅分开命名，互不信任的应用应使用独立来源。
- STUDIO_BASE_PATH 在构建和运行时相同，例如 /products/conveyor/。代理完整转发该前缀，API 位于其下的 api/，根 API 不再映射到子路径实例。子路径 Cookie 使用独立名称和 API 路径，草稿键含前缀。旧根目录草稿仍从原根入口读取。迁移前导出项目文件，再从新入口导入。恢复原前缀需重建静态文件并恢复配套服务设置。
- POST api/quotes 可选传 expectedCatalogVersion。旧调用默认以最新销售目录重算。显式锁定时冲突返回 409 CATALOG_CONFLICT，刷新后核对再提交。快照含项目和目录摘要，价格版本保留在 catalogs。未知价、模型映射或选型范围不符时总价为空。
- shared/quote.mjs 的 reconcileCpqRequest(request, trustedCatalog) 重算 studio-cpq-request/1。要求原版本目录与新增的 terms、floor；缺字段请重新导出。此校验只判断匹配，不证明发件人身份。现有 CPQ 仍需接收端接入及商业审批，未发往生产。
- 备份使用独占创建，拒绝覆盖。拷贝通过完整性、外键、版本检查后清空副本会话，恢复时须重新登录。源会话保留。失败产物不用于恢复。流程见 [运行维护](OPERATIONS.md)。

## 核验与限制

[RUN] Windows Node 24.22.3，后端批次 C 的 npm test 61 项通过，构建、20 个模型版本校验与浏览器资产回归通过。根路径与子路径在开发阶段分别执行过原 11 组浏览器流程。联合版本以 TEST_RESULTS.md 为准。未做客户现场、商业、制造、生产 CPQ、真实 GPU 或云 CI 验收。

未自动采用任何未确认的真实价格与设备型号。前端可用独立预览入口消费 instanceOverview；编辑态保留 ModelCache 和逐台命中。新增配置在前端接入前通过接口或新版项目文件使用。

## 集成分支补充

[READ] 本轮提升机节点快照新增 deckTravel，单位为米。由固定步长内的水平位置增量累加，加载等待、垂直段、故障和空程不增加。旧工程、数据表、报价、API 路径不变。仿真仍使用原速度和服务时间。变更详见 [双层线验收](LIFT_REVIEW.md)。

[RUN] 产品站 07727b1 与前端 10d06a0 联测通过，版本详见 [检查点](CHECKPOINT.md)。浏览器测试通过产品站 URL 的 studio 参数指向隔离服务。实际部署要分别配置产品站的 studio 和设计台的 productUrl，默认回环端口互不推导。未接入自动加机参数 add。嵌套目录构建中，vite.config.mjs 仅重写两个已有 JSX 引用的根路径标志图。前端迁移到 BASE_URL 后可移除此兼容逻辑。

[READ] 模板链接独立使用按前缀、模板划分的草稿键。以 ?template=sorting 打开新方案会更新该模板自己的草稿，普通入口不受影响。要读取上一次该模板草稿，直接使用 ?draftTemplate=sorting。重复开启同名新模板前应先导出或保存项目。已登录时服务器仍以明确的保存操作为准。
