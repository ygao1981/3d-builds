# 架构与接口

## 2027-01-01 大规模三维折返线

大线复用静态矩阵、实例缓冲和路径段。分离可视化刷新与固定步计算，交互仍操作原有设备对象。详见[大线实测](LARGE_3D.md)。

## 2027-01-01 客户端流畅度与低配置运行

物流仍按固定 50 毫秒推进。显示层消费相邻确认状态，在浏览器取样机械相位。仪表、回圈和报价不采用插值状态。详见[验证记录](CLIENT_PLAYBACK.md)。

## 2027-01-01 双层循环与提升机剖面

仿真仍以链行程、托板号和货物里程为依据。设计台通过 installed-lift 将其投影到双链几何，下降时反向行进，Z 型还要交换接驳面。详见[渲染和回归](INSTALLED_LOOPS.md)。

## 2027-01-01 现场动作与全目录复核

[READ] 连续式两种方向共用 slatPose 和 traySlats。以链位移驱动两端交接、C 型越顶及 Z 型背面回程。C 型净空和节距需要重新核对，文件格式不变。 详见[复核记录](MECHANISM_REVIEW.md)。

## 2027-01-01 进出料与空返近景

[READ] liftLines 通过原有 placeEquipment 接口装配。仿真时钟决定托板、辊筒与横移带位置。新增脚本分别对实际全精度网格做干涉检查、在 Edge 按固定步长录制生产场景。 详见 [升降方向样线](LIFT_PORTS.md)。

## 2027-01-01 双层循环与选中删除

[READ] shared/lift.mjs 统一升降口和托板相位，project.mjs 检查单环可达性，layout.mjs 只补唯一精确对口，simulation.mjs 复用 50 毫秒步进和有界缓存。无需引入第二套仿真引擎。 详见 [操作与验证](LOOP_REVIEW.md)。

## 2027-01-01 选型预览、整线改宽与出料诊断

[READ] shared/layout.mjs 计算选型默认值与本线连接范围。改宽保持端口中心线，在写入编辑历史前检查整组装配。独立选型预览与目录共用 src/scene/asset-preview.mjs。只在参数停止变化 100 毫秒后绘制，无持续帧循环。主场景继续使用现有渲染入口。

## 2026-12-31 提升机与双层线 2.3.0

[READ] shared/lift.mjs 计算托板几何和往复行程，shared/simulation.mjs 独占运行状态。场景只按快照更新实例矩阵，不自行生成第二套托板时钟。整线仍由 shared/layout.mjs 接驳。 详见 [工艺与验收](LIFT_CHAIN_REVIEW.md)。

## 2026-12-31 产品选型与整线接驳

[READ] shared/series.mjs 将规划机型绑定到已有输送行为。shared/layout.mjs 的 openPorts 排除已用接口，placeEquipment 按端口方向旋转平移并匹配标高，resizeConnected 沿双向连通分量重新定位。每次操作在副本上校验，失败不替换原项目。角度只在界面按度显示。仿真快照提供 crossLift、steer 和 liftOffset，不依赖渲染帧率。

## 2026-12-31 集成版

[READ] 提升机组装与双层线安装高差由模型层处理。运动层只消费仿真快照。engine.mjs 负责光照、接触阴影与小场景地面倒影。floor-reflection.mjs 复用 three@0.186.1 的 Reflector，按主题、视图、浮点渲染支持和规模选择。具体条件与开销见 [双层线验收](LIFT_REVIEW.md)。

[READ] shared/assets.mjs 定义输送行为与几何族的映射。src/scene/assets.mjs 构建设备并返回同源参数、包围盒、端口和运动定义。共享仿真发布快照，motion.mjs 驱动模型。报价与 CPQ 复算使用同一受信目录。server/backup.mjs 在备份副本上作完整性校验并清空会话。

下表 API 路径均相对 STUDIO_BASE_PATH。工作区使用独占数据目录和端口。子路径按名称、路径分开 Cookie，跨信任域需独立来源。参阅 [运行维护](OPERATIONS.md) 和 [接口更新](BACKEND_HANDOFF.md)。

## 首版记录（以下保留原有描述，差异以上述更新为准）

- 文档类型：实现说明 / 技术参考
- 日期：2026-12-30，Asia/Singapore
- 状态：READ；运行证据以 `../TEST_RESULTS.md` 为准
- 核心契约：[IMPLEMENTATION_CONTRACT.md](IMPLEMENTATION_CONTRACT.md)

## 结构与数据流

```mermaid
flowchart TD
  UI["中文工作台"] --> Project["项目与设备域模型"]
  Project --> Scene["Three.js 参数化场景"]
  Project --> Sim["确定性物流内核"]
  Project --> Quote["整数分报价内核"]
  UI --> Draft["浏览器本机草稿"]
  UI --> API["同源 HTTP API"]
  API --> Quote
  API --> DB["SQLite 项目、目录、快照"]
  DB --> Backup["一致性备份"]
  Quote --> Exchange["CSV / JSON / CPQ 交换"]
```

React 管理业务状态。Three.js 只接收项目与仿真快照，通过回调提交变换；渲染坐标不另造工艺关系。浏览器交互播放和完整工况计算使用同一仿真内核。浏览器估价和服务器冻结报价使用同一报价内核，服务器始终重新校验项目、读取自身目录并计算金额。

## 文件职责

