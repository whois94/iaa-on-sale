# 开店之前 · 补货小队

[在线试玩](https://whois94.github.io/game-demos/before-opening/) · [体验第一关新手引导](https://whois94.github.io/game-demos/before-opening/?level=1&tutorial=1) · [关卡设计](docs/challenge-design.md) · [开发与资源](#开发与资源)

**iaa-on-sale** 将沙画玩法与整理主题结合，做成一款手机竖屏 3D 补货解谜游戏。选一张列首订单，派车从传送带上收货。五关都只有三个共享车位，没有倒计时。把所有商品上架就能开门营业。

<a href="https://whois94.github.io/game-demos/before-opening/"><img src="docs/cover.webp" width="480" alt="开店之前 · 补货小队，点击封面在线试玩"></a>

## 本地启动

准备 Node.js 22.13 或更高版本和 npm。模型、贴图和开场轨迹已随仓库提供，首次启动无需安装 Blender 或重新生成资源。

```sh
git clone https://github.com/whois94/iaa-on-sale.git
cd iaa-on-sale
npm ci
npm run dev
```

在支持 WebGL 2 和 WebP 的浏览器中打开终端显示的本机地址。要重播教学，在地址后加 `?level=1&tutorial=1`。

仓库不包含 `dist/`。要预览发行版，先执行 `npm run build`，再执行 `npm run preview`。macOS 上也可在构建后双击 [试玩.command](./试玩.command)，用 Python 3 在本机打开上一次构建，按 Control+C 停止。修改源码后需要重新构建。

## 启动试玩

网页版默认从第一关开始，点左上角可以任选关卡。也可以用下表中的关卡链接直达，地址参数为 `?level=1` 至 `?level=5`。旧链接 `?level=6`、`?level=7`、`?level=8` 仍分别进入现在的第三、四、五关。旧版「满载挑战」「极限调度」「环环相扣」已移出游戏，原来的 3～5 号链接现按新编号打开。同一浏览器、同一站点保留的通关标记随关卡迁移。

进入或重开关卡时，商品分三波落下，停留 0.25 秒后，两台机器人沿侧轨把货码好。整段用时 1.5 秒，不计入成绩，也不受传送带倍速影响。轻点卖场或按 Esc 可以跳过，跳过时不会派车。系统开启「减少动态效果」时直接进入关卡。浏览器需要点击或按键才能播放声音，首次自动进场可能静音。

## 第一关新手引导

首次进入「清晨上新」时，理货动画结束后会出现四步引导。按金色边框和手势点单，或直接点金色底行对应商品。先派牛奶车，再看麦片车跨行收货。随后可乐车与草莓酱车可以任选先后。最后提前派绿茶车，露出薯片单并完成接力。收到 32 件后继续自由补货，剩余 40 件由玩家安排。

点「跳过」保留本局进度。跳过或完成后，同一站点的浏览器会记住选择。已有第一关通关记录的玩家默认直接游玩。第一关里可以从「怎么玩」或暂停菜单选择「重开并学习新手引导」。在地址后加 `?level=1&tutorial=1` 可直接体验教学。第二至五关不启用。

## 怎么玩

- **点单发车。** 点每列的大单或按数字键选择列。前两关的小单从左到右递补，后三关从上到下递补。车和订单都显示件数，前两关每车 3 至 9 件，后三关每车 2 至 9 件。
- **也可以点金色底行的商品。** 只有一张同款单可选时会直接发车。有多张时会高亮同款单和各自的下一单，点选其中一张才发车。点提示可以查看推荐。
- **车从左到右，经过同款商品正下方才收。** 两辆同款车谁先经过谁收。只清掉部分商品会留下空位。通常清空整行后，上方所有商品一起下移一行。第四关分左右两边，每侧清完底部四格就单独下移。车继续向前，错过就带货驶出右侧，从左侧回来接着收。
- **区分等货和错过。** 黄色时钟表示底行没有同款，蓝色箭头表示货物已在车后。可以提前派车等货，换取同列的下一张单。清行后，等货车实际接到第一件新货时会显示接力。相邻两辆车装满的间隔小于 2.6 游戏秒时会显示连满。
- **第五关有联单。** 字母相同的两张订单都到列首，且至少有两个空车位时，点其中任意一张一起出发。虚线框表示条件未满足。两辆车装满后各自离开。
- **发出的订单不能撤回。** 装满的车腾出车位，货物依次飞上货架。无车能收且无法再派单时保留现场。已收数量包含车上的商品，点「看原因」能看到底行和上方各剩几件，并可复盘，后三关还可自选展开最早走错的一步。点「重玩本关」重新开始。进行中点「重开」会要求确认。
- 左上角可切换关卡。可选 1 倍或 2 倍速度。最后一张单派出后自动加速，全部上架后展示六个货架，结算用时、接力次数和最多连续满车数。

## 各关体验

前两关每关 72 件货（9 行 × 8 件），3 列各 4 单。后三关每关 96 件货（12 行 × 8 件），4 列各 5 单。第五关有 4 组联单，20 张订单共需派车 16 次。

| 关卡 | 开局操作 | 观察重点 |
| --- | --- | --- |
| [1 · 清晨上新](https://whois94.github.io/game-demos/before-opening/?level=1) | 先点牛奶 ×3，等它装满再派麦片 ×7。 | 麦片车从右边收 5 盒，清行后还有 2 盒出现在左边，要等下一圈。中段试试提前派绿茶车。 |
| [2 · 接力补货](https://whois94.github.io/game-demos/before-opening/?level=2) | 点底行可乐，试选 ×4 或 ×8，再依次派草莓酱和绿茶。 | 小单迅速腾出车位，收至 12 件。大单先占位等货，再接住第二行右侧的可乐，收至 16 件。 |
| [3 · 四路竞单](https://whois94.github.io/game-demos/before-opening/?level=3) | 四列共享三个车位。 | 两张麦片单都能收完眼前的五盒，选完露出的下一单却不同。 |
| [4 · 双线补货](https://whois94.github.io/game-demos/before-opening/?level=4) | 中线两侧各自清行。 | 两侧商品各不相同，同一列的订单却可能轮流需要左右两侧的货。 |
| [5 · 联单调度](https://whois94.github.io/game-demos/before-opening/?level=5) | 认准相同字母的两张单。 | 考虑两张单能否同时出现在最前面，以及那时能否空出两格。 |

按每次派单后都等到当前能收的货全部收尽、同款车尽量晚腾位的模型，五关分别有 **4,839、1,821、3、1、1** 种通关派单顺序。前两关至少要提前派出 1、2 张底行暂时无货的订单。第五关的联单点哪一端都算同一步。这里按每次所选的列和先后顺序计数，不区分点击时刻，也不能用来估算真人通关率。游戏内可以连续派车，同款分货受车辆过线顺序影响。提示只推荐能稳妥推进的选择，暂时没有建议时仍允许派单。

### 关卡设计与对照实验

- [正式第三至五关设计与验证](docs/challenge-design.md)对照旧第五关，解释四列竞单、左右清行和联单如何改变判断。关键选单与完整路线已折叠。
- [《蚂蚁搬画》前十关实玩](docs/ant-pixel-puzzle-first-ten.md)记录难度起伏、连体盒和钥匙如何影响槽位周转。
- [三个车位下的摆货与订单依赖](docs/three-car-dependencies.md)保留旧版第一至五关的设计分析和过渡关草案。历史编号中的第三至五关已移除。
- [限次纵向换货分析](docs/vertical-swap-analysis.md)和[四列订单分析](docs/four-order-queues.md)记录早期离线实验。正式版未加入换货操作。

## 开发与资源

| 任务 | 入口 |
| --- | --- |
| 修改关卡和订单 | [关卡规则](src/rules.ts) · [解法分析](tools/challenge-analysis.mjs) · [通关路线](tests/routes.mjs) |
| 调整新手引导 | [步骤与触发条件](src/tutorial.ts) · [界面](src/tutorial-view.ts) · [引导测试](tests/tutorial.test.mjs) |
| 更新模型与贴图 | [原始资源](public/goods/) · [无损优化资源和校验清单](optimized/goods/) · [制作工具](tools/) |
| 调整构建和发布 | [Vite 配置](vite.config.ts) · [Web 资源打包](tools/web-assets.mjs) · [发行包校验](tools/package_web.py) |
| 查看设计依据 | [玩法分析](docs/gameplay-experience-and-design.md) · [难度实验](docs/challenge-design.md) · [加载性能](docs/web-startup.md) |

### 测试与打包

按[本地启动](#本地启动)安装依赖。生成 ZIP 还需要能在终端运行的 `python3`（3.8 及以上）。

```sh
npm test             # 运行自动化测试
npm run check:poses  # 重新计算并核对五关的商品朝向
npm run build        # 检查 TypeScript，构建到 dist/
npm run preview      # 在本机预览构建结果
npm run package:web  # 构建并打包为 build/before-opening-web.zip
```

修改关卡后，在 macOS 或 Linux 上运行 `CHALLENGE_SWEEP=1 npm test` 可额外覆盖 960 组挑战关回放。测试条件和解法边界见[关卡设计与验证](docs/challenge-design.md)。

试玩站由 [game-demos](https://github.com/whois94/game-demos/tree/main/before-opening) 单独托管。分发 Web 版时，将 `build/before-opening-web.zip` 解压到静态站点目录，使用 HTTP 或 HTTPS 访问。首次加载的下载量和限速测试见 [Web 首次加载复测](docs/web-startup.md)。

### 实现与资源维护

运行时使用 Three.js 0.180.0。Rapier 3D Compat 0.19.3 用于离线模拟，打包时通过 `npm run check:poses` 复核每个原始格的朝向。TypeScript 5.9.3、Vite 7.3.8 负责检查和构建。界面和声音使用原生 DOM、CSS 和 Web Audio。

- [rules.ts](src/rules.ts) 定义五关的商品排列、订单队列与车位。关卡数据从底行向上书写。`collectAt` 只检查指定车和指定列的同款商品。提示会考虑同款车分摊货物、推迟释放车位的情况。
- [piles.ts](src/piles.ts) 沿用种子坐标并读取[预先计算的朝向](src/rest-yaws.ts)，站立商品平底着地，后排的部分饮料和薯片横放。清行时 `advance()` 更新格子编号，第四关只移动清空的一侧，`tick()` 按模型轮廓调整离地高度，让商品保持原尺寸下移、回正。前两排始终直立，每件商品的横坐标保持不变。更换关卡布局后可通过模型测试检查横放位置是否有足够的回正空间。
- [intro.ts](src/intro.ts) 播放落货轨迹，按 [sorters.ts](src/sorters.ts) 的推杆进度将商品放回本关的实际位置和朝向。改动商品尺寸、行数或开局排布后，运行 `node --experimental-strip-types tools/bake-intro.mjs` 重新生成 [rest-yaws.ts](src/rest-yaws.ts) 和 [fall.bin](public/intro/fall.bin)，再运行测试和构建。普通试玩直接使用已有轨迹和[开场音效](public/audio/intro.wav)。音效以 WAV 成品提供，轨迹烘焙脚本不会重建音频。
- [belt.ts](src/belt.ts) 绘制单条横向传送带。[track.ts](src/track.ts) 同步车速和带速，安排新车从左侧入场。每辆车完全离开屏幕右边后，保留货物和订单从左侧再入场。[conveyor.ts](src/conveyor.ts) 根据每帧车身经过的实际商品中心坐标按时间顺序收货，排除商品下移尚未到位时的经过事件。
- [market.ts](src/market.ts)、[store.ts](src/store.ts)、[camera.ts](src/camera.ts) 负责五关卖场配色、随清行点亮的侧灯、不同商品的补货动作、射线选物与竖屏取景。[display.ts](src/display.ts) 负责货架和开店镜头，价签仅作装饰。[feedback.ts](src/feedback.ts) 记录同款选单、等货、接力和连满。
- [public/goods/](public/goods/) 包含 6 套预构建的 GLB 和 PNG。重做资产可运行 `uv run tools/goods.py`，需要 uv、Python 3.10+ 和 PATH 中的 Blender 5.x。仅重做牛奶可运行 `uv run tools/goods.py milk`。更新原始 GLB 或 PNG 后运行 `npm run bake:webp`，用 cwebp 无损编码并用 FFmpeg 校验逐像素一致。保留 [optimized/goods/](optimized/goods/) 下的衍生文件和校验清单。常规打包和试玩无需安装这两个工具或 Blender。
- [Web 资源打包](tools/web-assets.mjs) 把模型、订单图和开场轨迹各合为一个带内容哈希的文件。开场轨迹按 16 位整数差分后分字节存放，HTTP 可直接使用 gzip 压缩。[浏览器](src/web-assets.ts) 逐样本还原五关所有轨迹，选关时无需等待新的下载。HTML 解析时便开始预取三个文件和开场音效。更新发行包时，整个替换 `dist/` 的内容，确保 HTML 与版本化资源一致。
- [tests/](tests/) 包含关卡规则、提示、模型贴图、货架陈列与物理落点测试。第三方组件的许可声明见 [THIRD_PARTY_NOTICES.txt](public/THIRD_PARTY_NOTICES.txt)。
