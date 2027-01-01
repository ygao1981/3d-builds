# 输送系统设计台 · 实施契约

## 2027-01-01 双层循环与选中删除

[READ] 闭环必须一升一降，完整闭合后才能运行。保存仍按项目 v1，增加两个可选字段。未改变产品站、API 路由和数据库结构。 详见 [操作与验证](LOOP_REVIEW.md)。

## 2026-12-31 集成版

[READ] 本轮保留原 API 和项目基本结构，新增的设备参数需新版读取。studio-assets/2 的标识、坐标、精度和版本见 [资产契约](ASSET_HANDOFF.md)。旧 CPQ 导出缺少场地或计价条件时须重新导出。设备未配套价格时保持待核价。冻结接口允许按目录版本拒绝过期提交。子路径构建、隔离和恢复约束以 [后端契约](BACKEND_HANDOFF.md) 为准。

## 首版记录（以下保留原有描述，差异以上述更新为准）

- 文档类型：跨模块实现契约 / 规格
- 状态：实施基准；实现差异必须同步更新
- 时间：2026-12-30，Asia/Singapore
- 分支：feature/conveyor-studio-v1
- 基线：c4600b0519689b2306749142e7c5560f3303872e
- 目标：产品介绍 → 设备选型 → 三维布局 → 工艺仿真 → BOM/报价 → 项目保存与交接。

## 1. 模块职责