| 路径 | 职责 |
|---|---|
| `src/App.jsx` | 页面路由、项目历史、草稿、仿真生命周期、服务同步 |
| `src/components/` | 产品、属性、仿真、报价、项目和弹窗 |
| `src/SceneView.jsx`、`src/scene/` | 真实 WebGL 场景、拾取、拖动、参数化设备、运动与资源释放 |
| `shared/project.mjs` | 文件校验、几何端口/路径、连接吸附、工程诊断 |
| `shared/simulation.mjs` | 同一内核的步进和批量运行 |
| `shared/catalog.mjs`、`shared/quote.mjs` | 目录校验、BOM、金额、状态和交换 |
| `server/app.mjs` | API、登录、会话、CSRF、静态文件服务 |
| `server/store.mjs` | SQLite 建表、事务、目录读取、审计和备份 |
| `scripts/` | 模型准备、数据库备份、证据检查 |

不需要 PostgreSQL、Docker、云账户、付费接口或模型 API。SQLite 适合本地/单实例受控试用；多实例、高并发或企业身份管理另做迁移设计。不得把同一 SQLite 数据文件放在多个服务器共享写入。

## 数据与一致性

- **项目**：JSON `schemaVersion=1`，单位为 m、rad、CNY 整数分。版本由服务端创建和递增，写入需 `expectedVersion`。后到的旧版本返回 409。
- **目录**：不可重复的版本号，演示/正式状态、来源、核准记录。正式状态只是有责任人的业务声明，软件不验证其机械或商业真实性。
- **报价**：服务器重算并生成唯一 ID，保留报价 JSON、项目完整快照、目录版本、生成者和快照摘要。没有更新/删除报价接口。删除项目不会删除历史报价。
- **审计**：账户初始化/登录、项目增改删、目录发布、报价冻结记录在本地数据库。仅记录动作与版本，不记录密码或会话原值。
- **本机草稿**：浏览器 localStorage，适合恢复当前编辑；导出 JSON 或服务端保存才是可移交的持久副本。清理浏览器数据会清除草稿。

当前数据库迁移版本为 1。发现其他版本会拒绝运行，不擅自重建。备份使用 SQLite Online Backup API，包含已提交的 WAL 内容，避免简单复制运行中的主文件造成不完整备份。

## HTTP 接口

统一失败格式：`{ "error": { "code": "...", "message": "可理解的中文提示" } }`。请求体仅接受 JSON，最大 2 MB；响应不缓存。写入除设置/登录外均需会话 cookie 和 `X-CSRF-Token`。

| 方法与路径 | 权限 | 输入 | 结果 |
|---|---|---|---|
| GET `/api/health` | 匿名 | 无 | 服务状态与版本 |
| GET `/api/session` | 匿名 | 无 | 登录、首次设置、用户、CSRF 状态 |
| GET `/api/catalog` | 匿名 | 无 | `{catalog}`；只放售前可公开数据 |
| POST `/api/setup` | 首次、本机 | `{name,password}` | session、HttpOnly cookie；二次设置 409 |
| POST `/api/login` | 本机/允许来源 | `{name,password}` | session、cookie；失败限速 |
| POST `/api/logout` | 登录+CSRF | `{}` | 注销服务器会话并清 cookie |
| GET `/api/projects` | 登录 | 无 | 最新 1000 个项目摘要 |
| POST `/api/projects` | 登录+CSRF | `{project}` | 保留 ID，初始 version=1；重复 ID 409 |
| GET `/api/projects/:id` | 登录 | 无 | `{project}` |
| PUT `/api/projects/:id` | 登录+CSRF | `{project,expectedVersion}` | 新版本；冲突 409 |
| DELETE `/api/projects/:id` | 登录+CSRF | `{expectedVersion}` | 删除项目，保留报价历史 |
| POST `/api/quotes` | 登录+CSRF | `{project}` | 服务端重算、冻结并返回 `{quote}` |
| GET `/api/quotes`、`/:id` | 登录 | 无 | 报价列表或单份快照 |
| PUT `/api/catalog` | 管理员+CSRF | `{catalog,expectedVersion}` | 唯一版本的新目录；冲突 409 |

“冻结”保留所传项目的完整内容，允许尚未服务端保存的草稿冻结。`projectVersion=0` 因此合法；`projectSnapshotHash` 用于判断内容，不把这个版本号冒充已保存项目的修订。

## 账户和部署边界

默认只监听 `127.0.0.1`。首次管理员必须在本机创建；密码使用 Node 标准 scrypt 加盐存储，会话使用随机 token，数据库只保存 token 摘要。cookie 为 HttpOnly/SameSite=Strict；配置 HTTPS 公网来源后加 Secure。未授权访问不能读取项目或报价。

网络监听要求管理员已存在且 `STUDIO_PUBLIC_ORIGIN` 为 HTTPS。请求检查 Host、写入 Origin 和 CSRF；不会信任任意 `X-Forwarded-For` 或来源。代理管理员需保证实际 HTTPS、保留正确 Host，并限定端口。只配置变量不等于已经部署或完成网络安全验收。

首版是**一个工作空间、一个管理员**，不承诺组织多租户/分角色 ACL/密码找回邮件。浏览器匿名能编辑本机数据，但不能写服务器。业务数据、模型和备份的文件系统权限由运行账户管理。使用 Linux 时建议专用非 root 账户；Windows 时建议独立数据目录并设置 NTFS 权限。

## CPQ 文件契约

版本为 `studio-cpq-request/1`，承载项目标识、设备实例、参数、连接、目录版本以及估价身份。接收端必须独立校验和重新定价；不能直接把客户端合计记作正式销售报价。没有自动网络调用、生产 CPQ URL、客户凭证或跨库写入。导出字段以 `shared/quote.mjs` 和相关测试为准。

## 下一阶段会影响架构的条件

多人跨站点协作、单个项目超 200 设备、同时大批量运行仿真、与公司 SSO/权限系统整合、真实 PLC/WCS 数据驱动，是需要重新评估数据库、后台作业和权限设计的条件。当前实现不为这些条件预留无功能的按钮。
