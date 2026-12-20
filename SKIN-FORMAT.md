# dsh-skin-groups · 皮肤组格式说明

给制作皮肤包的人和 agent 看的约定。

新包使用 `schemaVersion: 2`，完整流程与示例见 [外部 Agent 指南](docs/外部Agent皮肤包编写指南.md)。
未声明版本的旧包按 v1 兼容；原字段仍有效，v2扩展和保存规则见第八节。

## 一、ZIP 包结构

```
my-skin-1.0.0.zip
├── manifest.json
├── backgrounds/
│   ├── 01.png
│   └── 02.png
└── characters/
    ├── normal.png
    └── happy.png
```

- 根目录必须有 `manifest.json`
- `characters/` 与 `backgrounds/` 只是习惯命名，实际路径由 manifest 指定
- 图片格式：PNG / JPEG / WebP / GIF / AVIF
- **压缩方式不限**：store（无压缩）与 deflate 都支持，Windows 右键「压缩文件夹」直接可用

## 二、manifest.json

```json
{
  "id": "my-skin",
  "name": "示例皮肤",
  "description": "一句话描述",
  "version": "1.0.0",

  "characters": ["characters/normal.png", "characters/happy.png"],
  "backgrounds": ["backgrounds/01.png", "backgrounds/02.png"],

  "roles": { "idle": 0, "working": 1, "error": 1 },

  "theme": {
    "light": {
      "background": "#f2ede4",
      "surface": "#fbf8f2",
      "foreground": "#2b2723",
      "accent": "#c2703d",
      "sidebar": "#e8e0d4",
      "code": "#f5f2ec"
    },
    "dark": {
      "background": "#1a1715",
      "surface": "#252220",
      "foreground": "#f0ebe3",
      "accent": "#d9965c",
      "sidebar": "#1f1c1a",
      "code": "#1f1c1a"
    }
  },

  "presentation": {
    "scale": 1.0,
    "offsetY": 0,
    "offsetX": 0
  }
}
```

### 字段说明

| 字段 | 必填 | 说明 |
|---|---|---|
| `id` | 是 | 皮肤组唯一标识，小写字母/数字/连字符。缺省时由 `name` 推导 |
| `name` | 是 | 显示名称 |
| `description` | 否 | 描述文本 |
| `version` | 否 | 版本号，默认 `1.0.0` |
| `characters` | v1 必填；v2 按模块 | 立绘路径数组，数量决定滑条档位数。v1 至少 1 张；v2 的纯背景包、纯品牌包可省略，前提是有至少一张背景或有效的 `brand` 内容。不需要透明占位立绘。三类内容也可放在同一包。 |
| `characterBase` | 否 | 固定角色底图路径；配置后 `characters` 全部视为同画布的局部表情差分。底图不得列入 `characters`，不占档位 |
| `backgrounds` | 否 | 背景图路径数组，与 `characters` **不必等长**（背景由设置里的白天/黑夜绑定选，与档位解耦） |
| `roles` | 否 | 角色 → 档位号（从 0 开始）。见下「角色档位」 |
| `theme` | 否 | 配色种子（见下） |
| `presentation.scale` | 否 | 人物缩放，0.2–2，默认 1 |
| `presentation.offsetY` | 否 | 人物垂直偏移（px），-400–400，默认 0 |
| `presentation.offsetX` | 否 | 人物水平偏移（px），-400–400，默认 0 |

### 角色档位（`roles`）

界面上有两个东西会**自动**换档：agent 主动切（模型调用 `switch_scene` 工具）和
系统跟随会话状态切（运行时切到「干活」档、空闲时切回「休息」档）。
`roles` 就是告诉插件「这两个状态各用第几张图」。

```json
"roles": { "idle": 0, "working": 1, "error": 2 }
```

- 键只能是 `idle` / `working` / `error` 三个；值是从 0 开始的档位号
- **越界的值会被直接丢弃**（不钳制）：写 `idle: 5` 而只有 2 张图 = 这个角色不生效，
  回退到下面的固定规则。这样作者的笔误不会悄悄变成另一个档位
- 可以只声明一部分（比如只写 `idle` 和 `working`），没声明的角色走固定规则
- **不写 `roles` 也能用**：固定规则是「`idle` = 第 1 档，`working` / `error` = 最后一档」

用户拖滑条是**手动**行为，永远有效，且优先于一切自动切换；
设置页里的「锁定」可以让 agent 与系统自动都失效，只剩手动滑条。