| 路径 | 职责 |
|---|---|
| shared/catalog.mjs | 八类设备目录、参数定义、样例价表、产品介绍 |
| shared/project.mjs | 项目校验、设备创建、坐标/接口/路径、连接吸附、规则检查、模板 |
| shared/simulation.mjs | 同一确定性物流仿真内核，交互播放及批量计算共用 |
| shared/quote.mjs | BOM、整数分报价、未知价格、税费、CSV、CPQ 交换 |
| src/SceneView.jsx、src/scene/* | Three.js 场景与编辑、程序化设备、路径和运行状态 |
| src/App.jsx、src/components/*、src/styles.css | 中文产品门户与设计工作台 |
| server/* | 本地服务、项目版本、目录版本、报价快照、用户会话 |
| scripts/* | 模型准备、数据备份、资产来源与运行辅助 |
| docs/*、TEST_RESULTS.md | 架构、数据、验收和交接 |

不修改机场演示页面及 CPQ 生产库。机场路径/运动/模型生成思路由可复用模块和来源台账承接。CPQ 对接通过版本化文件契约；首版不自动连接生产实例。

## 2. 数据结构

长度单位 m；世界坐标 Y 向上，X/Z 为地面。节点 position 是底部中心。rotation 是平面角：局部 +X 朝向 `(cos(rotation), 0, sin(rotation))`，渲染器 Three.Group.rotation.y = -rotation。

```js
Project = {
 schemaVersion:1, id:string, name:string, description:string,
 customer:string, createdAt:ISO, updatedAt:ISO, version:integer,
 nodes:[{id:string,type:string,label:string,position:{x:number,y:number,z:number},rotation:number,
   params:{length:number,width:number,height:number,speed:number,liftHeight?:number,capacity?:number,serviceSeconds?:number},
   assetId?:string}],
 connections:[{id:string,from:{nodeId:string,portId:string},to:{nodeId:string,portId:string}}],
 simulation:{arrivalPerHour:number,duration:number,parcelLength:number,parcelWidth:number,parcelWeight:number,gap:number,seed:integer},
 quote:{taxRate:number,discountRate:number,freight:number,installation:number,currency:'CNY'},
 floor:{width:number,depth:number}
}
```

`quote.taxRate` 和 `discountRate` 为 0..1 比例；freight / installation 为整数分。设备参数 catalog 的默认值及 bounds 是权威；几何模型不得自己猜另一套尺寸。

设备类型：belt / roller / curve / merge / diverter / lift / scanner / buffer。端口：in / out；merge 的 branch 为第二入口，diverter 的 branch 为第二出口。curve 固定左转 90°，通过 rotation 布局。lift 出口高度为 height + liftHeight。节点和连接 ID 只允许字母、数字、下划线、短横线，最长 80。单项目最多 200 节点、400 连接。

`Catalog = {schemaVersion:1,version:string,status:'demo'|'approved',currency:'CNY',approvedBy:string|null,approvedAt:string|null,source:string,products:[{type,name,subtitle,description,category,sku,features:string[],defaults:{...},bounds:{[param]:{min,max,step}},maxLoadKg:number,pricing:{basis:'unit'|'meter',baseMinor:number|null,perMeterMinor:number|null},assetId?:string}]}`

正式目录核准为业务动作；系统不推断批准。默认样例目录总是 demo。导出报价沿用目录身份、版本、来源和样例状态，未知价格的完整总价为 null，另列已知小计。

## 3. 共享模块导出

### catalog.mjs

`DEFAULT_CATALOG`, `PRODUCTS` (= DEFAULT_CATALOG.products), `getProduct(type,catalog=DEFAULT_CATALOG)`, `validateCatalog(input)`。

### project.mjs

- `createProject(template='starter')`：可运行模板 starter / sorting / pallet / empty，项目自带唯一 ID。
- `createNode(type, overrides={})`：默认 position、params、label，可覆盖。
- `validateProject(input)`：严格验证并规范化返回纯 JSON；不接受未知类型、无效端口、非有限数、越界参数或重复 ID；结构合法与物理连接诊断分开。
- `portsFor(node)`：返回世界坐标接口数组 `{id,kind:'input'|'output',position:{x,y,z},direction:number,width:number}`。
- `pathFor(node,exitPort='out')`：返回世界坐标中心线 `[{x,y,z},...]`。
- `pathLength(points)`、`samplePath(points,distance)`：返回 `{x,y,z,yaw}`。
- `connectNodes(project,fromId,toId,fromPort='out',toPort='in')`：返回新 project，抛出不兼容错误。
- `snapNode(project,nodeId)`：尝试对接最近可用端口，返回 `{project,snapped:boolean,message:string}`；几何位置和逻辑边一起更新。已有连接需断开或同步调整，不能留下假连接。
- `disconnectNode(project,nodeId)`：返回新 project。
- `inspectProject(project,catalog=DEFAULT_CATALOG)`：`[{code,severity:'error'|'warning'|'info',message,nodeIds:string[]}]`，检查连接间距/方向/带宽/高度、孤岛/源汇、能力与空间干涉。循环无出口不得启动计算。
- `cloneProject(project)`：深复制。

### simulation.mjs

`createSimulation(project,options={})` 返回 `{step(seconds),reset(),setBlocked(nodeId,blocked),snapshot()}`。

`snapshot()` = `{time,finished,metrics:{offered,entered,completed,wip,waiting,throughputPerHour,meanResidenceSeconds,maxQueue},nodes:[{id,occupancy,capacity,blockedSeconds,utilization}],parcels:[{id,nodeId,distance,position:{x,y,z},yaw}],events:[],warnings:[]}`。

所有进入的货物必须守恒 entered=completed+wip。外部未进入的需求单列 waiting。source 根据没有入边推断；空连接 terminal 结束。有限容量，足够安全间距，合流不抢占已在目标段的货物，堵塞不丢货。分流用 seed 的确定性选择，循环路径设置有限最大跳数并说明。时间与渲染帧无关，step 大 dt 自行分割。`runSimulation(project,options={})` 用同一内核返回最终 snapshot。仿真参数是方案假设，不代替机械验收；工程级校准留待真实资料。

### quote.mjs

`buildBOM(project,catalog=DEFAULT_CATALOG)` → `[{sku,type,name,nodeIds,quantity,lengthM,unitMinor,totalMinor,pricingBasis,pending}]`。

`calculateQuote(project,catalog=DEFAULT_CATALOG,options={})` → `{id,issuedAt,catalogVersion,catalogStatus,demo,currency,projectId,projectName,lines,knownSubtotalMinor,discountMinor,taxMinor,freightMinor,installationMinor,totalMinor,pendingCount,status:'DEMO'|'INCOMPLETE'|'READY',notes:string[]}`。

`money(minor)` 中文人民币，null 显示待核价；`quoteToCsv(quote)` 防公式注入；`projectToCpqRequest(project,quote)` 输出 versioned studio-cpq-request/1，含设备列表、参数、目录版本、无价格冒充正式。

## 4. 渲染组件契约

```jsx
<SceneView project={project} selectedId={selectedId}
 onSelect={setSelectedId} onNodeTransform={(id,{position,rotation})=>...}
 viewMode="3d" // '2d'
 fitToken={integer} simulation={snapshotOrNull} editable={true}
 showConnections={true} onReady={(diagnostics)=>...}/>
```

提供选择、拖动 gizmo 或地面拖拽、fit、设备标签/接头、方向箭头、网格、阴影与实际流动纸箱。SceneView 仅通过回调修改数据。产品卡片可用相同场景小视图或程序化 SVG 简图。主场景清爽浅灰地面、蓝灰机架、深色输送面、橙色选中态。

## 5. HTTP API（根执行者实现）

统一 `{error:{code,message}}`，成功返回对象。匿名可读 `/api/health`、`/api/catalog`、`/api/session`。首次本机 setup 支持管理员；其他写入须登录和 CSRF。开发代理不改认证边界。

- `GET /api/session` → `{authenticated,setupRequired,user:null|{name,role},csrfToken:null|string}`
- `POST /api/setup {name,password}`、`POST /api/login {name,password}` → session；`POST /api/logout`
- `GET /api/projects` → `{projects:[{id,name,customer,updatedAt,version,nodeCount}]}`
- `POST /api/projects {project}` → `{project}`
- `GET /api/projects/:id` → `{project}`
- `PUT /api/projects/:id {project,expectedVersion}` → `{project}`；并发冲突 409
- `DELETE /api/projects/:id {expectedVersion}` → `{ok:true}`
- `POST /api/quotes {project}` → `{quote}`，服务端按当前目录重新核价并冻结
- `GET /api/quotes` → `{quotes:[...]}`；`GET /api/quotes/:id` → `{quote}`
- `PUT /api/catalog {catalog,expectedVersion}` → `{catalog}` 管理员可用，校验完整来源与版本；匿名仅公开售前价，无内部成本。

浏览器保存草稿、撤销/重做、JSON导入导出无需账号。服务器保存与冻结报价需要登录。主界面清楚显示本机草稿/已保存，不在 UI 显示内部技术备注。

## 6. 必须通过的验收

八类设备可添加并修改有效参数；相邻接口吸附产生真连接；旋转/删除能保持或清除对应连接；项目往返无数据损失；断线/孤岛/不兼容和堵塞可见；同 seed 不同帧步长仿真结果一致；无丢包且缓冲有限；未知价和 demo 标识可靠；服务端拒绝越权/跨源/并发覆盖；浏览器能完成模板→编辑→仿真→BOM→导出/保存→恢复，桌面与窄屏可用。截图、日志和精确运行源摘要随文档归档。

## 7. 第一版交付界限

交付可安装运行的完整首版与部署说明，不等同于上线。精准 STEP/制造图生成、PLC/WCS 在线连接、工业安全控制、真实产能核准不是本阶段的软件交付。它们不会作为已实现按钮占位。产品功能范围源于当前会话，商业核准资料仍需公司机械/商务部门提供。
