# 当前实现状态

- 文档类型：状态总表
- 日期：2026-12-30，Asia/Singapore
- 分支：`feature/conveyor-studio-v1`
- 起点：`feature/airport-simready-v2` @ `c4600b0519689b2306749142e7c5560f3303872e`
- 交付对象：可安装、可运行、可保存的输送系统设计台首版
- 验证入口：[TEST_RESULTS.md](../TEST_RESULTS.md)、[源码指纹](evidence/source-manifest.json)

## 已实现且验证

| 能力 | 状态 | 证据与边界 |
|---|---|---|
| 八类设备产品介绍、搜索、选型 | VERIFIED | 浏览器逐一添加八类；产品参数和价格为有标识样例 |
| 参数化三维设备、俯视、选择拖动 | VERIFIED | 真实 WebGL2；几何与端口测试；独立指针拖动验证 |
| 参数调整、复制删除、撤销重做 | VERIFIED | 浏览器验证；非几何参数保留连接，几何改变断开旧连接 |
| 端口吸附、逻辑连接和工程诊断 | VERIFIED | 域测试；无假连接；info 与告警分级 |
| 物流仿真、有限容量、背压与停机恢复 | VERIFIED | 同一50ms内核；确定性、守恒和跨接口间距测试 |
| BOM、费用、整数分、样例/缺价状态 | VERIFIED | 域测试与浏览器核算；默认不是正式销售报价 |
| CSV、项目/报价JSON、CPQ交换 | VERIFIED，验证范围见右列 | CSV、项目JSON、CPQ经浏览器下载解析；报价JSON导出经代码审阅，冻结内容经HTTP/浏览器核对；CPQ接收端尚需适配 |
| 账户、项目保存、版本冲突 | VERIFIED | 真实HTTP服务测试；浏览器初始化、保存、刷新、恢复 |
| 目录版本与不可变报价快照 | VERIFIED | 新目录不改变已冻结报价；客户端总价不可信 |
| 备份、空目录恢复与启动版本保护 | VERIFIED | CLI与SQLite备份实际执行；完整性、项目与金额比对 |
| 390/320窄屏与WebGL降级 | VERIFIED | Chromium浏览器操作与截图；未声称手机真机验证 |
| 模型准备/检查脚本与空资产模式 | VERIFIED，空资产模式 | 校验原固定清单；默认0项GLB、业务可运行 |

## 已实现但本轮未做目标环境验证

| 项目 | 状态 | 原因 / 后续验证 |
|---|---|---|
| Windows Node运行与NTFS权限 | IMPLEMENTED BUT NOT VERIFIED | 本轮运行环境为Linux；交接给目标电脑后按同一流程验证 |
| HTTPS反向代理与公司网络部署 | IMPLEMENTED BUT NOT VERIFIED | 启动保护、Origin/CSRF已有测试；没有实际配置域名、证书或主机 |
| 外部SimReady GLB下载与逐个安装 | IMPLEMENTED BUT NOT VERIFIED | 默认不依赖该下载；需有网络或授权本地库后执行准备与摘要校验 |
| 打印机/浏览器PDF排版 | IMPLEMENTED BUT NOT VERIFIED | 提供打印样式与入口；未做真实打印机验收 |
| 200设备在目标显卡上的交互性能 | IMPLEMENTED BUT NOT VERIFIED | 已测200节点几何复用和三角预算；没有目标显卡FPS基线 |

## 明确未实现的后续范围

| 后续能力 | 状态 | 进入实施所需条件 |
|---|---|---|
| 生产CPQ自动接口 | NOT IMPLEMENTED | 确认接收端权限、型号映射、审批及价格契约后单独适配 |
| 公司真实机械模型自动替换 | NOT IMPLEMENTED | 授权CAD/GLB、尺寸、端口、碰撞与运动映射 |
| 制造图、STEP、自动机械设计 | NOT IMPLEMENTED | 独立机械设计流程与验收标准 |
| PLC/WCS在线连接、安全控制 | NOT IMPLEMENTED | 设备协议、网络授权、联调和工业安全设计 |
| SSO、多租户、组织角色审批 | NOT IMPLEMENTED | 明确多工作空间与权限需求后扩展 |

## 尚需业务核准的数据

正式尺寸、速度、载荷、节拍、识读失败分布、公司销售价、税费口径、项目范围和客户接受条件，均未由本次软件开发推断为已核准。缺失数据不会用0价格、假识读率或动画演示掩盖。正式目录允许责任人注明来源、核准人和时间，但软件不替代业务批准。

## Git与部署状态

开发、测试、Git提交和生产部署分别记录。应用及交接资料交付于新分支；机场原分支和main不作为本轮写入目标。远端提交号可从此文件所属提交及 `git rev-parse HEAD` 核对，测试代码由源码指纹绑定。**本次没有生产部署、main合并或现场业务验收。**