玩家还可在「自动切换档位」卡片内添加触发规则，按文件名选择立绘。
界面与 Agent 目录使用同一套显示名。唯一名称省略扩展名，同名时保留扩展名，完整文件名仍重名时显示相对路径。清单及已保存规则使用原始路径。
空闲、工作中、异常终止三项的文件映射优先于 `roles`，不修改皮肤包本身。多档工作超时、异常终止、指定工具、调用工具／执行命令和 Thinking 的自动触发必须由用户显式添加；它们不在默认规则中，缺少规则或图片时不触发。`roles.error` 本身只提供 Agent 角色映射。配置和优先级详见 [自动切档指南](docs/自动切档指南.md)。

### 立绘与背景的对应关系

- `characters` 决定**档位数**。2 张 = 2 档，滑条就能切 2 档
- `backgrounds` 留空 = 只用人物立绘（背景走配色）
- **背景与档位解耦**（2026-10-21 起）：滑条只换立绘；背景在设置页按「白天 / 黑夜」各绑一张，
  跟主题（浅色/深色）走，数量与 `characters` 无关

### 可选：固定底图与单张局部表情

```json
"characterBase": "cha_base.png",
"characters": ["cha_Smile.png", "cha_earnest.png"]
```

配置 `characterBase` 即启用此模式；未配置的皮肤继续按整张立绘切换。
底图与表情须使用相同尺寸的透明画布，按原画布坐标叠放；加载时会检查尺寸，尺寸不一致保留旧画面并报告错误。
`swap` 同组同位置切换默认复用已显示的底图，下一张差分解码后直接替换。用户保存非零时长后，新完整画面在下层直接显示，旧完整画面在上层淡出。
只有底图保留立绘阴影，表情层不加阴影；摸头和退场动效仍让两层一起移动。
点击命中取底图与当前可见表情的像素并集：点击处任一层 Alpha >16 即命中，两层均不满足才排除。
未揭示的新表情和已替换的旧表情不参与；原有控件、正文、弹窗及不透明界面的防误触过滤继续生效。
底图失败时不单独显示差分，表情失败时保留上一张完整画面。

`characters` 仍是唯一的表情目录：滑条、角色索引、自动规则、点击互动、会话记忆及 Agent 目录／工具选择均排除底图。
`roles` 索引无需为底图偏移。底图按立绘的单图容量限制校验，必须随 ZIP 一起包含；资产接口使用 `kind=base&index=0`。
组内时长与跨组过渡分别处理。跨组使用上下文过渡时长。

### 可选：皮肤自己的点击互动

侧栏显隐、点击动效立即重触发和 3 秒闲置点击计数由插件底层统一提供。以下行为配置随各皮肤组保存，不写入全局状态：

```json
"interactions": {
  "click": {
    "fadeMs": 50,
    "holdMs": 3000,
    "tiers": [
      { "maxClicks": 10, "file": "cha_smile.png", "motion": "hop-small", "reportText": "这一小阵温柔的亲近，像是在说“辛苦啦”。" },
      { "maxClicks": 30, "file": "cha_shy.png", "motion": "hop", "reportText": "摸头持续了一会儿，脸颊似乎有点发烫了。" },
      { "maxClicks": 50, "file": "cha_flustered.png", "motion": "shake", "reportText": "摸头一阵接着一阵，已经有点手忙脚乱，连准备好的招呼都快忘光了。" },
      { "maxClicks": null, "file": "cha_shock.png", "motion": "shake-strong", "reportText": "摸头攻势有点猛烈，头发快被揉成小鲸鱼窝了。" }
    ]
  }
}
```

