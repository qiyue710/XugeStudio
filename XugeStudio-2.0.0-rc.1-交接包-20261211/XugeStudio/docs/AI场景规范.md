# 叙格动画工作室 · AI 场景规范（给普通 AI 的说明书）

> 用法：把这份说明书整段发给任意聊天 AI（不需要付费 API），再发你的分镜或讲稿，说“请按说明书输出场景 JSON”。把 AI 的回答粘贴到软件的“AI 场景导入”里检查、导入。本说明书由软件根据当前组件库自动生成（版本 2.0.0-rc.1）。

## 1. 你的任务与输出要求

你要把用户的分镜/讲稿，转写成一个**场景 JSON**，供“叙格动画工作室”直接生成知识科普动画。

- 只输出**一个** JSON 对象，放在 ```json 代码块里；JSON 内不能有注释、不能有多余逗号。
- 文字内容用中文。不确定的参数可以省略，软件会使用默认值。
- 只使用本说明书列出的组件类型、参数名和取值。软件导入时会逐项检查，并自动修正越界数值。
- 画面要准确表达科学原理或运行机制；不要编造数据。如果讲稿给了数据，就用讲稿的数据。
- 优先用内置能力（文字、卡片、图标、连线、图表、形状、三维模型）表达；需要用户自己准备的图片/视频，用占位方式写（见第 11 节）。

## 2. 画布、坐标与时间

- 画布固定 1920×1080，左上角为 (0,0)，向右 x 增大，向下 y 增大。
- 每个图层的 `x`、`y` 是它的**中心点**坐标，`w`、`h` 是宽和高（像素）。`rot` 为顺时针旋转角度。
- 安全区：重要内容放在 x 120～1800、y 90～990 之内；字幕区为画面底部 150 像素，避免放主要内容。
- 时间单位是秒。**每个镜头单独计时**：图层的 `start`/`end`、动画的 `at`、关键帧的时间，都从本镜头开头算起。
- `end` 为 0 表示持续到镜头结束。

## 3. 文件结构

```json
{
  "format": "xuge-studio", "schema": 2,
  "name": "项目名称",
  "fps": 24,
  "style": "深海蓝",
  "assets": {},
  "tracks": { "audio": [], "captions": [ { "start": 0.5, "end": 3.2, "text": "字幕文字" } ] },
  "shots": [ 镜头, 镜头, … ]
}
```

- `style`：整片风格，可选：`深海蓝`、`石墨`、`科技紫`、`森绿`、`晨光`、`纸白`、`深海蓝（旧版）`、`午夜青`、`暖砂`、`苍兰`。
- `captions`：字幕，时间为**全片时间**（从第一个镜头开头算）。可省略。

## 4. 镜头（shot）

```json
{
  "id": "s1", "name": "开场", "duration": 6,
  "background": { "type": "bgGradient", "props": {} },
  "camera": { "keys": { "zoom": [[0, 1], [6, 1.06]] } },
  "transition": { "type": "crossfade", "duration": 0.6 },
  "notes": "这一镜头的旁白文字（不会出现在画面上）",
  "layers": [ 图层, … ]
}
```

- `duration`：时长（秒），常用 3～8 秒。一个镜头讲清一件事。
- `background.type` 可选：`bgGradient`（渐变背景）、`bgGrid`（网格背景）、`bgStars`（星空背景）、`bgBlobs`（光斑背景）、`bgDots`（点阵背景）、`bgSolid`（纯色背景）、`bgImage`（图片背景）、`bgVideo`（视频背景）、`bgLegacy`（旧版背景）。省略则使用风格默认背景。
- `camera`：镜头运动。字段 `x`、`y`（平移，像素）、`zoom`（推拉，1 为原始）、`rot`（旋转角度）、`dof`（景深模糊 0～3）、`focus`（对焦深度）、`shake`（手持晃动 0～3）。用 `keys` 做动画，例如缓慢推近：`"keys": { "zoom": [[0, 1], [6, 1.06]] }`。
- `transition`：进入本镜头时的转场，`type` 可选：`cut`（切换）、`fade`（经底色过渡）、`fadeIn`（从底色淡入）、`crossfade`（叠化）、`wipe`（擦除）、`slide`（推移）、`zoom`（缩放穿越）、`blur`（模糊叠化）、`iris`（圆形展开）；`duration` 秒；擦除/推移可加 `"dir": "left|right|up|down"`。第一个镜头不需要转场。
- `notes`：写这一镜头的旁白，软件可据此自动生成字幕。

## 5. 图层（layer）通用字段

```json
{
  "id": "card1", "type": "card", "name": "银行卡",
  "x": 480, "y": 540, "w": 420, "h": 150,
  "rot": 0, "scale": 1, "opacity": 1,
  "z": 0, "fixed": false,
  "start": 0, "end": 0,
  "props": { 组件参数 },
  "anim": [ { "preset": "slideIn", "at": 0.3, "dir": "left" } ],
  "keys": { "x": [[1, 480], [3, 900, "inOut"]] },
  "fx": { "shadow": 0.5 }
}
```

- `id`：本镜头内唯一，用英文字母和数字。**连线、引线标注、遮罩、沿路径运动都通过 id 引用其他图层。**
- `type`：组件类型，见第 13 节组件目录。
- `z`：景深。0 为正常；正数更远（镜头移动时移动更慢）；负数为前景。做纵深感时，背景装饰用 1～3，前景用 -0.3。
- `fixed`: true 表示不随镜头运动（适合角标、标题条）。
- `fx`：效果。`shadow` 阴影 0～1，`glow` 发光 0～1（`glowColor` 发光色），`blur` 模糊像素，`tint` 着色强度 0～1（`tintColor`），`blend` 混合模式：normal / screen / multiply / overlay / lighter。
- `mask`：填另一个形状图层的 id，本图层只在该形状内显示（该形状自身不显示），`maskInvert: true` 反向。
- `follow`：沿路径运动，`{ "path": "路径图层id", "from": 1, "to": 4, "orient": true, "ease": "inOut", "loop": false }`。路径用 `path` 组件画出。
- 组合：`"type": "group"`，子图层放在 `children` 里，子图层的 x、y 相对于组合框左上角。组合上的入场动画可加 `"stagger": 0.15`，让子图层依次出场。

## 6. 动画预设（anim）

`anim` 是数组，每项：`{ "preset": "预设名", "at": 开始秒, "dur": 时长秒, "ease": "缓动", 其他选项 }`。`at`、`dur` 可省略（入场默认从图层出现时开始，退场默认在图层结束前完成）。

- 入场类：开始前图层不可见；退场类：结束后图层不可见；强调类只在时间段内起作用；循环类在时间段内持续（`dur` 为 0 表示到图层结束）。
- **“描绘 drawOn”** 是万能显现：文字逐字出现、线条/连线/路径逐段画出、图表生长、数字从起始值滚动到目标值、图标线条描出。

- **入场**：`fadeIn`（淡入，默认 0.6 秒）、`rise`（浮起，默认 0.7 秒；选项 dist=40）、`grow`（放大浮现，默认 0.7 秒；选项 from=0.85）、`slideIn`（滑入，默认 0.7 秒；选项 dir=left|right|up|down，dist=160）、`popIn`（弹出，默认 0.55 秒）、`zoomIn`（放大进入，默认 0.8 秒）、`blurIn`（模糊进入，默认 0.8 秒）、`drawOn`（描绘，默认 1.2 秒）、`typewriter`（打字，默认 1.5 秒）、`wipeIn`（擦除显现，默认 0.8 秒；选项 dir=left|right|up|down|center）、`flipIn`（翻转进入，默认 0.6 秒）、`dropIn`（落下，默认 0.9 秒；选项 dist=220）、`spinIn`（旋入，默认 0.8 秒）
- **强调**：`pulse`（脉冲，默认 0.6 秒；选项 amp=0.12）、`shake`（抖动，默认 0.5 秒；选项 amp=14）、`wiggle`（摆动，默认 0.8 秒；选项 amp=8）、`bounce`（跳动，默认 0.8 秒；选项 amp=30）、`flash`（发光闪烁，默认 0.8 秒）、`highlight`（高亮变色，默认 1 秒；选项 color=accent2）
- **循环**：`breathe`（呼吸；选项 amp=0.04，period=2.4）、`float`（漂浮；选项 amp=10，period=3）、`spin`（持续旋转；选项 period=6）、`blink`（闪烁；选项 period=1）
- **退场**：`fadeOut`（淡出，默认 0.5 秒）、`sink`（下沉消失，默认 0.6 秒）、`slideOut`（滑出，默认 0.6 秒；选项 dir=left|right|up|down，dist=160）、`popOut`（缩小消失，默认 0.45 秒）、`zoomOut`（放大消失，默认 0.6 秒）、`blurOut`（模糊消失，默认 0.6 秒）、`wipeOut`（擦除消失，默认 0.7 秒；选项 dir=left|right|up|down）

## 7. 关键帧（keys）

`keys` 是对象：属性名 → 关键帧数组，每个关键帧 `[时间, 数值, 缓动]`（缓动可省略，作用于从这一帧到下一帧的过程）。

- 可做关键帧的通用属性：`x`（水平位置）、`y`（垂直位置）、`w`（宽度）、`h`（高度）、`rot`（旋转）、`scale`（缩放）、`sx`（横向缩放）、`sy`（纵向缩放）、`opacity`（不透明度）、`z`（景深）、`reveal`（显现进度）、`blur`（模糊）、`glow`（发光）、`shadow`（阴影）、`tint`（着色强度）。
- 组件参数用 `props.参数名`，例如 `"props.to": [[0, 0], [2, 100]]`、`"props.color": [[0, "accent"], [2, "#ff5c7a"]]`。只有数值和颜色参数可以做关键帧。
- 缓动可选：`linear`（线性）、`in`（缓入）、`out`（缓出）、`inOut`（缓入缓出）、`smooth`（平滑）、`sineInOut`（正弦缓动）、`quintOut`（强缓出）、`expoOut`（急停）、`expoInOut`（急起急停）、`backOut`（回弹）、`backIn`（蓄力）、`backInOut`（蓄力回弹）、`elastic`（弹性）、`bounce`（弹跳）、`step`（阶跃）。

## 8. 颜色

所有颜色参数既可写 `#RRGGBB`，也可以写**风格色**（推荐，换风格时自动适配）：`bg`（背景）、`bg2`（背景2）、`panel`（面板）、`text`（正文）、`muted`（次要）、`accent`（主色）、`accent2`（辅色）、`accent3`（第三色）、`good`（正向）、`warn`（警示）、`bad`（负向）、`line`（线条）。也接受中文：主色、辅色、第三色、正文、次要、背景、面板、线条、正向、警示、负向。

