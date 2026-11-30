# 郑州机场货站工艺系统 · VPS 部署与验证交接

- 文档类型：当前部署交接、验收结果与回退入口。
- 状态：已部署并通过本轮公网验收。
- 日期：2026-11-30（UTC+08:00；触屏交互修复已部署）。
- 适用范围：`works/2026-10-21-airport-baggage` 的静态网页发布。
- 关联入口：[项目 README](../README.md)、[客户定稿与界面变更](../UI-CHANGELOG.md)、[共用文档规范](PROJECT-DOCS-STANDARD.md)。

## 当前发布（2026-11-30 · 手机自由平移）

| 项目 | 已核对结果 |
|---|---|
| 客户地址 | [https://pm.aihearth.life/airport/](https://pm.aihearth.life/airport/) |
| 线上运行源码 | `8405625fde05c391fe2d5cf14b8d6e14ec734368`，分支 `feature/airport-simready-v2` |
| 发布标识 | `20261130T084344-8405625fde05` |
| 当前目录 | `/var/www/airport-demo/releases/20261130T084344-8405625fde05` |
| 保留的上一版 | `/var/www/airport-demo/releases/20261129T224139-608c9df564fc`（`608c9df`） |
| 回退指针 | `/var/www/airport-demo/previous-20261130T084344-8405625fde05` |
| 本次交互 | 触屏默认单指平移；左上角可切「平移 / 旋转」；双指继续平移缩放，放大后可拖动查看设备局部 |
| 本地验证 | `[RUN]` 子路径构建、`check_cargo_camera.mjs` 和六区域 `check_cargo.mjs` 均通过 |
| 公网验证 | `[RUN]` 原生触摸与桌面相机回归通过；单指平移、旋转切换、双指缩放、放大后平移、工位近景、320/390/430px 布局和视角恢复均通过 |
| 资源 | `[RUN]` 40 个线上文件与新清单一致；25 个模型/布局文件与上一版逐字节相同 |
| 其他服务 | `[RUN]` 22 份 Nginx 配置、服务进程和受保护文件未变；6 个 PM/CPQ 入口正常，首页内容和 API 健康状态一致 |
| 验证边界 | Windows Chromium 原生触摸模拟（RTX 3060）；真实手机与 Safari 为 `NOT RUN` |

本次只修复交互，没有改设备布局、模型、工艺数据或正式版来源说明约定。桌面鼠标和键盘行为保持原样；旋转/平移切换不重置当前视角。修复前模拟记录显示，旧版单指观察中心位移为 0，双指平移有效；本次补齐直接单指平移入口，没有把问题归因为所有浏览器都禁用双指平移。

本次发布文件总计 `29,730,068` 字节，压缩包 `16,709,919` 字节。压缩包 SHA-256：

```text
09bde3270575fc431134d5395c094a78a8094e01ed046174313a3e4cf701a37b
```

本次的私有发布与恢复脚本在 `/home/ubuntu/airport-deploy/20261130T084344-8405625fde05/`。需要回退时先核对实际版本和当前授权，再在 VPS 执行：

```bash
sudo -n python3 /home/ubuntu/airport-deploy/20261130T084344-8405625fde05/deploy_release.py rollback
```

脚本检查现场版本与保护状态后交换指针，恢复上一版并保留新版；生产回退本轮为 `NOT RUN`。原始图纸、完整资产库及配套包继续留在本地。

本机完整证据在作品相对目录 `src/evidence/cargo/mobile-pan/20261130-8405625/`，按规则不进入 Git；本节结论随源码仓库交接。以下保留 2026-11-29 发布与回退的历史记录，当前版本使用本节对应的路径。

## 2026-11-29 历史发布

| 项目 | 实际状态 |
|---|---|
| 客户访问地址 | [https://pm.aihearth.life/airport/](https://pm.aihearth.life/airport/) |
| 首次使用 | 无需登录；打开后进入主站房全景，可点左侧六个工艺区域或场内工位标签 |
| 分层查看 | 进入「自动分拣环线」，可选择「上下层同看」「上层分拣环线」「下层空托盘」 |
| 线上运行源码 | `608c9df564fc99bcc166fa044e7097cd60dd1d4b` |
| 前端定稿源码 | `fa8bd29f8ea5a90e6dc5ef3bf840c5a3d53a6c02`；`608c9df` 仅有文档跟进，运行源码一致 |
| 来源分支 | `feature/airport-simready-v2` |
| 发布标识 | `20261129T224139-608c9df564fc` |
| 构建 BASE | `/airport/` |
| 运行版本查询 | [release.json](https://pm.aihearth.life/airport/release.json) |
| 当前发布目录 | `/var/www/airport-demo/releases/20261129T224139-608c9df564fc` |
| Nginx 当前指针 | `/var/www/airport-demo/current`，指向上述发布目录 |
| 上一可用版本 | `4af9bb26f2127d66ffe013596a0e65d869e037b1` |
| 上一版本目录 | `/var/www/airport-demo/releases/20261129T193411-4af9bb26f212` |
| 保留的回退指针 | `/var/www/airport-demo/previous-20261129T224139-608c9df564fc` |

本文件可能在后续文档提交中更新。文档所在提交不能替代线上运行版本；现场应重新读取 `release.json` 和服务器发布指针。

## 2026-11-29 执行过程

1. `[RUN]` 核对本地、GitHub 同名分支和隔离工作区源码均为 `608c9df`，保留 Antigravity 的正式文案、既定视觉、641px 修复与子路径支持。
2. `[RUN]` 读取服务器当前 Nginx 路由、发布目录、磁盘和保护文件。机场路径已有独立静态入口，更新前运行 `4af9bb2`。
3. `[RUN]` 在隔离工作区校验模型，构建 `/airport/` 成品并执行本地子路径浏览器回归。
4. `[RUN]` 打包 40 个运行文件，压缩包校验值和逐文件校验值随私有部署资料保存。
5. `[RUN]` 上传私有暂存目录，解包到新的发布目录，逐一校验 40 个文件；在独立目录验证原子交换与恢复，当前线上此时保持旧版本。
6. `[RUN]` 原子交换 `current` 与本次 `previous-*` 指针，新旧目录和两个指针均保留。没有删除旧版本，没有重启服务。
7. `[RUN]` 核对公网版本、全部文件、浏览器操作与既有 PM/CPQ 入口，并比较服务器保护状态。

本地构建在作品 `src/` 目录执行，输出选择一个新的本机目录：

```powershell
npm.cmd run build -- --base=/airport/ --outDir "<本机新发布目录>" --no-emptyOutDir
```

本轮网页运行文件合计 `29,728,467` 字节，压缩包 `16,710,028` 字节。压缩包 SHA-256：

```text
f454e097cffe4e3dfcef56526326e647609837d34d7e403aef4f3d9e56d6ac5c
```

发布内容只包括网页、解码依赖、运行用模型、布局数据与预览图、版本信息和署名文件。原始 CAD/PDF/RAR、完整资产库、配套 ZIP、开发依赖和验证截图均未加入网页发布包或本轮 Git 提交。只复制运行资源，原文件保留本地。

## 2026-11-29 验证结果

| 检查项 | 结果与范围 |
|---|---|
| 模型准备 | `[RUN] PASS`，10 个清单模型与作业员模型完整性校验 |
| 子路径生产构建 | `[RUN] PASS`，Vite 8.3.5，`BASE=/airport/` |
| 本地子路径回归 | `[RUN] PASS`，现有 `check_cargo.mjs` |
| 服务器发布文件 | `[RUN] PASS`，40 个文件逐一核对大小和 SHA-256 |
| 公网文件内容 | `[RUN] PASS`，HTTPS 下载全部 40 个文件，内容与发布清单逐字节对应 |
| 公网浏览器回归 | `[RUN] PASS`，`check_cargo.mjs` 覆盖全景、分拣、滑槽、空托盘、装卸交接、组板及原有分层/窄屏/失败恢复检查 |
| 实际渲染环境 | `[RUN]` Windows Chromium，ANGLE/D3D11，RTX 3060 Laptop GPU；复用已有 Playwright 1.65.1 |
| 客户定稿界面 | `[RUN] PASS`，顶栏保留「工艺仿真」；桌面和 390px 资料抽屉来源面板为 0；无横向溢出 |
| 页面错误与路径 | `[RUN] PASS`，专项验收页面异常为 0，没有请求错误的根目录 `/assets/`、`/simready/`、`/people/` 或 `/project-layout/` |
| 地址规范化 | `[RUN] PASS`，`/airport` 返回 308 到 `/airport/` |
| 缺失模型/布局文件 | `[RUN] PASS`，测试的缺失 GLB/JSON 返回 404，没有落入 PM 页面回退 |
| PM/CPQ 原有入口 | `[RUN] PASS`，两个既有域名的 6 个首页、健康或 CPQ 入口正常；首页/CPQ 内容哈希与部署前一致 |
| 服务器保护状态 | `[RUN] PASS`，22 份 Nginx 配置哈希一致，Nginx/PM2/Docker 主进程和状态一致，受保护文件哈希一致 |
| 退回旧版的准备 | `[RUN] PASS`，旧目录和旧指针保留，独立目录的交换与恢复演练通过 |
| 实际生产回退 | `NOT RUN`，本次新版本验收通过，未进行生产回退 |

本轮未修改 Nginx、PM/CPQ 运行源码、数据库、域名或证书。没有安装 Isaac Sim、Omniverse 或新的浏览器，也没有合并其他分支。

专项验收脚本首次使用了错误的顶栏选择器而超时；按实际 `cargo-header` 修正后重跑通过，没有因此修改业务源码。较早本机检查曾遇到缺失默认浏览器和临时服务器 MIME 问题，均在测试环境修正；以上结果对应修正后的实际完成记录。

## 版权信息与客户定稿

前端继续遵守 `UI-D-001`～`UI-D-003`，不恢复客户已要求移除的来源折叠块或内部待确认类文案。

网页发布包保留 [第三方署名文件](https://pm.aihearth.life/airport/THIRD-PARTY-NOTICES.txt)、`LICENSE.txt` 和 `metadata/` 中的来源清单；仓库 README 原有来源章节和模型 JSON 清单继续保留。

## 2026-11-29 回退记录

本轮的私有部署目录为：

```text
/home/ubuntu/airport-deploy/20261129T224139-608c9df564fc
```

其中保存发布包、清单、发布计划、保护状态和实际执行的 `deploy_release.py`。部署操作日志以独立时间戳文件保存。该目录不在网页根目录内。

后续需要回退时，先获得当时适用的操作授权并确认现场状态；在已授权的 VPS 会话内执行：

```bash
sudo -n python3 /home/ubuntu/airport-deploy/20261129T224139-608c9df564fc/deploy_release.py rollback
```

脚本要求当前版本仍为本次新发布、回退指针仍指向上述旧目录、保护文件未漂移；不符合则停止。成功时交换两个指针，旧版恢复为当前，新版仍完整保留。无需改 Nginx 或重启 PM 服务。

回退后应重新核对公开 `release.json`、主页面、模型资源和既有入口。这里记录的是可执行回退方法，本次未实际回退生产。

## 后续更新与接手

1. 先读本文件、README、UI-CHANGELOG，重新核对真实本地/远端/线上版本和当前用户授权。
2. 从已推送并确认的源码构建新的发布目录，固定 `/airport/` BASE；不要用共享工作区中未确认的混合产物覆盖线上。
3. 校验运行资源、来源说明及布局数据，只打包必需文件；原始图纸与完整模型库继续按项目规则保留。
4. 对新的发布标识准备清单、保护状态和回退入口。完整验证后再切换，不直接覆写 `current` 指向的旧目录。
5. 记录实际源码 SHA、文件清单、部署结果和公网证据；仅文档更新无需重建或再部署运行产物。

完整证据已复制到本机作品目录的 `src/evidence/cargo/vps-release/20261129T224139-608c9df564fc/`，该目录按项目规则被 Git 忽略。相同电脑的协作者可按这个相对路径读取；跨电脑接手需另行按授权取得证据，不能假定 Git 会传输截图和私有资料。服务器私有部署目录则保留校验清单和恢复脚本；仓库内保留本文件的必要结论。

关键证据包括：`manifest.json`、`server-before.json`、`server-after.json`、`public-assets.json`、`public-release.json`、`public-after.json`、`live-ui-verification.json` 和 `public-browser/` 截图。

其他专题矩阵未在本次发布全部重跑；`check_cargo_workers.mjs` 的旧页面来源断言与 `UI-D-001` 冲突，本轮未运行或改写该脚本。真实手机、Safari、多人并发与弱网测试为 `NOT RUN`，390px/641px 检查属于桌面 Chromium 的视口模拟。

本轮切换使用 Linux `RENAME_EXCHANGE`，同时保留两个目录项；接口语义见 [Linux man-pages：rename(2)](https://man7.org/linux/man-pages/man2/rename.2.html)。实际支持情况已在目标 VPS 独立目录演练确认。