- `fadeMs`：整数 0–1000；`holdMs`：整数 1–60000，最后一次点击后恢复本轮前表情。
- `tiers`：1–8 段，有限上界必须递增，最后一段用 null 覆盖剩余次数。`file` 必须属于 `characters`。
- 可选表情池 `files`：1–64 个不重复的 `characters` 路径；不配置时继续使用单张 `file`。可仅写 `files`，也可保留池内的一张 `file` 作为旧版回退；回退图必须在池内。空池、重复项、缺失文件或池外回退图会拒绝导入。例如：`{ "maxClicks": 10, "file": "cha_smile.png", "files": ["cha_smile.png", "cha_mischievous_smile.png"], "motion": "hop-small" }`。
- 表情池每轮首次进入一档时等概率抽取一张，同轮同档持续使用该图，每次点击仍立即重播动作。新轮有多个候选时排除该档上次抽中的图；仍有多个候选时再排除本轮原表情，优先让变化可见。剩余候选等概率抽取。历史只驻留客户端内存、最多 64 档，重启后重置，不保证跨窗口一致。
- 一轮以 3 秒无点击为界，与 `holdMs` 分开：短保持恢复后继续同轮点击不重抽，长保持期间开始新轮会重新抽取。分档阈值、动作、恢复基线及该档 `reportText` 不随抽图改变。未增加池编辑界面，作者在皮肤清单中配置。
- motion 目前支持 hop-small（向上 2px／200ms）、hop（向上 3px／200ms）、shake（横向 3px／200ms）、shake-strong（横向 6px／300ms）。
- 计数闲置阈值固定 3 秒，供所有皮肤共用；表情保持时长为该皮肤的 holdMs。
- `reportText`：该档可选互动文案，最多 300 字符。连续 3 秒没有点击后结算，本轮有效点击超过 5 次会形成 `<headpat-report>` 结构化回报；文案写入转义后的 `<reaction>`。
- 回报只投递给首次点击绑定的正式会话 Agent；不唤醒、不打断，等待后续模型步骤。取消轮次和新建空白页不发；Agent 未装载时明确报错，不自动创建或恢复。回报以插件来源的 user 角色上下文进入原生收件箱，与临时表情选择记忆分开。
- 隐私：皮肤名、立绘名、有效点击次数与互动文案可能随对应会话发送给模型服务商。导出原版仍保留图片原始字节和元数据。
- 未声明 interactions 时默认点击只轻晃，不切表情。非法已声明配置会被拒绝，不执行任意脚本或 CSS。
- 保存配色保留该配置。临时互动不写入会话选择记忆；换组、切会话或显式选图取消恢复任务。

## 三、配色：只给种子色，其余自动派生

`theme.light` / `theme.dark` 各接受 6 个基础种子色、4 个可选文字色及对比度：

| 种子 | 说明 | 缺省推导 |
|---|---|---|
| `background` | 画布底色 | 必给 |
| `surface` | 面板/卡片色 | 必给 |
| `foreground` | 主文字色 | 必给 |
| `accent` | 强调色（按钮、品牌） | 必给 |
| `sidebar` | 侧栏色 | `background` 与 `surface` 混合 |
| `code` | 代码块底色 | `foreground` 与 `surface` 混合 |
| `secondaryForeground` | 次要文字色 | 按 `foreground`、`background` 与对比度派生 |
| `captionForeground` | 辅助信息色 | 按 `foreground`、`background` 与对比度派生 |
| `inlineCodeForeground` | 行内代码文字色 | 跟随主文字色 |
| `codeForeground` | 代码块文字色 | 跟随主文字色 |
| `contrast` | 派生层次、文字与边框的对比度，整数 0–100 | 50，保持原算法 |

插件会用基础色**派生 43 个 DSH 官方 token**（surfaces / inputs / buttons / sidebar / conversation / labels / borders / status 八组），覆盖整个界面。可选文字色覆盖相应文字；代码文字色通过插件局部样式应用，不新增官方 token。未指定这些可选色时，旧皮肤的派生结果保持不变。

玩家可以在「UI 配色」卡片分别编辑浅色／深色的界面颜色、五类文字颜色及对比度；两区示意位于各自设置项上方。三组保存／撤销独立处理对应区域的浅／深色设置，其他区域的草稿保持。保存直接原子更新已安装皮肤的 `theme.light`／`theme.dark` 中的对应字段，
角色、资产列表、作者自定义字段保持原值。首次保存时，系统在 `themeDefaults` 中保留原始 `theme` 作为恢复默认的基准；
皮肤目录整体复制或再次导入时会一并保留。预览和撤销不改文件，原有 `tokens` 的最高优先级保持不变。

### 高级：直接指定某个 token

需要精调时，可以在 `tokens` 字段里直接写：

```json
"tokens": {
  "--dsw-alias-button-primary-fill": { "light": "#c2703d", "dark": "#d9965c" }
}
```

只接受已知的 `--dsw-alias-*` / `--dsw-specific-*` token 名，未知的会被忽略。

## 四、立绘的构图建议

插件把人物图**右下对齐、底部贴边**显示，高度 94% 视口，最大宽度 46vw。