## 9. 文字排版要点

- 文字组件 `text` 会在框内自动换行，放不下自动缩小；中文标点不会出现在行首。
- 行内强调：`**主色强调**`、`==辅色强调==`、`~~次要文字~~`。
- 字号参考：栏目小标签 26～30（粗体、主色、字距 0.08）；主标题 64～96（特粗 900）；正文 34～42；图注 22～26。

## 10. 设计建议（让画面专业）

- 每个镜头只讲一个要点，元素不超过 6～8 个，留出空白。
- 常用版式：左侧文字栏（框中心 x≈560、宽 800）+ 右侧图解（中心 x≈1350）；或居中标题；或三栏对比（中心 x≈420/960/1500）。
- 流程与系统：用 `card` 卡片节点 + `connector` 连线，连线可开 `packets` 数据包表现信息流/资金流。
- 数据：用 `counter` 数字滚动、`barChart`/`lineChart`/`pieChart`、`cellGrid` 方格阵列。
- 机制与结构：用 `model3d` 实时三维（拆解、剖切、外壳透视、部件高亮）、`path` 路径与 `follow` 沿路径运动、`callout` 引线标注。
- 动作节奏：元素依次入场，间隔 0.15～0.4 秒；先出标题，再出图解，最后出结论；镜头整体缓慢推近（zoom 1 → 1.05）增加电影感。
- 颜色用风格色；同一概念在全片保持同一颜色。

## 11. 素材（图片、视频、声音、三维模型）

- 素材需要用户在软件里导入后才能使用，你无法知道素材的内部名称。
- 需要用户自备图片/视频时：照常写 `image` / `video` 图层并把 `asset` 留空 `""`，在 `name` 里写清要放什么，如 `"name": "【待替换】海底光缆剖面照片"`。用户导入素材后在属性里选择即可。
- 内置三维模型：`"asset": "builtin:coupling.glb"`（联轴器，部件：socket、seal、spacer、collar）、`"asset": "builtin:cartridge.glb"`（滤芯，部件：inlet、pleats、outlet）。

## 12. 图标

`icon` 组件和 `card` 的图标参数使用内置图标库（约 2 万个，可商用开源图标），写法 `图库:名称`：

- `tb:` Tabler 线条图标（首选，风格统一），如 `tb:building-bank`、`tb:credit-card`、`tb:server`、`tb:world`、`tb:satellite`。
- `pi:` Phosphor 图标，名称后加 `-duotone` 为双色，如 `pi:bank-duotone`。
- `md:` Material 图标，如 `md:satellite-alt`。`fc:` 彩色扁平图标，如 `fc:money-transfer`。

常用概念对照（关键词 → 图标名）：

用户：tb:user pi:user-duotone；人：tb:user pi:user-duotone；个人：tb:user pi:user-duotone；用户群：tb:users pi:users-three-duotone；人群：tb:users pi:users-three-duotone；团队：tb:users pi:users-three-duotone；客户：tb:user-heart tb:shopping-bag；消费者：tb:user-heart tb:shopping-bag；商户：tb:building-store pi:storefront-duotone；商家：tb:building-store pi:storefront-duotone；店铺：tb:building-store pi:storefront-duotone；商店：tb:building-store pi:storefront-duotone；银行：tb:building-bank pi:bank-duotone；钱：tb:cash pi:money-duotone；货币：tb:cash pi:money-duotone；现金：tb:cash pi:money-duotone；银行卡：tb:credit-card pi:credit-card-duotone；信用卡：tb:credit-card pi:credit-card-duotone；刷卡：tb:credit-card pi:credit-card-duotone；支付卡：tb:credit-card pi:credit-card-duotone；钱包：tb:wallet pi:wallet-duotone；硬币：tb:coin pi:coins-duotone；金币：tb:coin pi:coins-duotone；人民币：tb:currency-yuan pi:currency-cny-duotone；元：tb:currency-yuan pi:currency-cny-duotone；美元：tb:currency-dollar pi:currency-dollar-duotone；收据：tb:receipt pi:receipt-duotone；账单：tb:receipt pi:receipt-duotone；发票：tb:receipt pi:receipt-duotone；转账：tb:transfer pi:arrows-left-right-duotone；汇款：tb:transfer pi:arrows-left-right-duotone；手机：tb:device-mobile pi:device-mobile-duotone；智能手机：tb:device-mobile pi:device-mobile-duotone；电脑：tb:device-laptop pi:laptop-duotone；笔记本：tb:device-laptop pi:laptop-duotone；台式机：tb:device-desktop pi:desktop-duotone；显示器：tb:device-desktop pi:desktop-duotone；平板：tb:device-tablet pi:device-tablet-duotone；服务器：tb:server tb:server-2；数据库：tb:database pi:database-duotone；云：tb:cloud pi:cloud-duotone；云端：tb:cloud pi:cloud-duotone；云服务：tb:cloud pi:cloud-duotone；网络：tb:world pi:globe-hemisphere-east-duotone；互联网：tb:world pi:globe-hemisphere-east-duotone；全球：tb:world pi:globe-hemisphere-east-duotone；路由器：tb:router md:router；无线：tb:wifi pi:wifi-high-duotone；Wi-Fi：tb:wifi pi:wifi-high-duotone；信号：tb:wifi pi:wifi-high-duotone；天线：tb:antenna pi:cell-tower-duotone；基站：tb:antenna pi:cell-tower-duotone；信号塔：tb:antenna pi:cell-tower-duotone；卫星：tb:satellite md:satellite-alt；GPS：tb:map-pin pi:map-pin-duotone；定位：tb:map-pin pi:map-pin-duotone；位置：tb:map-pin pi:map-pin-duotone；地点：tb:map-pin pi:map-pin-duotone；地图：tb:map pi:map-trifold-duotone；导航：tb:compass pi:compass-duotone；指南针：tb:compass pi:compass-duotone；雷达：tb:radar md:radar；芯片：tb:cpu pi:cpu-duotone；处理器：tb:cpu pi:cpu-duotone；CPU：tb:cpu pi:cpu-duotone；内存：tb:device-sd-card md:memory；硬盘：tb:device-floppy pi:hard-drive-duotone；磁盘：tb:device-floppy pi:hard-drive-duotone；存储：tb:device-floppy pi:hard-drive-duotone；文件：tb:file pi:file-duotone；文档：tb:file pi:file-duotone；文件夹：tb:folder pi:folder-duotone；删除：tb:trash pi:trash-duotone；垃圾桶：tb:trash pi:trash-duotone；回收站：tb:trash pi:trash-duotone；恢复：tb:restore pi:clock-counter-clockwise-duotone；还原：tb:restore pi:clock-counter-clockwise-duotone；锁：tb:lock pi:lock-duotone；加密：tb:lock pi:lock-duotone；安全：tb:lock pi:lock-duotone；解锁：tb:lock-open pi:lock-open-duotone；钥匙：tb:key pi:key-duotone；密钥：tb:key pi:key-duotone；盾牌：tb:shield-check pi:shield-check-duotone；防护：tb:shield-check pi:shield-check-duotone；警告：tb:alert-triangle pi:warning-duotone；注意：tb:alert-triangle pi:warning-duotone；错误：tb:circle-x pi:x-circle-duotone；失败：tb:circle-x pi:x-circle-duotone；成功：tb:circle-check pi:check-circle-duotone；正确：tb:circle-check pi:check-circle-duotone；完成：tb:circle-check pi:check-circle-duotone；问号：tb:help-circle pi:question-duotone；疑问：tb:help-circle pi:question-duotone；灯泡：tb:bulb pi:lightbulb-duotone；想法：tb:bulb pi:lightbulb-duotone；创意：tb:bulb pi:lightbulb-duotone；设置：tb:settings pi:gear-duotone；齿轮：tb:settings pi:gear-duotone；工具：tb:tool pi:wrench-duotone；扳手：tb:tool pi:wrench-duotone；代码：tb:code pi:code-duotone；编程：tb:code pi:code-duotone；软件：tb:apps pi:app-window-duotone；应用：tb:apps pi:app-window-duotone；程序：tb:apps pi:app-window-duotone；开源：tb:brand-open-source pi:git-branch-duotone；免费软件：tb:brand-open-source pi:git-branch-duotone；捐赠：tb:heart-handshake pi:hand-heart-duotone；赞助：tb:heart-handshake pi:hand-heart-duotone；广告：tb:ad pi:megaphone-duotone；订阅：tb:receipt-refund pi:repeat-duotone；会员：tb:crown pi:crown-duotone；高级版：tb:crown pi:crown-duotone；时钟：tb:clock pi:clock-duotone；时间：tb:clock pi:clock-duotone；日历：tb:calendar pi:calendar-duotone；日期：tb:calendar pi:calendar-duotone；沙漏：tb:hourglass pi:hourglass-duotone；等待：tb:hourglass pi:hourglass-duotone；计时器：tb:stopwatch pi:timer-duotone；秒表：tb:stopwatch pi:timer-duotone；历史：tb:history pi:clock-counter-clockwise-duotone；公交：tb:bus pi:bus-duotone；公交车：tb:bus pi:bus-duotone；巴士：tb:bus pi:bus-duotone；汽车：tb:car pi:car-duotone；车：tb:car pi:car-duotone；火车：tb:train pi:train-duotone；列车：tb:train pi:train-duotone；地铁：tb:train pi:train-duotone；飞机：tb:plane pi:airplane-duotone；航班：tb:plane pi:airplane-duotone；船：tb:ship pi:boat-duotone；轮船：tb:ship pi:boat-duotone；自行车：tb:bike pi:bicycle-duotone；卡车：tb:truck pi:truck-duotone；货车：tb:truck pi:truck-duotone；物流：tb:truck pi:truck-duotone；包裹：tb:package pi:package-duotone；快递：tb:package pi:package-duotone；箱子：tb:package pi:package-duotone；仓库：tb:building-warehouse pi:warehouse-duotone；工厂：tb:building-factory pi:factory-duotone；房子：tb:home pi:house-duotone；家：tb:home pi:house-duotone；住宅：tb:home pi:house-duotone；城市：tb:building-skyscraper pi:city-duotone；建筑：tb:building-skyscraper pi:city-duotone；学校：tb:school pi:graduation-cap-duotone；教育：tb:school pi:graduation-cap-duotone；医院：tb:building-hospital pi:first-aid-kit-duotone；医疗：tb:building-hospital pi:first-aid-kit-duotone；书：tb:book pi:book-open-duotone；书籍：tb:book pi:book-open-duotone；知识：tb:book pi:book-open-duotone；实验：tb:flask pi:flask-duotone；化学：tb:flask pi:flask-duotone；烧瓶：tb:flask pi:flask-duotone；显微镜：tb:microscope pi:microscope-duotone；原子：tb:atom pi:atom-duotone；物理：tb:atom pi:atom-duotone；磁铁：tb:magnet pi:magnet-duotone；磁场：tb:magnet pi:magnet-duotone；电：tb:bolt pi:lightning-duotone；闪电：tb:bolt pi:lightning-duotone；电力：tb:bolt pi:lightning-duotone；电池：tb:battery-3 pi:battery-high-duotone；插头：tb:plug pi:plug-duotone；电源：tb:plug pi:plug-duotone；光：tb:sun pi:sun-duotone；太阳：tb:sun pi:sun-duotone；阳光：tb:sun pi:sun-duotone；月亮：tb:moon pi:moon-duotone；夜晚：tb:moon pi:moon-duotone；温度：tb:temperature pi:thermometer-duotone；温度计：tb:temperature pi:thermometer-duotone；水：tb:droplet pi:drop-duotone；水滴：tb:droplet pi:drop-duotone；火：tb:flame pi:fire-duotone；火焰：tb:flame pi:fire-duotone；风：tb:wind pi:wind-duotone；雪：tb:snowflake pi:snowflake-duotone；冰：tb:snowflake pi:snowflake-duotone；云朵：tb:cloud pi:cloud-sun-duotone；天气：tb:cloud pi:cloud-sun-duotone；地球：tb:world pi:globe-duotone；世界：tb:world pi:globe-duotone；星星：tb:star pi:star-duotone；恒星：tb:star pi:star-duotone；行星：tb:planet pi:planet-duotone；宇宙：tb:planet pi:planet-duotone；太空：tb:planet pi:planet-duotone；火箭：tb:rocket pi:rocket-duotone；发射：tb:rocket pi:rocket-duotone；望远镜：tb:telescope pi:binoculars-duotone；波：tb:wave-sine pi:wave-sine-duotone；波形：tb:wave-sine pi:wave-sine-duotone；声波：tb:wave-sine pi:wave-sine-duotone；声音：tb:volume pi:speaker-high-duotone；音量：tb:volume pi:speaker-high-duotone；喇叭：tb:volume pi:speaker-high-duotone；麦克风：tb:microphone pi:microphone-duotone；录音：tb:microphone pi:microphone-duotone；耳机：tb:headphones pi:headphones-duotone；听：tb:headphones pi:headphones-duotone；音乐：tb:music pi:music-notes-duotone；眼睛：tb:eye pi:eye-duotone；看：tb:eye pi:eye-duotone；视觉：tb:eye pi:eye-duotone；耳朵：tb:ear pi:ear-duotone；相机：tb:camera pi:camera-duotone；照片：tb:camera pi:camera-duotone；拍摄：tb:camera pi:camera-duotone；视频：tb:video pi:video-camera-duotone；摄像：tb:video pi:video-camera-duotone；电视：tb:device-tv pi:television-duotone；屏幕：tb:device-tv pi:television-duotone；图片：tb:photo pi:image-duotone；图像：tb:photo pi:image-duotone

