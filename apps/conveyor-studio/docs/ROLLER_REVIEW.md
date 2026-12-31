# 直线动力辊道 · 资产 2.1.0

## 决策

本轮选择 A。电动滚筒用回转截面建模，端部传动、机架折边、导条、带槽立柱、调平底座、节点板和电气部件按轴位、宽度、跨度与标高装配。高精度版驱动共用辊筒的实例矩阵。段间仍使用原项目端口与 0.05 秒仿真。参数变化重排辊数、支腿和紧固点，辊筒变长时端部倒角保留。脚距上限 1.6 米是展示规则，不能用于载荷核算。

[READ] 当前能核实的对标资料包括 [官方模型中心](https://vitrans.cn/download-center/) 和 [操作手册](https://bo5.onlinebiz.pt/moovall/_files/moovall-vitransaengineproaconveyoralayoutadesignainstrumenta-v10-BYUMU20261105081646.pdf) 第 9–16 页。前者区分整段、支撑与控制模块，后者展示了装配层级、相对位置、尺寸适配及选中反馈。[在线入口](https://3d.vitrans.cn/) 匿名浏览只到登录页。浏览器见页面脚本，无设计画布或机械资源请求，不能确认运行时引擎、存储格式、材质和光照算法。录屏可见轮廓、层间净空、型材暗槽和地面投影。由此选用独立轮廓、材质分区、环境反射和投影做对照，未使用对方资产。

## 实验

[RUN] Edge 159.0.4402.78，ANGLE / Direct3D 11 / NVIDIA GeForce RTX 3060 Laptop GPU，1440×900。四组共用正交镜头、环境、灯光、阴影和地平面。以 B 的 29 根辊筒为基准，轴距 68.905 mm，直径 57.926 mm，辊面长 902.120 mm，输送面高 769.386 mm。按 29 个节距定义试验模块长 1998.242 mm，B 的原始外廓约 2000.084 mm。A、C 的护栏与支腿和 B 不同。比较同类、同输送面，不能当作同一厂家型号的制造验收。

| 路线 | 几何及实例缓冲字节 | 每帧三角形提交 | 绘制调用 | 单次中位毫秒 |
|---|---:|---:|---:|---:|
| 649627d 原版 | 357408 | 7206 | 14 | 1.56 |
| A 参数化 | 555904 | 64990 | 34 | 2.16 |
| B 固定授权 GLB | 5084496 | 457930 | 75 | 3.05 |
| C 原装辊筒配参数化机架 | 582240 | 130878 | 34 | 2.19 |

计数含场景和阴影绘制。字节按独立 Buffer 去重，未计纹理和 GPU 驱动分配。B 文件 2139512 字节，C 原型也要先解码这个文件。A 不需要额外 GLB。六轮交替次序，每轮 12 次绘制及单像素同步读回的均值，再取六轮中位数。未测持续运行帧率。A 与 C 的计时不足以区分优劣。原版耗时更低，细节少。B 保留源纹理和关节，但单侧支架及底部分离构件不适合作独立整机。C 还原了原件端槽，要求直径与跨度分别在 0.2 mm 公差内。首次复查发现原材质依赖顶点属性，重装后改用统一钢面。C 仅在原件接口匹配时有优势。

[RUN] 旧版与 A 三段线各有两处连接，视频从仿真第 13 秒至第 21 秒，进入 7 件、离开 3 件、在制 4 件。逐帧检查守恒，新版同时核对箱底和辊顶。旧版保留其 12 mm 渲染偏移。另测 30 辊试件。装配运动按驱动时间计算，停机恢复和旋向另有自动验证。无现场产能标定。

## 复现及来源

在包含 649627d 的仓库执行。Node 24 与锁定依赖，SIMREADY_ROOT 指向含 glb 子目录的本地库，STUDIO_BROWSER 可指向兼容 Edge。node scripts/review-roller.mjs 生成 test-results/roller 下的 before、A、B、C 远近景、工程与运行截图和 results.json。加 --video 调用 FFmpeg 生成两段无声 MP4。仅在本地可选设置 STUDIO_TRIAL 指向受控辊道试选项目。图纸、客户文件、渲染视频和第三方模型均不入库。

[READ] 复用机场项目 simready-assets.json 和现有指纹加载器，以及仓库 works/2026-10-28-simready-showcase 的 Meshopt、WebP、关节 extras 与缩略图索引做法。现有优化文件无需再走 Blender USD 转换。未发现对应输送机的原厂 STEP 或 SolidWorks 装配，未用无关 CAD 代替。

[INFERRED] 后续有可用装配时，先按 [SolidWorks STEP 导出设置](https://help.solidworks.com/2025/english/SolidWorks/sldworks/HIDD_EXPORT_OPTION_STEP.htm) 在受控目录导出，核对单位、基准与装配树，再用 [CadQuery 导入和导出接口](https://cadquery.readthedocs.io/en/stable/importexport.html) 试转、复核三处关键安装尺寸及运动轴。只在连接面、轴线与包围盒满足实测要求后替换单一零部件。该流程未在原厂辊道上验证。

B、C 的原模型为 NVIDIA SimReady 的 conveyor_belt_a05，CodePawl 转换，[固定版本](https://huggingface.co/datasets/codepawl/simready-glb/tree/d529a9403ea062d57b3c0c5d7c01473b0db0beef)，[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。SHA-256 为 dc6427acbb47a059fe03a4909d5050710ee69f26c2ed1124133c7deb73a2f2ab。B 只旋转、平移并按关节驱动。C 将一根辊筒的世界变换烘入顶点、居中、换材质、阵列装配。引用对照图需附署名与改动说明。[原始测量](evidence/roller-2.1.json)。