- 用**透明背景 PNG** 效果最好
- 人物脚底贴图片下边缘，不要在下面留大片空白
- 如果构图偏高或偏矮，用 `presentation.offsetY` 微调；整体太大就用 `presentation.scale` 缩小

背景图用 `object-fit: cover` 铺满，建议 16:9 或更宽。

## 五、体积限制

| 项 | 上限 |
|---|---|
| 包内解压后总体积 | 128 MB |
| 单个背景 | 16 MB |
| 单个人物立绘 | 8 MB |
| 条目数 | 512 |
| 档位数 | 64 |

## 六、安全检查

导入时会校验：

- ZIP 条目路径不得越界（`..`、绝对路径一律拒绝）
- 解压后总体积不得超限（防解压炸弹）
- manifest 引用的文件必须真实存在
- 图片扩展名必须在白名单内

## 七、最小可用示例

```
my-skin.zip
├── manifest.json
└── characters/
    └── normal.png
```

```json
{
  "id": "my-skin",
  "name": "我的皮肤",
  "characters": ["characters/normal.png"],
  "theme": {
    "light": { "background": "#ffffff", "surface": "#f5f5f5", "foreground": "#17181a", "accent": "#4176e6" },
    "dark":  { "background": "#17181a", "surface": "#232529", "foreground": "#f0f0f0", "accent": "#6699ff" }
  }
}
```

单张立绘时不显示滑条，但背景与配色照常生效。

## 八、v2 数据驱动包

`schemaVersion: 2` 与内容版本 `version` 独立。未知格式或必需能力拒绝导入。
能力标识为 `portrait.layered`、`settings.portable`、`motions.keyframes`、`effects.transitions`，通过可选数组 `requires` 声明。
`GET /capabilities` 可查询支持列表，`GET /guide` 返回作者指南。
v2未知顶层字段拒绝导入；自定义元数据放在 `extensions` 对象中，键形如 `author:credits`，最多64KB，往返保留。

### 自动底图

`portraitMode` 支持 `auto`（v2默认）、`full`、`layered`。auto在表情所在目录寻找唯一的 `cha_base.png`，包括ZIP内未列入表情的文件。
显式 `characterBase` 优先；full禁止声明底图，layered必须找到底图。v1未声明模式时保持旧行为。
自动识别要求同画布透明PNG表情；多个候选、画布不同或无法可靠识别时报错，请明确声明。
其他受支持格式可显式声明底图，由实际加载完成画布检查。底图统一排除，不能被角色／规则／互动引用。
数字角色索引按原资源重排；v2推荐用完整表情路径填写roles，导入后规范化为数字索引。
新版禁止重复、大小写冲突及非规范资源路径；不要依赖文件名纠错。背景也最多64张，底图不占表情的64张配额。

### 包的作者默认设置

`defaults` 允许以下键；缺省字段读取插件兼容默认，不继承其他皮肤。

| 键 | 字段与范围 |
| --- | --- |
| layout | flipped布尔值 |
| portrait、portraitFlipped | scale 0.2–2；offsetX／offsetY ±400整数px |
| portraitTiming | fadeMs 为 0–60000 的整数毫秒，entrance（开机动画）、gaze（目光跟随）、tail（尾鳍互动）和 idle（待机动画）为可选布尔值 |
| chatPortraitMask | enabled 布尔；threshold（渐变宽度）和 opacity（立绘保留不透明度）为 0–100 的整数百分比；默认关闭 |
| chatTextPlate | enabled 布尔；color 为 #RRGGBB；opacity 为 0–100 的整数百分比；默认关闭 |
| background | light／dark为合法0-based背景索引，alpha 0–100，enabled布尔值 |
| veil、veilFlipped | strength 0–1，shift ±2048整数px，feather 10–100整数%，enabled布尔值 |
| blur、blurFlipped | amount 0–100 |
| sceneRules | 原有自动规则数组；文件须属于表情集，条件及阈值不得重复 |

立绘互动的四个开关默认开启，仅适配示例组 `whale-maid-ready-for-duty` 的 1724 × 3105 分层素材。开场使用客户端内置 SVG 路径，不从 ZIP 执行脚本或加载动画。日常表情会在开场睁眼，其他表情保留原画。尾鳍跟随鼠标掠过与点击进行摆动，只有同时打开 tail 和 idle 才有待机摆尾。