如果不确定某个图标是否存在，优先用上表中的名称；软件导入时会检查并提示。

## 13. 组件目录

每个参数写作：`参数名`（中文名，类型，默认值，范围或可选值）。“可动画”表示可以用 `props.参数名` 打关键帧。

### 文字
#### `text` 文字（也写作：标题、正文、title、label）
标题、正文与说明文字。支持自动换行、自动缩放和行内强调：**主色**、==辅色==、~~次要~~。 默认尺寸 1000×160。
- `text`（文字内容，多行文字，默认 在这里输入文字）
- `size`（字号，数值，默认 64，8～400，可动画）
- `weight`（字重，选项，默认 700，可选 400（常规） / 500（中等） / 700（粗体） / 900（特粗））
- `family`（字体，选项，默认 sans，可选 sans（黑体（思源黑体）） / serif（宋体（思源宋体）））
- `color`（颜色，颜色，默认 text，可动画）
- `align`（水平对齐，选项，默认 left，可选 left（左） / center（中） / right（右））
- `valign`（垂直对齐，选项，默认 middle，可选 top（上） / middle（中） / bottom（下））
- `lineHeight`（行高，数值，默认 1.35，0.8～3，可动画）
- `letterSpacing`（字距，数值，默认 0，-0.2～1，可动画）
- `autoFit`（放不下时自动缩小，开关，默认 true）
- `markColor`（强调色（**），颜色，默认 accent，可动画）
- `markColor2`（强调色（==），颜色，默认 accent2，可动画）
- `markStyle`（强调样式，选项，默认 color，可选 color（变色） / marker（荧光笔） / underline（下划线））
- `revealMode`（显现方式，选项，默认 chars，可选 chars（逐字浮现） / typewriter（打字） / lines（逐行升起） / words（逐词） / fade（整体淡入））
- `box`（底框，选项，默认 none，可选 none（无） / pill（胶囊） / card（卡片） / bar（左侧竖条））
- `boxColor`（底框颜色，颜色，默认 panel，可动画）
- `boxOpacity`（底框不透明度，数值，默认 0.85，0～1，可动画）
- `stroke`（描边宽度，数值，默认 0，0～30，可动画）
- `strokeColor`（描边颜色，颜色，默认 bg，可动画）
- `rule`（标题引导短线，开关，默认 false）
- `ruleColor`（短线颜色（空=同文字），颜色，默认 空，可动画）

#### `counter` 数字滚动（也写作：数字、计数器）
数值从“起始值”滚动到“目标值”。配合“描绘”动画即可计数；也可对目标值打关键帧。 默认尺寸 600×220。
- `from`（起始值，数值，默认 0，-1000000000000～1000000000000，可动画）
- `to`（目标值，数值，默认 100，-1000000000000～1000000000000，可动画）
- `decimals`（小数位，整数，默认 0，0～6，可动画）
- `prefix`（前缀，文字，默认 空）
- `suffix`（后缀，文字，默认 %）
- `thousands`（千位分隔，开关，默认 true）
- `size`（字号，数值，默认 160，10～600，可动画）
- `weight`（字重，选项，默认 900，可选 400（常规） / 500（中等） / 700（粗体） / 900（特粗））
- `color`（颜色，颜色，默认 accent，可动画）
- `suffixScale`（前后缀相对大小，数值，默认 0.5，0.2～1.5，可动画）
- `align`（对齐，选项，默认 left，可选 left（左） / center（中） / right（右））

### 基础图形
#### `rect` 矩形（也写作：圆角矩形、方块、面板）
矩形与圆角矩形，可做面板、色块、底框。 默认尺寸 420×260。
- `radius`（圆角，数值，默认 24，0～2000，可动画）
- `fill`（填充色，颜色，默认 panel，可动画）
- `fillType`（填充方式，选项，默认 solid，可选 solid（纯色） / linear（线性渐变） / radial（径向渐变） / none（无填充））
- `fill2`（渐变第二色，颜色，默认 accent3，可动画）
- `gradAngle`（渐变角度，数值，默认 90，-180～180，可动画）
- `fillOpacity`（填充不透明度，数值，默认 1，0～1，可动画）
- `stroke`（描边色，颜色，默认 none，可动画）
- `strokeWidth`（描边宽度，数值，默认 0，0～80，可动画）
- `dash`（虚线，开关，默认 false）
- `flow`（虚线流动速度，数值，默认 0，-20～20，可动画）

