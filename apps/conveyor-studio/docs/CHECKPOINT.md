# 工作检查点

- 日期：2026-12-30，Asia/Singapore
- 文档类型：执行回执 / 恢复入口

## 1. Objective

按用户明确授权，在现有三维仓库另开分支，实现产品介绍、三维输送规划、物流运行仿真、整线清单报价与项目交接，并推送GitHub。

## 2. Baseline

仓库 `ygao1981/3d-builds`；源分支 `feature/airport-simready-v2`；父提交 `c4600b0519689b2306749142e7c5560f3303872e`。新分支 `feature/conveyor-studio-v1`。main不作为写入目标。

## 3. Changes made

增加独立 `apps/conveyor-studio` 完整首版、共享业务模块、Node/SQLite服务、测试与交接资料。抽取机场输送面算法并保留资产来源；根README增加应用入口；增加仅用于测试的GitHub Actions工作流。

## 4. Files changed

改动范围为新应用目录、根README和新工作流。源码文件列表与SHA-256见 `evidence/source-manifest.json`；最终Git差异可用 `git diff c4600b0519689b2306749142e7c5560f3303872e..HEAD --stat` 核对。

## 5. Verification / evidence

`npm ci --ignore-scripts --no-audit --no-fund`、`npm test`、`npm run build`、`npm run assets:prepare -- --check`、真实Chromium浏览器流程、NodeHTTP与SQLite备份恢复、独立渲染指针检查、截图人工审阅、文档链接和源码摘要检查。

## 6. Verification result

本地结果与精确计数见 `../TEST_RESULTS.md`，结构化浏览器结果与源码摘要保存在 `evidence/`。软件验证与业务核准分开记录。云端CI以GitHub对应提交运行记录为准；没有把远端部署写成完成。

## 7. Unfinished work

公司真实机械/商业目录核准、Windows目标电脑验证、真实硬件性能与现场节拍校准、生产CPQ接收端、外部GLB安装、网络部署和制造/控制系统连接，不作为本次已验证能力。详见当前状态表。

## 8. Blockers

业务数据与生产实例接入尚缺核准资料。测试环境不能从Playwright CDN下载默认浏览器，已通过npm临时安装测试用Chromium并完成真实WebGL验证；该工具只用于测试，不成为业务运行依赖。不存在用截图或假响应代替系统测试的处理。

## 9. Risks

样例数据不能代表真实机械能力或正式价格。当前是单工作空间单实例，SQLite不支持跨服务器共享写入。浏览器草稿仅为本机副本；交接使用项目库、JSON导出和备份。目标环境与生产部署尚未验证。

## 10. Rollback

应用使用独立目录和数据，不改变机场项目。回滚代码前备份应用数据库并确认schema兼容；若需要撤回新应用交付，可在新分支回退对应提交或停止本应用服务。无需变更main或重置原机场项目。

## 11. Next entry point

从 `HANDOFF.md` 恢复；记录实际GitHEAD；验证源码摘要；按README启动，使用一个模板完成设计→仿真→报价→保存→导出/恢复。正式使用前先做目标Windows电脑与核准目录试点。
