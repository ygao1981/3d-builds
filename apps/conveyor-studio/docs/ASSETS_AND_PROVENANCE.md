# 资产、代码来源与许可

## 2026-12-31 集成版

[READ] studio.lift 2.1.0 复用自建辊道的参数化截面、拉丝材质和实例几何。标杆视频用于比较轮廓、光照和运动。第三方下载包仅在本机检查格式与可读性，未用作资产输入。没有新增第三方模型或运行依赖。

[READ] 自建规划原型清单及适用范围见 [资产交接](ASSET_HANDOFF.md)。以 scripts/assets.mjs 生成的目录和当前提交共同标识模型。主站不随包提供私有资料或可选 GLB。第三方展示加载保留原始属性，不能直接参与规划、报价或物流求解。

[RUN] 通过机场项目固定清单复用 10 项展示资产，核实字节数、SHA-256 和浏览器解码。其余本地模型尚未作同等验证。当前采用 Three.js 参数化生成和两档几何，避免每种尺寸单独维护文件。对有来源和单位的制造模型，可再评估 [Blender glTF 导出](https://docs.blender.org/manual/en/5.1/addons/import_export/scene_gltf2.html) 或 [CadQuery](https://cadquery.readthedocs.io/en/stable/classreference.html)。本阶段未将二者加入运行依赖。

## 首版记录（以下保留原有描述，差异以上述更新为准）

- 类型：来源台账 / 许可说明
- 日期：2026-12-30，Asia/Singapore
- 证据级别：本仓库代码 READ；测试见 `../TEST_RESULTS.md`

## 1. 从现有三维项目复用的内容

| 内容 | 固定来源 | 本版处理 |
|---|---|---|
| 输送面斜接截面、带面 ribbon 算法 | `works/2026-10-21-airport-baggage/src/src/cargo/belt-path.js`，提交 `c4600b0519689b2306749142e7c5560f3303872e` | 抽取到参数化几何模块，按统一 X/Z 坐标与设备尺寸适配 |
| 滚筒旋转参考 | 同提交 `src/src/simready-rollers.js` | 参考真实半径与线速度关系，程序化滚筒与运动状态绑定 |
| SimReady 完整性清单 | 同提交 `src/src/simready-assets.json` | 直接读取原清单，不创建另一份会漂移的哈希台账 |
| 工程文档规范 | 同提交 `design/PROJECT-DOCS-STANDARD.md` | 使用 READ/RUN、已实现/已验证/未部署、检查点与交接规则 |

源代码和文字遵循仓库 MIT，保留根 `LICENSE` 的 CodePawl 署名。新应用既包含已有算法的适配，也包含本次新写的布局、仿真、报价、服务和界面代码。不会将整个 SimReady 数据集或所有机场资产说成本次新写。

## 2. 默认模型

八类设备都是可调尺寸的程序化模型，包含承载面、机架、支腿、辊筒、电机或传感器等可视元素。它们面向方案表达，几何形状不等于已由公司机械部门确认的制造模型。纸箱沿仿真快照中的路径显示。

默认应用 **不下载任何外部 GLB**，因此离线构建与首屏不会因大模型失效而空白。`public/simready/index.json` 初始 `models=[]`。

## 3. 可选 SimReady 模型库

原作者：NVIDIA SimReady。转换者：CodePawl。

- 原始数据集：https://huggingface.co/datasets/nvidia/simready-assets
- 转换数据集：https://huggingface.co/datasets/codepawl/simready-glb
- 固定 revision：`d529a9403ea062d57b3c0c5d7c01473b0db0beef`
- 清单标注许可：CC BY 4.0，https://creativecommons.org/licenses/by/4.0/
- 本仓库使用 10 项清单：两种输送机、行李台车、扫码器、围栏、托盘、三种纸箱、叉车。完整尺寸与 SHA-256 以原清单为准。

已有授权本地模型库时：

```bash
npm run assets:prepare -- /path/to/simready
npm run assets:prepare -- --check
```

目录下应有 `glb/<模型名称>.glb`。只有字节数和 SHA-256 均匹配才复制并写入索引。不匹配立即失败，不将损坏文件登记为可用。

只有主动选择下载时才执行：

```bash
npm run assets:prepare -- --download
```

外部模型下载可能受网络或原站限制。此脚本属于资产准备能力；当前八类业务设备仍采用统一参数化几何，不因准备模型就自动替换为原始 GLB。后续替换需实现尺寸/端口/碰撞/材质映射并重新测试，不能把源 GLB 的可视形状直接当作工艺模型。

模型二进制不入 Git，随包分发须附清单及署名，并按原来源核对允许的使用范围。当前没有在客户端加载资产库中无关的音乐、视频或其他作品。

准备模型会更新本机资产索引；索引随构建供该实例使用。交付分支保持空索引，不把本地准备记录提交为所有检出都具备的资产。源码指纹检查应在干净检出、准备外部资产前执行；准备后的差异需按运行产物记录。

## 4. 软件依赖

版本以 `package-lock.json` 固定。React/React DOM、Three.js、Vite、Lucide、Playwright 的许可保留于对应 npm 包。业务运行无需 CDN。浏览器自动化依赖只在测试使用，不发送项目数据到第三方测试服务。

参考原始文档：

- Node.js SQLite：https://nodejs.org/docs/latest-v24.x/api/sqlite.html
- Three.js：https://threejs.org/docs/
- Playwright：https://playwright.dev/docs/intro
- Vite：https://vite.dev/guide/

此台账确认的是已读取的源代码与清单。未经准备的外部 GLB、目标硬件上的性能、机械准确性，不计为本轮已验证。