#### `ellipse` 圆形（也写作：圆、椭圆）
圆与椭圆。 默认尺寸 260×260。
- `fill`（填充色，颜色，默认 accent，可动画）
- `fillType`（填充方式，选项，默认 solid，可选 solid（纯色） / linear（线性渐变） / radial（径向渐变） / none（无填充））
- `fill2`（渐变第二色，颜色，默认 accent3，可动画）
- `gradAngle`（渐变角度，数值，默认 90，-180～180，可动画）
- `fillOpacity`（填充不透明度，数值，默认 1，0～1，可动画）
- `stroke`（描边色，颜色，默认 none，可动画）
- `strokeWidth`（描边宽度，数值，默认 0，0～80，可动画）
- `dash`（虚线，开关，默认 false）
- `flow`（虚线流动速度，数值，默认 0，-20～20，可动画）

#### `polygon` 多边形（也写作：星形、六边形、三角形）
正多边形与星形（三角形、六边形、五角星等）。 默认尺寸 260×260。
- `sides`（边数，整数，默认 6，3～64，可动画）
- `star`（星形，开关，默认 false）
- `inner`（星形内径，数值，默认 0.5，0.05～1，可动画）
- `angle`（起始角度，数值，默认 0，-180～180，可动画）
- `fill`（填充色，颜色，默认 accent，可动画）
- `fillType`（填充方式，选项，默认 solid，可选 solid（纯色） / linear（线性渐变） / radial（径向渐变） / none（无填充））
- `fill2`（渐变第二色，颜色，默认 accent3，可动画）
- `gradAngle`（渐变角度，数值，默认 90，-180～180，可动画）
- `fillOpacity`（填充不透明度，数值，默认 1，0～1，可动画）
- `stroke`（描边色，颜色，默认 none，可动画）
- `strokeWidth`（描边宽度，数值，默认 0，0～80，可动画）
- `dash`（虚线，开关，默认 false）
- `flow`（虚线流动速度，数值，默认 0，-20～20，可动画）

#### `line` 直线（也写作：线条、箭头线）
从框的左端画到右端的直线，可加箭头、虚线与流动效果。旋转图层即可改变方向。 默认尺寸 500×40。
- `color`（颜色，颜色，默认 accent，可动画）
- `width`（线宽，数值，默认 5，0.5～80，可动画）
- `arrowStart`（起点样式，选项，默认 none，可选 none（无） / arrow（实心箭头） / open（开口箭头） / dot（圆点） / bar（短横））
- `arrowEnd`（终点样式，选项，默认 arrow，可选 none（无） / arrow（实心箭头） / open（开口箭头） / dot（圆点） / bar（短横））
- `arrowSize`（箭头大小，数值，默认 26，4～200，可动画）
- `dash`（虚线，开关，默认 false）
- `flow`（流动速度，数值，默认 0，-20～20，可动画）

#### `arrow` 粗箭头（也写作：大箭头、方向箭头）
实心粗箭头，常用于表示流向、因果与步骤推进。 默认尺寸 420×180。
- `head`（箭头头部比例，数值，默认 0.38，0.1～0.9，可动画）
- `shaft`（箭身粗细，数值，默认 0.46，0.1～1，可动画）
- `double`（双向，开关，默认 false）
- `radius`（圆角，数值，默认 6，0～60，可动画）
- `fill`（填充色，颜色，默认 accent，可动画）
- `fillType`（填充方式，选项，默认 solid，可选 solid（纯色） / linear（线性渐变） / radial（径向渐变） / none（无填充））
- `fill2`（渐变第二色，颜色，默认 accent3，可动画）
- `gradAngle`（渐变角度，数值，默认 90，-180～180，可动画）
- `fillOpacity`（填充不透明度，数值，默认 1，0～1，可动画）
- `stroke`（描边色，颜色，默认 none，可动画）
- `strokeWidth`（描边宽度，数值，默认 0，0～80，可动画）
- `dash`（虚线，开关，默认 false）
- `flow`（虚线流动速度，数值，默认 0，-20～20，可动画）

#### `arc` 圆弧/进度环（也写作：进度环、圆环、扇形）
圆弧、圆环与进度环。“显现进度”或对“结束角”打关键帧即可做环形进度动画。 默认尺寸 300×300。
- `start`（起始角，数值，默认 -90，-720～720，可动画）
- `end`（结束角，数值，默认 270，-720～720，可动画）
- `thickness`（环宽（0 为扇形），数值，默认 0.16，0～1，可动画）
- `color`（颜色，颜色，默认 accent，可动画）
- `track`（底环颜色，颜色，默认 line，可动画）
- `trackOpacity`（底环不透明度，数值，默认 0.5，0～1，可动画）
- `round`（圆头，开关，默认 true）
- `label`（中心文字，文字，默认 空）
- `labelSize`（中心字号，数值，默认 64，8～300，可动画）

#### `path` 路径/轨迹（也写作：轨迹、曲线、路线）
自由曲线或折线，可描绘、流动、带光点，也可作为其他图层“沿路径运动”的轨道。控制点使用框内 0–1 坐标。 默认尺寸 800×360。
- `points`（控制点，控制点[[x,y],…]（0～1），默认 [[0,0.8],[0.33,0.2],[0.66,0.7],[1,0.25]]）
- `smooth`（平滑曲线，开关，默认 true）
- `closed`（闭合，开关，默认 false）
- `d`（SVG 路径（可选，优先），文字，默认 空）
- `stroke`（线条颜色，颜色，默认 accent，可动画）
- `strokeWidth`（线宽，数值，默认 6，0～80，可动画）
- `trackOpacity`（底轨不透明度，数值，默认 0.18，0～1，可动画）
- `fill`（填充色（闭合时），颜色，默认 none，可动画）
- `fillOpacity`（填充不透明度，数值，默认 0.25，0～1，可动画）
- `dash`（虚线，开关，默认 false）
- `flow`（虚线流动速度，数值，默认 0，-20～20，可动画）
- `arrowEnd`（终点样式，选项，默认 none，可选 none（无） / arrow（实心箭头） / open（开口箭头） / dot（圆点） / bar（短横））
- `arrowSize`（箭头大小，数值，默认 26，4～200，可动画）
- `pulses`（光点数量，整数，默认 0，0～40，可动画）
- `pulseSpeed`（光点速度（圈/秒），数值，默认 0.25，-5～5，可动画）
- `pulseSize`（光点大小，数值，默认 8，1～60，可动画）
- `pulseColor`（光点颜色，颜色，默认 accent2，可动画）

#### `bracket` 括号（也写作：大括号、花括号）
大括号/方括号，用于把多项归为一组或标注范围。默认竖向开口朝左，旋转可改方向。 默认尺寸 80×400。
- `style`（样式，选项，默认 curly，可选 curly（花括号） / square（方括号））
- `color`（颜色，颜色，默认 muted，可动画）
- `width`（线宽，数值，默认 4，0.5～40，可动画）

### 数据图表
#### `cellGrid` 方格阵列（也写作：华夫饼图、方格、存储块、格子）
行列方格。可按“数量”自动涂色（百分比/华夫饼图），或按编号区间指定颜色（如磁盘数据块、座位、像素）。编号从 0 开始，按行排列。 默认尺寸 640×400。
- `rows`（行数，整数，默认 10，1～100，可动画）
- `cols`（列数，整数，默认 16，1～100，可动画）
- `gap`（间隙比例，数值，默认 0.18，0～0.8，可动画）
- `radius`（圆角比例，数值，默认 0.18，0～0.5，可动画）
- `shape`（形状，选项，默认 square，可选 square（方块） / circle（圆点））
- `base`（底色，颜色，默认 line，可动画）
- `baseOpacity`（底色不透明度，数值，默认 0.55，0～1，可动画）
- `value`（自动涂色数量，数值，默认 0，0～10000，可动画）
- `valueColor`（涂色颜色，颜色，默认 accent，可动画）
- `cells`（指定颜色（编号区间, 颜色），表格[[…],…]，默认 []，每行：编号如 0-15,20、颜色）
- `order`（显现顺序，选项，默认 row，可选 row（逐行） / col（逐列） / random（随机） / center（由中心））
- `labels`（格内编号，开关，默认 false）

#### `barChart` 柱状图（也写作：条形图、柱形图、数量图表）
柱状/条形图。数据为“名称, 数值, 颜色(可选)”表格。出场时柱子依次生长、数值滚动；“高亮第几项”可打关键帧做强调。 默认尺寸 900×520。
- `data`（数据，表格[[…],…]，默认 [["甲",72],["乙",48],["丙",31]]，每行：名称、数值、颜色(可选)）
- `orientation`（方向，选项，默认 vertical，可选 vertical（竖向柱） / horizontal（横向条））
- `max`（固定最大值（0 自动），数值，默认 0，0～1000000000000000，可动画）
- `unit`（单位，文字，默认 空）
- `decimals`（小数位，整数，默认 0，0～6，可动画）
- `colorMode`（配色，选项，默认 single，可选 single（统一主色） / palette（依次换色））
- `color`（主色，颜色，默认 accent，可动画）
- `highlight`（高亮第几项（0 无），数值，默认 0，0～100，可动画）
- `highlightColor`（高亮色，颜色，默认 accent2，可动画）
- `showValues`（显示数值，开关，默认 true）
- `grid`（网格线，开关，默认 true）
- `labelSize`（标签字号，数值，默认 26，8～100，可动画）
- `radius`（柱子圆角，数值，默认 8，0～60，可动画）
- `barWidth`（柱宽比例，数值，默认 0.62，0.1～1，可动画）

