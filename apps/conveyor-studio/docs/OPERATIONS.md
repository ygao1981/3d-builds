# 运行、备份与恢复

- 类型：操作手册
- 日期：2026-12-30，Asia/Singapore
- 实测情况：见 `../TEST_RESULTS.md`

## 1. 环境

推荐 Node.js 24 LTS，npm 按 lockfile 安装。`node:sqlite` 由 Node 提供，启动时可能打印 ExperimentalWarning；这是 Node 内置模块的提示，不表示数据已丢失。部署方应按固定运行时版本验证升级。

首次 `npm ci` 需要联网。`npm run build && npm start` 后打开 `http://127.0.0.1:5439/`。安装后的业务运行不需要互联网。不要直接双击 `dist/index.html`；浏览器模块与 API 需要 HTTP 服务。

开发时分别运行 API 和 Vite；生产构建由 Node 服务直接托管。浏览器不支持 WebGL 时仍提供错误说明及项目编辑入口，三维场景需换用支持 WebGL2 的现代浏览器。

## 2. 配置

本应用不自动加载 `.env`。`.env.example` 是配置参考，需通过终端、服务管理器或容器环境注入。

| 变量 | 默认 | 用途 |
|---|---|---|
| `STUDIO_HOST` | `127.0.0.1` | 监听地址；外部监听有启动保护 |
| `STUDIO_PORT` | `5439` | Node 服务端口 |
| `STUDIO_DATA_DIR` | 应用目录 `data/` | 数据库及持久数据路径 |
| `STUDIO_PUBLIC_ORIGIN` | 无 | 受信任 HTTPS 来源；无路径，例如 `https://studio.example.com` |
| `STUDIO_BASE_PATH` | `/` | 构建与运行使用相同路径；推荐先使用根路径 |
| `SIMREADY_ROOT` | 无 | 可选本地模型库根目录，内部含 `glb/` |
| `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` | Playwright 自带浏览器 | 测试时使用已有 Chromium 可执行文件 |

PowerShell 设置示例：

```powershell
$env:STUDIO_DATA_DIR = 'D:\ConveyorStudioData'
npm start
```

Bash 设置示例：

```bash
STUDIO_DATA_DIR=/srv/conveyor-studio-data npm start
```

不要把真实密码放进 `.env.example`、README 或 Git。首次账户由页面输入，通过本机 HTTP 传给本机服务。登录会话有效期 12 小时；重启保留未过期会话；退出使服务器会话立即失效。

## 3. 备份

```bash
npm run backup
npm run backup -- /absolute/path/to/new-backup.sqlite
```

脚本读取当前 `STUDIO_DATA_DIR`，使用 SQLite Online Backup API 创建一致性副本，再运行 `PRAGMA integrity_check`。目标必须是新文件，不能覆盖已有备份或当前数据库。默认落在实际 `STUDIO_DATA_DIR` 的 `backups/`；未配置数据目录时为应用的 `data/backups/`。

新版备份清空副本中的会话，恢复后必须重新登录。备份包含账户、项目、目录、报价和审计，是敏感业务资料。复制到公司允许的离线或受控存储，按实际保留期轮换；不要上传到公开 GitHub。`npm run backup` 不是定时备份；需要定时任务时由运维在选定主机设置。

## 4. 恢复演练

1. 停止当前 Node 服务，确认没有进程继续使用目标数据库。
2. 将整个原数据目录移到保留位置，包括 `studio.sqlite-wal`、`studio.sqlite-shm`；不要直接混合旧 WAL 与新主文件。
3. 创建空数据目录，把已通过检查的备份复制为 `studio.sqlite`。
4. 用同一应用版本、同一 Node 运行时指向该目录启动。
5. 登录，核对项目版本、价格目录和一份历史报价。确认后才将该实例交给使用者。

自动测试覆盖了在线备份、空目录恢复、完整性检查、项目版本与冻结金额一致性。真实客户数据恢复演练、主机断电、磁盘满和反向代理部署需在目标环境执行。

如果管理员密码遗失，本版没有邮件找回或网页重置旁路。优先从公司保管记录恢复。重置需经数据所有者授权后由维护者设计受控迁移，并保留审计；不要删除数据库“重装”来掩盖问题。

## 5. 升级与回滚

升级前记录当前 Git 提交和 Node/npm 版本，执行备份并验证。把源码切换到审查后的新提交，`npm ci`、`npm test`、`npm run build`，再停止旧服务并启动新服务。

回滚代码前确认数据库版本兼容。首版 schema=1；后续若发生数据库升级，回滚应恢复配套备份与应用版本。当前首版不修改机场数据库、机场页面或 CPQ 数据。

## 6. 网络服务（部署说明，未自动部署）

先在本机完成初始化。将 HTTPS 反向代理配置为只服务本应用与 `/api/`，保留服务配置允许的 Host，禁止暴露 `data/` 和源码。设置 `STUDIO_PUBLIC_ORIGIN` 后才使用网络监听。若有子路径，应同时设置构建/启动 `STUDIO_BASE_PATH`，代理完整转发子路径及其下的 `api/`。根路径 `/api/` 留给其他服务。

本次没有安装系统服务、配置域名证书、改防火墙或部署 VPS。部署审批与验证应记录到新的 CHECKPOINT，并包含 HTTPS、cookie、Origin、备份、重启、目标 Windows/浏览器测试。

## 7. 常见问题

| 现象 | 处理 |
|---|---|
| 页面提示尚未构建 | 在应用目录执行 `npm run build`，使用 Node 服务地址 |
| 服务器项目保存失败但草稿还在 | 检查 API 是否运行；先导出项目 JSON，再排查登录与版本 |
| 409 版本冲突 | 导出当前草稿，加载服务器最新版本，再决定合并或另存；不要强行覆盖 |
| 显示样例预算 | 当前目录 status=demo；导入有来源与负责人记录的核准目录后重算 |
| 总价“待核价” | 有价格 null 的设备；补齐售前价格，不能用 0 替代未知 |
| 三维不能启动 | 确认浏览器支持 WebGL2/硬件加速；可继续用参数列表与文件交换 |
| 模型完整性错误 | 不使用该模型；核对本地库与固定版本，重新准备资产 |
| 外部监听启动被拒绝 | 按本机初始化→HTTPS反向代理→配置来源的顺序完成部署 |
