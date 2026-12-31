# LISEN 输送系统设计台

**产品介绍 → 设备选型 → 三维布局 → 物流仿真 → 清单报价 → 保存与交接。**

这是 `3d-builds` 仓库中的独立业务应用。当前集成分支为 `integration/conveyor-studio-v2`，起点为机场项目分支的提交 `c4600b0519689b2306749142e7c5560f3303872e`。机场页面及原有作品保持原路径。

[三维资产](docs/ASSET_HANDOFF.md) · [后端与 CPQ](docs/BACKEND_HANDOFF.md) · [检查点](docs/CHECKPOINT.md) · [集成验证](TEST_RESULTS.md)

![三维设计工作台实测截图](docs/evidence-v2/planner-desktop.png)

[产品目录](docs/evidence-v2/catalog-desktop.png) · [仿真结果](docs/evidence-v2/simulation-result.png) · [报价界面](docs/evidence-v2/quote-desktop.png) · [320像素设计界面](docs/evidence-v2/planner-mobile-320.png)

## 启动

需要 **Node.js 24 LTS** 与 npm。依赖版本已固定在 `package-lock.json`。首次安装需要访问 npm；构建后的日常运行不依赖外部模型、字体、接口或 CDN。

```bash
git clone --branch integration/conveyor-studio-v2 --single-branch https://github.com/ygao1981/3d-builds.git
cd 3d-builds/apps/conveyor-studio
npm ci
npm run build
npm start
```

打开 **http://127.0.0.1:5439/**。点击账户入口，在本机首次设置管理员。账户名至少 3 个字符，密码至少 12 个字符，无预设密码。

开发时在两个终端分别运行 `npm run dev:api` 和 `npm run dev`，访问 http://127.0.0.1:5438/。API 由 Vite 转发。不要将 `npm run preview` 当成完整应用服务，它只用于检查静态构建。

## 首版功能

| 模块 | 提供的操作 |
|---|---|
| 产品目录 | 八类设备介绍、分类与搜索、加入方案 |
| 三维设计 | 三维/俯视、添加、选择、拖动、旋转、复制、删除、参数修改、撤销/重做 |
| 接口与规则 | 最近接口吸附及逻辑连接、手工连接、断开、距离/方向/高度/带宽/空间检查 |
| 物流仿真 | 确定性到货与分流、有限积放、停机/恢复、倍速、批量工况、吞吐与在制统计、货物守恒 |
| 清单报价 | 按台/按长度汇总、税率/折扣/运输安装费用、待核价、样例状态、CSV/JSON/打印 |
| 项目与价表 | 本机草稿、导入/导出、服务端保存、版本冲突保护、管理员目录导入、不可变报价快照 |
| 工程交接 | 完整文档、模块与服务测试、浏览器操作验证脚本、数据库备份与恢复流程 |

提供直线扫码、双路分流、托盘跨层三个模板。每份项目最多 200 个设备、400 条连接。界面中的数量、速度和价格源于明确标记的演示目录。接入正式业务前，用公司核准的参数与销售价目录替换演示数据，并用现场工况校准仿真。

### 与已有项目的关系

三维层抽取机场项目的输送带斜接截面/连续带面算法，并沿用滚筒运动参考。八类设备在这些基础上进行参数化建模；无需下载大型模型即可运行。原 SimReady 资产清单继续由同一固定版本与摘要验证，见 [资产来源](docs/ASSETS_AND_PROVENANCE.md)。

CPQ 通过 `studio-cpq-request/1` 文件交换提供设备清单和选型参数。接收端尚需适配。界面不会把文件导出描述为已连接生产 CPQ。此公开仓库不包含其他私有项目的源码、真实成本、客户数据库或账户。

## 验证与维护

```bash
npm test
npm run build
npx playwright install chromium
npm run test:browser
npm run assets:prepare -- --check
npm run backup
```

浏览器测试创建临时数据库和测试账户，结束后清理。截图与结构化结果写入 `test-results/`，默认不入 Git；经过检查的交付证据位于 `docs/evidence/`。精确验证范围与实际结果见 [TEST_RESULTS.md](TEST_RESULTS.md)，不以命令存在代替执行成功。

`data/` 保存数据库、会话和备份，不入 Git。升级前备份，恢复前停止服务。具体步骤见 [运行维护](docs/OPERATIONS.md)。新版本迁移必须显式处理数据库版本，不能直接清空数据。

## 交接入口

按顺序阅读：

1. [当前实现状态](docs/CURRENT_IMPLEMENTATION_STATUS.md)：已经完成、已验证、尚未核准的边界。
2. [交接说明](docs/HANDOFF.md)：精确基线、运行、复核、后续接手入口。
3. [用户操作指南](docs/USER_GUIDE.md)：售前/工程人员操作流程。
4. [架构与接口](docs/ARCHITECTURE.md)：前后端、数据、API、安全和版本规则。
5. [域模型与仿真](docs/DOMAIN_ENGINE.md)、[三维实现](docs/RENDERER.md)：算法与约束。
6. [工作检查点](docs/CHECKPOINT.md)、[测试结果](TEST_RESULTS.md)：本轮实际证据及未完成事项。

## 适用边界

本版用于方案规划、流程演示和受控试用。仿真基于离散时间、确定性输入、简化服务时间和有限容量；未纳入真实摩擦、滑移、识读失败分布、PLC 时序和安全互锁。提升段为方案级路径表达。工程产能核准、制造图纸及 PLC/WCS 在线控制需要后续专门设计与验证。

所有默认价与设备参数均为软件验证样例。软件核验、机械核准、商业报价确认、生产部署是不同状态。当前交付不表示任何现场或正式报价已经核准。

## 许可

代码遵循仓库 [MIT License](../../LICENSE)。第三方模型仍遵循其各自许可证，保留原作者和转换者署名；详见 [来源与许可](docs/ASSETS_AND_PROVENANCE.md)。