#### `lineChart` 折线图（也写作：趋势图、曲线图）
折线/面积图，可多条系列。数据每行为“横轴标签, 系列1数值, 系列2数值…”。出场时从左到右描出。 默认尺寸 1000×520。
- `data`（数据（标签, 数值…），表格[[…],…]，默认 [["1月",12,8],["2月",18,11],["3月",15,16],["4月",26,19],["5月",31,22]]，每行：横轴、系列1、系列2）
- `names`（系列名称（每行一个），文字列表，默认 ["系列一","系列二"]）
- `min`（纵轴最小值，数值，默认 0，-1000000000000000～1000000000000000，可动画）
- `max`（纵轴最大值（0 自动），数值，默认 0，0～1000000000000000，可动画）
- `unit`（单位，文字，默认 空）
- `smooth`（平滑，开关，默认 true）
- `area`（面积填充，开关，默认 true）
- `points`（数据点，开关，默认 true）
- `endLabel`（末端数值，开关，默认 true）
- `legend`（图例，开关，默认 true）
- `labelSize`（标签字号，数值，默认 24，8～80，可动画）
- `width`（线宽，数值，默认 5，1～20，可动画）

#### `pieChart` 饼图/环形图（也写作：饼图、环形图、占比图）
占比图。数据为“名称, 数值, 颜色(可选)”。出场时扇区依次扫出；可高亮某一项并外移。 默认尺寸 620×520。
- `data`（数据，表格[[…],…]，默认 [["长间隔",80],["短间隔",20]]，每行：名称、数值、颜色(可选)）
- `donut`（中空比例，数值，默认 0.58，0～0.92，可动画）
- `start`（起始角，数值，默认 -90，-360～360，可动画）
- `labels`（标签，选项，默认 outside，可选 outside（外侧标注） / legend（右侧图例） / none（无））
- `percent`（显示百分比，开关，默认 true）
- `highlight`（高亮第几项（0 无），数值，默认 0，0～100，可动画）
- `center`（中心文字，文字，默认 空）
- `labelSize`（标签字号，数值，默认 26，8～80，可动画）
- `gap`（扇区间隙，数值，默认 3，0～20，可动画）

#### `timeline` 时间轴（也写作：时间线、历程、年表）
历史演变、发展历程。事件为“时间, 标题, 说明(可选)”。主线先画出，事件依次出现；“当前事件”可打关键帧推进。 默认尺寸 1500×360。
- `events`（事件，表格[[…],…]，默认 [["1969","阿帕网","四个节点"],["1983","TCP/IP","统一协议"],["1991","万维网","网页诞生"],["2007","智能手机","移动互联"]]，每行：时间、标题、说明）
- `active`（当前事件（0 无），数值，默认 0，0～100，可动画）
- `color`（主色，颜色，默认 accent，可动画）
- `size`（字号，数值，默认 28，8～80，可动画）
- `alternate`（上下交错，开关，默认 true）

#### `numberLine` 数轴/刻度尺（也写作：数轴、刻度、标尺）
带刻度的数轴，可放标记点和一个可动的指针（“指针数值”可打关键帧）。适合比例、温度、长度、概率等。 默认尺寸 1200×200。
- `min`（最小值，数值，默认 0，-1000000000000～1000000000000，可动画）
- `max`（最大值，数值，默认 10，-1000000000000～1000000000000，可动画）
- `step`（刻度间隔，数值，默认 1，0～1000000000000，可动画）
- `labelEvery`（每几格标数字，整数，默认 1，1～1000，可动画）
- `unit`（单位，文字，默认 空）
- `markers`（标记（数值, 文字, 颜色），表格[[…],…]，默认 []，每行：数值、文字、颜色）
- `ranges`（区段（起, 止, 颜色），表格[[…],…]，默认 []，每行：起、止、颜色）
- `pointer`（指针数值（空则不显示），数值，默认 无，-1000000000000～1000000000000，可动画）
- `size`（字号，数值，默认 24，8～80，可动画）
- `color`（主色，颜色，默认 accent，可动画）

#### `table` 表格（也写作：数据表、对比表）
数据/对比表格，首行可作表头。逐行出现，可高亮某一行或某一列（可打关键帧）。 默认尺寸 1000×420。
- `rows`（单元格（每行一组），单元格[[…],…]，默认 [["方案","速度","成本"],["A","快","高"],["B","中","低"]]）
- `header`（首行为表头，开关，默认 true）
- `size`（字号，数值，默认 28，8～80，可动画）
- `highlightRow`（高亮第几行（0 无），数值，默认 0，0～200，可动画）
- `highlightCol`（高亮第几列（0 无），数值，默认 0，0～50，可动画）
- `color`（强调色，颜色，默认 accent，可动画）
- `stripe`（隔行底色，开关，默认 true）

#### `plot` 函数曲线（也写作：函数图像、坐标系、曲线）
在坐标系中画出数学函数 y=f(x,t)，t 默认为镜头时间，可做动态曲线（如行波 sin(2*pi*(x-t))）。只支持数学表达式，安全不执行代码。 默认尺寸 1000×600。
- `funcs`（函数（表达式, 颜色, 名称），表格[[…],…]，默认 [["sin(x - t)","accent","sin"],["0.5*cos(2*x)","accent2",""]]，每行：y =、颜色、名称）
- `xMin`（x 最小，数值，默认 -6.3，-1000000～1000000，可动画）
- `xMax`（x 最大，数值，默认 6.3，-1000000～1000000，可动画）
- `yMin`（y 最小，数值，默认 -1.5，-1000000～1000000，可动画）
- `yMax`（y 最大，数值，默认 1.5，-1000000～1000000，可动画）
- `param`（参数 t（空则用时间），数值，默认 无，-1000000～1000000，可动画）
- `speed`（时间倍速，数值，默认 1，-100～100，可动画）
- `grid`（网格，开关，默认 true）
- `axes`（坐标轴，开关，默认 true）
- `width`（线宽，数值，默认 5，0.5～20，可动画）
- `labels`（刻度数字，开关，默认 true）
- `size`（字号，数值，默认 20，8～60，可动画）

#### `bars` 数量图（旧版样式）（也写作：数量图）
1.0 版的横向数量图，保留用于旧工程。 默认尺寸 850×400。
- `values`（名称与数值，表格[[…],…]，默认 [["甲",72],["乙",48],["丙",31]]，每行：名称、数值）
- `unit`（单位，文字，默认 空）
- `cap`（固定量程（0 自动），数值，默认 0，0～1000000000000，可动画）
- `color`（颜色，颜色，默认 accent，可动画）
- `glow`（光晕，数值，默认 0.24，0～1，可动画）

### 素材
#### `image` 图片（也写作：图像、照片、ComfyUI图片）
导入的位图（PNG/JPG/WebP），包括 ComfyUI 生成的图片。 默认尺寸 640×400。
- `asset`（图片素材，素材，默认 空，图片）
- `fit`（适配方式，选项，默认 contain，可选 contain（完整显示） / cover（铺满裁切） / stretch（拉伸））
- `focusX`（裁切焦点（横），数值，默认 0.5，0～1，可动画）
- `focusY`（裁切焦点（纵），数值，默认 0.5，0～1，可动画）
- `radius`（圆角，数值，默认 0，0～1000，可动画）
- `border`（边框，开关，默认 false）
- `borderColor`（边框颜色，颜色，默认 text，可动画）
- `borderWidth`（边框宽度，数值，默认 3，0.5～40，可动画）

#### `svg` 矢量图（也写作：SVG、矢量素材）
导入的 SVG 矢量图，按输出分辨率清晰绘制；可整体改色（适合单色图标与插画剪影）。 默认尺寸 500×500。
- `asset`（矢量素材，素材，默认 空，图片）
- `tint`（整体改色，开关，默认 false）
- `color`（改色颜色，颜色，默认 accent，可动画）
- `fit`（适配方式，选项，默认 contain，可选 contain（完整显示） / cover（铺满裁切） / stretch（拉伸））

#### `icon` 图标（也写作：符号、图示）
内置约 2 万个开源图标（可中文搜索）。可改颜色、加圆形/圆角底座。图标名写法如 tb:building-bank、pi:bank-duotone、fc:money-transfer、md:satellite-alt。 默认尺寸 200×200。
- `icon`（图标，图标名，默认 tb:star）
- `color`（颜色，颜色，默认 accent，可动画）
- `color2`（双色图标第二色，颜色，默认 空，可动画）
- `strokeScale`（线条粗细倍数，数值，默认 1，0.2～4，可动画）
- `recolor`（彩色图标也改色，开关，默认 false）
- `badge`（底座，选项，默认 none，可选 none（无） / circle（圆形） / rounded（圆角方形） / ring（圆环））
- `badgeColor`（底座颜色，颜色，默认 panel，可动画）
- `badgeOpacity`（底座不透明度，数值，默认 1，0～1，可动画）
- `padding`（内边距，数值，默认 0.22，0～0.45，可动画）

#### `video` 视频（也写作：视频片段、ComfyUI视频）
导入的视频片段（含 ComfyUI 生成的视频），逐帧精确对位。可裁切起点、变速、循环。声音默认静音，可在属性中开启。 默认尺寸 960×540。
- `asset`（视频素材，素材，默认 空，视频）
- `trim`（从素材第几秒开始，数值，默认 0，0～36000，可动画）
- `speed`（播放速度，数值，默认 1，0.05～8，可动画）
- `loop`（循环，开关，默认 true）
- `audio`（使用视频原声，开关，默认 false）
- `volume`（原声音量，数值，默认 1，0～2，可动画）
- `fit`（适配方式，选项，默认 contain，可选 contain（完整显示） / cover（铺满裁切） / stretch（拉伸））
- `focusX`（裁切焦点（横），数值，默认 0.5，0～1，可动画）
- `focusY`（裁切焦点（纵），数值，默认 0.5，0～1，可动画）
- `radius`（圆角，数值，默认 0，0～1000，可动画）
- `border`（边框，开关，默认 false）
- `borderColor`（边框颜色，颜色，默认 text，可动画）
- `borderWidth`（边框宽度，数值，默认 3，0.5～40，可动画）

