# 输送系统设计台协作约定

本应用是 `ygao1981/3d-builds` 中的新业务应用。2026-12-30 用户授权另开分支实现产品介绍、三维规划、运行仿真和整线报价并推送 GitHub，要求完整交接文档。

先读 README → docs/IMPLEMENTATION_CONTRACT.md → docs/CURRENT_IMPLEMENTATION_STATUS.md → docs/HANDOFF.md → TEST_RESULTS.md。遵循仓库已有的 `works/2026-10-21-airport-baggage/design/PROJECT-DOCS-STANDARD.md` 中的证据、交接和状态规则。

- 本轮基于 `118e522b2cc930ecd770c21837442af782d9e232`，资产和后端在 `feature/conveyor-studio-backend-v2` 开发，前端归 `feature/conveyor-studio-frontend-v2`，集成在 `integration/conveyor-studio-v2`。共享渲染入口按 docs/ASSET_HANDOFF.md 的分工协调。保留机场项目及其他作品；不修改现有 CPQ 仓库及生产服务。
- 核心范围为设备目录、三维布局、接口吸附、规则检查、可复现物流仿真、BOM/预算报价、项目保存和交换。运行演示与实际工程产能核准分开。正式机械数据和价格缺失时保留来源状态，未知价不得记作 0。
- 界面用中文，业务主次清楚。模型来源和实现限制写入工程文档及随附许可，避免将内部调试信息放入主操作流。
- 三维和金额算法使用统一域模型。长度单位为米，角度为弧度，金额为整数分。接口和文件必须严格验证。浏览器预算与服务器冻结报价使用同一个函数。
- 真实图纸、私有模型包、成本目录、数据库、密码、会话、node_modules、构建文件不入 Git。引用第三方及其他项目模块须标明准确来源和版本。
- 无生产部署、main 合并或权限变更授权。本次仅新分支源码交付。运行、测试、Git 推送和线上部署分别记录。
- 多智能体按文件职责分工；不要覆盖其他人的文件。根执行者负责集成、验收、提交和远端回读。
- 交接写明真实验证命令、源码版本/文件摘要、失败修复、尚未验证项、资产准备、启动和恢复方法。