正常／反转分别保存构图，背景选择和Alpha共用。反转构图未声明时沿用对称与+200px回退。
作者可显式声明增强规则，由现有自动切换开关控制；未安装工具对应的规则不触发。
包不能开启全局权限、改变锁定、默认组或预设绑定。

### 动画数据

随附鲸鱼女仆皮肤的「立绘互动」默认开启，可在设置中分别关闭目光跟随或待机动画。鼠标停留约 3.8 秒后视线回正，移出窗口或失焦时提前回正。呼吸周期为 5.2 秒，适合眨眼的表情会间隔约 3.2–6.7 秒眨眼一次。减少动态效果、隐藏角色或切到后台会暂停这些动作。

眼部区域按原包 1724 × 3105 分层 PNG 标定。闭眼笑与星星眼保持原有眼神，侧视与半闭眼缩短行程。缺少闭眼图时跳过眨眼，未标定的其他皮肤保持原状。动作不改动素材、档位和会话记录。导出当前设置会包含用户改过的开关，旧版插件可能拒绝这些新增字段。需要与旧版交换素材时可导出作者原包。

`effects` 可含contextMs、backgroundMs、colorMs（0–60000整数ms），fullTransition（underlay／crossfade／swap），
layerTransition（swap／fade-through），retreat（exitMs／enterMs：0–60000整数，margin：0–1024px，easing）。
fade-through让旧表情完全退出后再进入新表情，保持单一差分。
`swap` 同组同位置的组内时长默认 0ms，复用底图并直接替换差分。用户保存非零 `portraitTiming.fadeMs` 后，新完整立绘在下层直接显示，旧完整立绘在上层按该时长淡出。跨组采用完整立绘交叉淡化，使用场景过渡时长，缺省为 600ms。

`motions` 最多64项，名称以小写字母开头，只含小写字母、数字和连字符，最多64字符。
每项包含duration（1–60000整数ms）、可选iterations（1–10）、easing和2–64个keyframes。
关键帧仅支持translate（两轴px字符串，各±400）、rotate（deg字符串，±360）、scale（0.2–2）、opacity／offset（0–1）。
offset须递增。缓动支持标准ease／linear／step关键字、合法cubic-bezier和steps。
不接收脚本、任意CSS、transform和布局属性。同名自定义动作覆盖包内预设，可供interactions.click引用。

### 用户调整、更新与导出

已安装目录的可选settings.json使用 `{"schemaVersion":1,"overrides":{...}}`。
overrides可含所有defaults键，以及theme、effects、motions、interactions；theme覆盖需完整浅／深配色。
生效顺序：用户覆盖 → 作者默认 → 插件回退。对象逐字段合并，数组整体替换，sceneRules空数组明确关闭作者规则。
`POST /settings` 使用 `{id,patch}`；对顶层键传null删除该用户覆盖。
v2保存配色不改作者清单；v1沿用theme／themeDefaults兼容方式。

旧全局按组设置启动时先写入各组settings.json，确认落盘后才移除全局记录，迁移可重入。
全局继续保存权限、默认组、预设绑定和未迁移的旧记录。会话选择、计数、待处理消息及窗口状态不随包导出。
设置页导入先逐图解码、检查底图与表情尺寸；替换同 ID 前会要求确认。原始 ZIP 的 /import 接口只能新建。
同ID更新优先保留本机用户覆盖。背景索引按原文件名重排；缺失背景恢复默认并警告，失效用户规则移除并警告。
失效互动不会静默丢弃，会拒绝更新，须先明确调整互动。

`GET /export?id=...&mode=current` 导出作者配置＋已保存用户覆盖；mode=author只导出作者原版。
设置页提供“导出当前”“导出原版”，不包含未保存草稿。
`POST /validate` 接收ZIP字节，仅校验不安装。也可执行 `node scripts/validate-skin.mjs <皮肤包.zip>`。


### 0.5.0 可选品牌模块（schemaVersion: 2）

旧版要求立绘；新版 v2 允许 characters 为空，只要有背景图或非空 brand 内容。新包建议 requires 包含 brand.modular。品牌图仅使用包内 PNG 或安全静态 SVG；品牌名及欢迎语为纯文本。详情与示例见 [品牌与欢迎语](docs/品牌与欢迎语.md)。

0.6.0 新增品牌 markDarkColor（未配置则沿用 markColor）和作者专属 greetingSchedule，可声明本地时段及公历日期欢迎语，新能力标识为 brand.calendar。详情同上指南。