#### `waveform` 音频波形（也写作：音频示波、示波、声波）
把声音素材画成波形：滚动示波、整段包络或柱状频谱感。用于声音、振动类解释。 默认尺寸 1100×320。
- `asset`（声音素材，素材，默认 空，声音）
- `mode`（绘制方式，选项，默认 scroll，可选 scroll（滚动示波） / envelope（整段包络） / bars（柱状））
- `window`（显示范围/秒，数值，默认 0.4，0.005～600，可动画）
- `offset`（素材起点/秒，数值，默认 0，0～36000，可动画）
- `gain`（显示增益，数值，默认 1.8，0.05～20，可动画）
- `color`（颜色，颜色，默认 accent，可动画）
- `fillOpacity`（填充不透明度，数值，默认 0.55，0～1，可动画）
- `grid`（基线与刻度，开关，默认 true）
- `playhead`（播放指针，开关，默认 true）
- `sync`（跟随时间滚动，开关，默认 true）

### 结构
#### `group` 组合（也写作：编组、组）
把多个图层组合成一个整体移动、缩放、做动画。组合上的动画预设可设置“交错间隔”，让子元素依次出场。 默认尺寸 600×400。
（无参数）

### 图解
#### `connector` 连线（也写作：箭头连线、流向、信息流、资金流、连接线）
连接两个图层（按 ID）或两个坐标点的连线，自动贴边、跟随移动。可曲线/直角/弧线，可流动虚线和“数据包”光点，表现信息流、资金流、信号传输。 默认尺寸 10×10。
- `from`（起点（图层ID 或 [x,y]），图层id 或 [x,y]，默认 空）
- `to`（终点（图层ID 或 [x,y]），图层id 或 [x,y]，默认 空）
- `fromSide`（起点贴边，选项，默认 auto，可选 auto（自动） / left（左） / right（右） / top（上） / bottom（下） / center（中心））
- `toSide`（终点贴边，选项，默认 auto，可选 auto（自动） / left（左） / right（右） / top（上） / bottom（下） / center（中心））
- `route`（走线，选项，默认 curve，可选 curve（曲线） / straight（直线） / elbow（直角折线） / arc（弧线））
- `curvature`（弯曲程度，数值，默认 0.45，-1.5～1.5，可动画）
- `gap`（与图层间距，数值，默认 12，-100～200，可动画）
- `color`（颜色，颜色，默认 accent，可动画）
- `width`（线宽，数值，默认 4，0.5～40，可动画）
- `dash`（虚线，开关，默认 false）
- `flow`（虚线流动速度，数值，默认 1.5，-20～20，可动画）
- `arrowStart`（起点样式，选项，默认 none，可选 none（无） / arrow（实心箭头） / open（开口箭头） / dot（圆点） / bar（短横））
- `arrowEnd`（终点样式，选项，默认 arrow，可选 none（无） / arrow（实心箭头） / open（开口箭头） / dot（圆点） / bar（短横））
- `arrowSize`（箭头大小，数值，默认 22，4～120，可动画）
- `packets`（数据包数量，整数，默认 0，0～30，可动画）
- `packetSpeed`（数据包速度（趟/秒），数值，默认 0.5，-5～5，可动画）
- `packetSize`（数据包大小，数值，默认 9，2～80，可动画）
- `packetColor`（数据包颜色，颜色，默认 accent2，可动画）
- `packetIcon`（数据包图标（可选），图标名，默认 空）
- `label`（线上文字，文字，默认 空）
- `labelSize`（文字字号，数值，默认 26，8～120，可动画）
- `labelPos`（文字位置，数值，默认 0.5，0～1，可动画）

#### `card` 卡片节点（也写作：节点、流程节点、信息卡）
圆角卡片：图标 + 标题 + 说明，可选强调色条。流程图、系统结构、对比说明的基本单元，可被“连线”连接。 默认尺寸 420×150。
- `title`（标题，文字，默认 标题）
- `subtitle`（说明，多行文字，默认 空）
- `icon`（图标，图标名，默认 空）
- `layout`（排列，选项，默认 row，可选 row（图标在左） / column（图标在上））
- `iconColor`（图标颜色，颜色，默认 accent，可动画）
- `iconBadge`（图标底座，开关，默认 true）
- `fill`（卡片颜色，颜色，默认 panel，可动画）
- `fillOpacity`（卡片不透明度，数值，默认 0.92，0～1，可动画）
- `border`（边框颜色，颜色，默认 line，可动画）
- `borderWidth`（边框宽度，数值，默认 1.5，0～20，可动画）
- `radius`（圆角，数值，默认 22，0～200，可动画）
- `accentBar`（强调色条，选项，默认 none，可选 none（无） / left（左侧） / top（顶部））
- `accent`（强调色，颜色，默认 accent，可动画）
- `titleSize`（标题字号，数值，默认 40，8～200，可动画）
- `subSize`（说明字号，数值，默认 27，8～120，可动画）
- `titleColor`（标题颜色，颜色，默认 text，可动画）
- `subColor`（说明颜色，颜色，默认 muted，可动画）
- `align`（文字对齐，选项，默认 left，可选 left（左） / center（中））

#### `callout` 引线标注（也写作：标注、注释、指示线）
一段说明文字，带一条指向目标的引线和端点圆点。目标可以是另一个图层（ID）或相对本框的偏移点。出场时圆点→引线→文字依次出现。 默认尺寸 360×90。
- `text`（文字，多行文字，默认 标注说明）
- `size`（字号，数值，默认 30，8～160，可动画）
- `target`（指向图层 ID（可选），图层id 或 [x,y]，默认 空）
- `tx`（目标点 X（相对本框），数值，默认 -160，-4000～4000，可动画）
- `ty`（目标点 Y（相对本框），数值，默认 120，-4000～4000，可动画）
- `elbow`（折线引线，开关，默认 true）
- `color`（引线颜色，颜色，默认 accent，可动画）
- `textColor`（文字颜色，颜色，默认 text，可动画）
- `width`（引线宽度，数值，默认 2.5，0.5～20，可动画）
- `dot`（端点圆点，开关，默认 true）
- `align`（文字对齐，选项，默认 left，可选 left（左） / right（右） / center（中））

#### `steps` 步骤列表（也写作：步骤、流程步骤、要点列表）
编号步骤或要点列表，可依次出现，并用“当前步骤”高亮讲到哪一步（可打关键帧）。 默认尺寸 760×480。
- `items`（条目（每行一条），文字列表，默认 ["第一步","第二步","第三步"]）
- `direction`（方向，选项，默认 vertical，可选 vertical（竖排） / horizontal（横排））
- `marker`（序号样式，选项，默认 number，可选 number（数字） / dot（圆点） / check（对勾） / none（无））
- `active`（当前步骤（0 不高亮），数值，默认 0，0～100，可动画）
- `size`（字号，数值，默认 36，8～120，可动画）
- `color`（强调色，颜色，默认 accent，可动画）
- `textColor`（文字颜色，颜色，默认 text，可动画）
- `dimInactive`（非当前项变暗，开关，默认 true）
- `connect`（序号连线，开关，默认 true）

#### `badge` 徽章（也写作：数字徽章、序号）
圆形或圆角方形徽章，中间是数字或短文字。常用于步骤序号、标注编号、数量提示。（扩展组件示例） 默认尺寸 120×120。
- `text`（文字，文字，默认 1）
- `shape`（形状，选项，默认 circle，可选 circle（圆形） / rounded（圆角方形））
- `fill`（底色，颜色，默认 accent，可动画）
- `color`（文字颜色，颜色，默认 bg，可动画）
- `ring`（外环，开关，默认 true）

### 科学机制
#### `wave` 波形曲线（也写作：波形、正弦波、波动）
可调周期、振幅、相位、谐波与包络的波形，可叠加第二列波演示干涉与拍频。“时间周期”控制波的移动。 默认尺寸 1100×420。
- `cycles`（空间周期，数值，默认 2.5，0.15～40，可动画）
- `gain`（振幅，数值，默认 0.68，0～1，可动画）
- `speed`（时间周期，数值，默认 1.8，-30～30，可动画）
- `harmonic`（二次谐波，数值，默认 0.2，0～1，可动画）
- `phase`（相位（度），数值，默认 0，-360～360，可动画）
- `stroke`（线宽，数值，默认 4，1～30，可动画）
- `envelope`（包络，选项，默认 平直，可选 平直 / 脉冲）
- `grid`（参考网格，开关，默认 true）
- `color`（颜色，颜色，默认 accent，可动画）
- `dot`（移动光点，开关，默认 true）
- `second`（叠加第二列波，开关，默认 false）
- `cycles2`（第二列空间周期，数值，默认 2.7，0.15～40，可动画）
- `speed2`（第二列时间周期，数值，默认 1.8，-30～30，可动画）
- `parts`（同时显示两列分量，开关，默认 true）
- `glow`（光晕，数值，默认 0.24，0～1，可动画）

#### `orbit` 轨道（也写作：公转、行星轨道、卫星轨道）
中心体与多个轨道体的倾斜投影公转（行星、卫星、电子壳层示意）。轨道体为“名称, 半径比, 速度, 起始角”。 默认尺寸 760×490。
- `bodies`（轨道体，表格[[…],…]，默认 [["内圈",0.54,1.3,0],["外圈",0.92,0.72,145]]，每行：名称、半径比、速度、起始角）
- `tilt`（投影扁率，数值，默认 0.42，0.12～1，可动画）
- `turns`（公转圈数，数值，默认 0.65，0～40，可动画）
- `core`（中心体大小，数值，默认 0.11，0.02～0.5，可动画）
- `color`（颜色，颜色，默认 accent，可动画）
- `labelSize`（标签字号，数值，默认 17，6～80，可动画）
- `glow`（光晕，数值，默认 0.24，0～1，可动画）

#### `particles` 粒子场（也写作：粒子、微粒、气流）
朝一个方向漂移的粒子群，可表现气流、电流、分子运动、氛围尘埃。 默认尺寸 1320×620。
- `count`（粒子数，整数，默认 64，1～2000，可动画）
- `speed`（漂移速度，数值，默认 1，0～40，可动画）
- `angle`（流向角度，数值，默认 -20，-180～180，可动画）
- `seed`（随机种子，整数，默认 7，0～99999，可动画）
- `streak`（尾迹长度，数值，默认 0.6，0～6，可动画）
- `size`（粒子大小倍数，数值，默认 1，0.1～10，可动画）
- `color`（颜色，颜色，默认 accent，可动画）
- `glow`（光晕，数值，默认 0.24，0～1，可动画）

#### `optics` 折射界面（也写作：折射、光的折射、全反射）
光线在两种介质界面的入射、反射、折射与全反射，按斯涅尔定律实时计算，入射角从初始角变到结束角。 默认尺寸 900×510。
- `n1`（入射折射率，数值，默认 1.5，0.1～5，可动画）
- `n2`（出射折射率，数值，默认 1，0.1～5，可动画）
- `a0`（初始角，数值，默认 24，0～89，可动画）
- `a1`（结束角，数值，默认 58，0～89，可动画）
- `color`（颜色，颜色，默认 accent，可动画）
- `glow`（光晕，数值，默认 0.24，0～1，可动画）

#### `graph` 关系网络（也写作：网络图、流程网络、节点图）
节点与有向连线，自动分层排布；连线按“阶段”依次点亮并有光点流动。适合流程、依赖、网络拓扑。 默认尺寸 1060×450。
- `nodes`（节点（标识, 标签），表格[[…],…]，默认 [["a","输入"],["b","处理"],["c","输出"]]，每行：标识、标签）
- `edges`（连线（起点, 终点, 阶段），表格[[…],…]，默认 [["a","b",1],["b","c",2]]，每行：起点、终点、阶段）
- `layout`（排列方向，选项，默认 横向，可选 横向 / 纵向）
- `radius`（节点大小，数值，默认 1，0.3～3，可动画）
- `color`（颜色，颜色，默认 accent，可动画）
- `glow`（光晕，数值，默认 0.24，0～1，可动画）

#### `orb` 立体图形（也写作：球体、立体、几何体）
带受光方向的立体感图形（球、圆环、圆盘、六边形、圆角板、菱形、矩形），可选釉面、拉丝金属、哑光、发光、纯色质感。 默认尺寸 240×240。
- `geometry`（形态，选项，默认 球体，可选 球体 / 圆环 / 圆盘 / 六边形 / 圆角板 / 菱形 / 矩形）
- `material`（表面，选项，默认 釉面，可选 釉面 / 拉丝金属 / 哑光 / 发光 / 纯色）
- `light`（主光方向，数值，默认 -42，-180～180，可动画）
- `detail`（纹理强度，数值，默认 0.5，0～1，可动画）
- `color`（颜色，颜色，默认 accent，可动画）
- `glow`（光晕，数值，默认 0.24，0～1，可动画）

### 三维
#### `model3d` 实时三维模型（也写作：三维模型、3D模型、模型）
直接渲染 GLB 三维模型：环绕镜头、拆解爆炸图、剖切看内部、透视外壳、部件高亮、材质替换与三种布光。参数都可打关键帧。显卡上实时计算。 默认尺寸 900×680。
- `asset`（模型素材（GLB），素材，默认 builtin:coupling.glb，GLB 模型）
- `yaw`（水平角度，数值，默认 28，-3600～3600，可动画）
- `pitch`（俯仰角度，数值，默认 18，-89～89，可动画）
- `spin`（出场期间环绕角度，数值，默认 24，-3600～3600，可动画）
- `rotateSpeed`（持续自转（度/秒），数值，默认 0，-720～720，可动画）
- `distance`（镜头距离，数值，默认 1，0.2～10，可动画）
- `fov`（视角（度），数值，默认 30，8～90，可动画）
- `panX`（画面横移，数值，默认 0，-2～2，可动画）
- `panY`（画面竖移，数值，默认 0，-2～2，可动画）
- `rig`（布光，选项，默认 warmCool，可选 warmCool（冷暖轮廓） / softbox（柔光棚） / rim（侧逆光） / studio（标准三点））
- `material`（材质，选项，默认 original，可选 original（原材质） / aluminum（拉丝铝） / steel（钢） / copper（铜） / gold（金） / ceramic（陶瓷） / clay（白模（黏土）） / plastic（塑料） / tint（按颜色着色））
- `tint`（着色颜色，颜色，默认 accent，可动画）
- `exposure`（曝光，数值，默认 1，0.1～4，可动画）
- `explode`（拆解程度，数值，默认 0，0～6，可动画）
- `axis`（拆解方向（Blender 轴），选项，默认 Z，可选 X / Y / Z（Z（竖直）））
- `parts`（部件位移（部件名, 位移），表格[[…],…]，默认 []，每行：部件名、位移）
- `highlight`（高亮部件名，文字，默认 空）
- `highlightColor`（高亮颜色，颜色，默认 accent2，可动画）
- `highlightAmount`（高亮强度，数值，默认 0，0～1，可动画）
- `cut`（剖切，选项，默认 none，可选 none（不剖切） / x（沿 X） / y（沿竖直方向） / z（沿前后方向））
- `cutPos`（剖切位置，数值，默认 0，-1.2～1.2，可动画）
- `capColor`（剖面颜色，颜色，默认 accent2，可动画）
- `xray`（外壳透视，数值，默认 0，0～1，可动画）
- `solidParts`（透视时保持实体的部件（逗号分隔），文字，默认 空）
- `shadow`（地面阴影，开关，默认 true）

### 背景（镜头的 background.type）
#### `bgGradient` 渐变背景
底色 + 柔和光区 + 辅助色光，缓慢漂移，适合大多数镜头。
- `color1`（底色，颜色，默认 bg，可动画）
- `color2`（光区颜色，颜色，默认 bg2，可动画）
- `cx`（光区位置（横），数值，默认 0.7，-0.5～1.5，可动画）
- `cy`（光区位置（纵），数值，默认 0.36，-0.5～1.5，可动画）
- `glow`（辅助光强度，数值，默认 0.12，0～1，可动画）
- `glowColor`（辅助光颜色，颜色，默认 accent，可动画）
- `drift`（缓慢漂移，数值，默认 1，0～5，可动画）
- `vignette`（暗角，数值，默认 0.35，0～1，可动画）
- `grain`（胶片颗粒，数值，默认 0.03，0～0.3，可动画）

#### `bgGrid` 网格背景
科技感网格，可选交点十字与透视地面。
- `color1`（底色，颜色，默认 bg，可动画）
- `color2`（光区颜色，颜色，默认 bg2，可动画）
- `cx`（光区位置（横），数值，默认 0.7，-0.5～1.5，可动画）
- `cy`（光区位置（纵），数值，默认 0.36，-0.5～1.5，可动画）
- `glow`（辅助光强度，数值，默认 0.12，0～1，可动画）
- `glowColor`（辅助光颜色，颜色，默认 accent，可动画）
- `drift`（缓慢漂移，数值，默认 1，0～5，可动画）
- `vignette`（暗角，数值，默认 0.35，0～1，可动画）
- `grain`（胶片颗粒，数值，默认 0.03，0～0.3，可动画）
- `spacing`（网格间距，数值，默认 80，10～400，可动画）
- `lineOpacity`（线条不透明度，数值，默认 0.08，0～1，可动画）
- `crosses`（交点十字，开关，默认 true）
- `perspective`（透视地面，开关，默认 false）

#### `bgStars` 星空背景
深空星点，轻微闪烁与漂移。适合宇宙、卫星、物理主题。
- `color1`（底色，颜色，默认 bg，可动画）
- `color2`（光区颜色，颜色，默认 bg2，可动画）
- `cx`（光区位置（横），数值，默认 0.7，-0.5～1.5，可动画）
- `cy`（光区位置（纵），数值，默认 0.36，-0.5～1.5，可动画）
- `glow`（辅助光强度，数值，默认 0.12，0～1，可动画）
- `glowColor`（辅助光颜色，颜色，默认 accent，可动画）
- `drift`（缓慢漂移，数值，默认 1，0～5，可动画）
- `vignette`（暗角，数值，默认 0.35，0～1，可动画）
- `grain`（胶片颗粒，数值，默认 0.03，0～0.3，可动画）
- `count`（星点数，整数，默认 360，0～3000，可动画）
- `twinkle`（闪烁，数值，默认 0.4，0～1，可动画）
- `seed`（随机种子，整数，默认 5，0～99999，可动画）

#### `bgBlobs` 光斑背景
几团柔和的彩色光斑缓慢流动，现代感强，适合标题与概念镜头。
- `color1`（底色，颜色，默认 bg，可动画）
- `color2`（光区颜色，颜色，默认 bg2，可动画）
- `cx`（光区位置（横），数值，默认 0.7，-0.5～1.5，可动画）
- `cy`（光区位置（纵），数值，默认 0.36，-0.5～1.5，可动画）
- `glow`（辅助光强度，数值，默认 0.12，0～1，可动画）
- `glowColor`（辅助光颜色，颜色，默认 accent，可动画）
- `drift`（缓慢漂移，数值，默认 1，0～5，可动画）
- `vignette`（暗角，数值，默认 0.35，0～1，可动画）
- `grain`（胶片颗粒，数值，默认 0.03，0～0.3，可动画）
- `intensity`（光斑强度，数值，默认 0.32，0～1，可动画）
- `speed`（流动速度，数值，默认 1，0～5，可动画）

#### `bgDots` 点阵背景
规则点阵，向四周渐隐，简洁的信息图背景。
- `color1`（底色，颜色，默认 bg，可动画）
- `color2`（光区颜色，颜色，默认 bg2，可动画）
- `cx`（光区位置（横），数值，默认 0.7，-0.5～1.5，可动画）
- `cy`（光区位置（纵），数值，默认 0.36，-0.5～1.5，可动画）
- `glow`（辅助光强度，数值，默认 0.12，0～1，可动画）
- `glowColor`（辅助光颜色，颜色，默认 accent，可动画）
- `drift`（缓慢漂移，数值，默认 1，0～5，可动画）
- `vignette`（暗角，数值，默认 0.35，0～1，可动画）
- `grain`（胶片颗粒，数值，默认 0.03，0～0.3，可动画）
- `spacing`（点距，数值，默认 36，8～200，可动画）
- `dot`（点大小，数值，默认 1.6，0.5～10，可动画）
- `dotOpacity`（点不透明度，数值，默认 0.22，0～1，可动画）

#### `bgSolid` 纯色背景
单一颜色。
- `color1`（颜色，颜色，默认 bg，可动画）
- `vignette`（暗角，数值，默认 0，0～1，可动画）
- `grain`（胶片颗粒，数值，默认 0，0～0.3，可动画）

#### `bgImage` 图片背景
以一张图片（如 ComfyUI 生成的场景图）铺满背景，可压暗、模糊，突出前景图形。
- `asset`（图片素材，素材，默认 空，图片）
- `darken`（压暗，数值，默认 0.35，0～1，可动画）
- `blur`（模糊，数值，默认 0，0～60，可动画）
- `zoom`（缓慢推进，数值，默认 0.04，0～0.5，可动画）
- `vignette`（暗角，数值，默认 0.4，0～1，可动画）
- `grain`（胶片颗粒，数值，默认 0.02，0～0.3，可动画）

#### `bgVideo` 视频背景
以视频片段（如 ComfyUI 生成的视频）作背景，可压暗。
- `asset`（视频素材，素材，默认 空，视频）
- `trim`（起点/秒，数值，默认 0，0～36000，可动画）
- `speed`（速度，数值，默认 1，0.05～8，可动画）
- `darken`（压暗，数值，默认 0.35，0～1，可动画）
- `vignette`（暗角，数值，默认 0.4，0～1，可动画）
- `grain`（胶片颗粒，数值，默认 0.02，0～0.3，可动画）

#### `bgLegacy` 旧版背景
1.0 版工程的背景样式，迁移时自动使用。
- `kind`（样式，选项，默认 渐变，可选 渐变 / 星尘 / 精密网格 / 素色）
- `vignette`（暗角，数值，默认 0，0～1，可动画）
- `grain`（胶片颗粒，数值，默认 0，0～0.3，可动画）


## 14. 完整示例

```json
{
 "format": "xuge-studio",
 "schema": 2,
 "name": "雨是怎么形成的",
 "fps": 24,
 "style": "深海蓝",
 "assets": {},
 "tracks": {
  "audio": [],
  "captions": [
   {
    "start": 0.4,
    "end": 3.6,
    "text": "雨，来自地面蒸发的水。"
   },
   {
    "start": 5.2,
    "end": 10.5,
    "text": "水汽上升、遇冷凝结，云滴长大到托不住，就落了下来。"
   }
  ]
 },
 "shots": [
  {
   "id": "s1",
   "name": "提问",
   "duration": 5,
   "background": {
    "type": "bgBlobs",
    "props": {}
   },
   "camera": {
    "keys": {
     "zoom": [
      [
       0,
       1
      ],
      [
       5,
       1.05
      ]
     ]
    }
   },
   "notes": "雨，来自地面蒸发的水。",
   "layers": [
    {
     "id": "kick",
     "type": "text",
     "x": 560,
     "y": 380,
     "w": 800,
     "h": 50,
     "props": {
      "text": "天气 / 水循环",
      "size": 28,
      "weight": 700,
      "color": "accent",
      "letterSpacing": 0.08
     },
     "anim": [
      {
       "preset": "fadeIn",
       "at": 0.2
      }
     ]
    },
    {
     "id": "title",
     "type": "text",
     "x": 560,
     "y": 480,
     "w": 800,
     "h": 130,
     "props": {
      "text": "雨是**怎么**形成的？",
      "size": 92,
      "weight": 900
     },
     "anim": [
      {
       "preset": "drawOn",
       "at": 0.4,
       "dur": 1
      }
     ]
    },
    {
     "id": "sub",
     "type": "text",
     "x": 560,
     "y": 590,
     "w": 800,
     "h": 70,
     "props": {
      "text": "从一滴水的旅程说起",
      "size": 38,
      "weight": 400,
      "color": "muted"
     },
     "anim": [
      {
       "preset": "rise",
       "at": 1.2
      }
     ]
    },
    {
     "id": "cloud",
     "type": "icon",
     "x": 1380,
     "y": 470,
     "w": 320,
     "h": 320,
     "props": {
      "icon": "pi:cloud-rain-duotone",
      "color": "accent",
      "color2": "accent"
     },
     "anim": [
      {
       "preset": "popIn",
       "at": 1.4
      },
      {
       "preset": "float",
       "at": 2,
       "amp": 8
      }
     ]
    }
   ]
  },
  {
   "id": "s2",
   "name": "三个阶段",
   "duration": 7,
   "transition": {
    "type": "crossfade",
    "duration": 0.6
   },
   "notes": "水汽上升、遇冷凝结，云滴长大到托不住，就落了下来。",
   "layers": [
    {
     "id": "head",
     "type": "text",
     "x": 960,
     "y": 170,
     "w": 1400,
     "h": 90,
     "props": {
      "text": "一滴水的三个阶段",
      "size": 60,
      "weight": 900,
      "align": "center"
     },
     "anim": [
      {
       "preset": "fadeIn",
       "at": 0.1
      }
     ]
    },
    {
     "id": "a",
     "type": "card",
     "x": 360,
     "y": 470,
     "w": 400,
     "h": 180,
     "props": {
      "title": "蒸发",
      "subtitle": "太阳加热，水变成水汽",
      "icon": "tb:sun",
      "iconColor": "accent2",
      "accentBar": "left",
      "accent": "accent2"
     },
     "anim": [
      {
       "preset": "slideIn",
       "at": 0.5,
       "dir": "left"
      }
     ],
     "fx": {
      "shadow": 0.5
     }
    },
    {
     "id": "b",
     "type": "card",
     "x": 960,
     "y": 470,
     "w": 400,
     "h": 180,
     "props": {
      "title": "凝结",
      "subtitle": "高空变冷，凝成小云滴",
      "icon": "tb:cloud",
      "accentBar": "left"
     },
     "anim": [
      {
       "preset": "popIn",
       "at": 1.4
      }
     ],
     "fx": {
      "shadow": 0.5
     }
    },
    {
     "id": "c",
     "type": "card",
     "x": 1560,
     "y": 470,
     "w": 400,
     "h": 180,
     "props": {
      "title": "降落",
      "subtitle": "云滴长大，重力胜过上升气流",
      "icon": "tb:cloud-rain",
      "iconColor": "accent3",
      "accentBar": "left",
      "accent": "accent3"
     },
     "anim": [
      {
       "preset": "slideIn",
       "at": 2.3,
       "dir": "right"
      }
     ],
     "fx": {
      "shadow": 0.5
     }
    },
    {
     "id": "ab",
     "type": "connector",
     "props": {
      "from": "a",
      "to": "b",
      "packets": 3,
      "label": "上升"
     },
     "anim": [
      {
       "preset": "drawOn",
       "at": 1.1,
       "dur": 0.6
      }
     ]
    },
    {
     "id": "bc",
     "type": "connector",
     "props": {
      "from": "b",
      "to": "c",
      "packets": 3,
      "color": "accent3",
      "label": "增大"
     },
     "anim": [
      {
       "preset": "drawOn",
       "at": 2,
       "dur": 0.6
      }
     ]
    },
    {
     "id": "n",
     "type": "counter",
     "x": 960,
     "y": 730,
     "w": 900,
     "h": 160,
     "props": {
      "from": 0,
      "to": 100,
      "suffix": " 万个云滴",
      "size": 96,
      "align": "center",
      "color": "accent2"
     },
     "anim": [
      {
       "preset": "drawOn",
       "at": 3.2,
       "dur": 2
      }
     ]
    },
    {
     "id": "note",
     "type": "text",
     "x": 960,
     "y": 820,
     "w": 1200,
     "h": 50,
     "props": {
      "text": "约 100 万个云滴才合成一颗雨滴",
      "size": 30,
      "align": "center",
      "color": "muted"
     },
     "anim": [
      {
       "preset": "fadeIn",
       "at": 4.6
      }
     ]
    }
   ]
  }
 ]
}
```
