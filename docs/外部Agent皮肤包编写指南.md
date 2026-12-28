# 外部 Agent 皮肤包编写指南

适用：dsh-skin-groups，皮肤格式 `schemaVersion: 2`。本文供负责制包的外部 Agent 使用。
包是图片和 JSON 数据；播放、事件监听、权限、会话隔离和设置界面由插件提供。
完整字段约束见 [SKIN-FORMAT.md](../SKIN-FORMAT.md)。不要把插件安装包、宿主配置或会话日志放入皮肤 ZIP。

## 1. 工作步骤

1. 先核对用户指定的图片、名称及使用要求，不重绘、裁切或重新编码已有素材。
2. 确定整张立绘还是同画布局部表情。混合不同姿态／尺寸的素材不要自动当作局部差分。
3. 写清单、检查所有引用；通过生产解析器或 `/validate` 校验，不以 JSON 语法通过代替包校验。
4. 只有用户要求安装时才导入，推荐让用户在设置页完成预检与同 ID 覆盖确认，默认组和预设绑定由用户决定。
5. 核对安装后实际生效的配置和图片哈希。视觉效果须在真实页面验收；接口成功不代表视觉通过。

## 2. ZIP 结构

```text
manifest.json
settings.json                  # 可选：携带用户调整；作者原版通常不包含
characters/cha_base.png         # 可选底图
characters/cha_smile.png
characters/cha_earnest.png
backgrounds/day.png
backgrounds/night.png
```

使用单卷、未加密的 ZIP，压缩方式选 store 或 deflate，文件名用 UTF-8。不要重复写入同一路径。文件头、中央目录和实际解压内容须一致。

ZIP 根目录直接放清单，不额外套文件夹。所有路径是 ZIP 内的完整相对路径，逐字匹配文件名；
统一使用 `/`，建议采用小写英文、数字和下划线，不依赖空格／下划线替换或大小写纠正。
不要使用绝对路径、`..`、脚本、外部 URL 或机器专属路径。

## 3. 可直接改写的完整示例

以下清单引用上面的五张图片。`characters` 只列可切换表情；底图可留给自动识别。

```json
{
  "schemaVersion": 2,
  "id": "example-writer",
  "name": "示例小作家",
  "version": "1.0.0",
  "description": "固定人物底图与两种局部表情",
  "requires": ["portrait.layered", "settings.portable", "motions.keyframes"],
  "portraitMode": "auto",
  "characters": ["characters/cha_smile.png", "characters/cha_earnest.png"],
  "backgrounds": ["backgrounds/day.png", "backgrounds/night.png"],
  "roles": {
    "idle": "characters/cha_smile.png",
    "working": "characters/cha_earnest.png",
    "error": "characters/cha_earnest.png"
  },
  "theme": {
    "light": {"background":"#eef3fc","surface":"#f8faff","foreground":"#27344f","accent":"#536fbb","sidebar":"#e5ecf8","code":"#eaf0fa","contrast":50},
    "dark": {"background":"#171e32","surface":"#222d45","foreground":"#eaf0ff","accent":"#91aeef","sidebar":"#131b2d","code":"#1b263d","contrast":50}
  },
  "defaults": {
    "layout": {"flipped": false},
    "portrait": {"scale": 1.2, "offsetX": 120, "offsetY": 200},
    "portraitFlipped": {"scale": 1.2, "offsetX": 80, "offsetY": 200},
    "portraitTiming": {"fadeMs": 100},
    "background": {"light": 0, "dark": 1, "enabled": true, "alpha": 30},
    "veil": {"enabled": true, "strength": 1, "shift": 600, "feather": 40},
    "veilFlipped": {"enabled": true, "strength": 1, "shift": -600, "feather": 40},
    "blur": {"amount": 20},
    "blurFlipped": {"amount": 20},
    "sceneRules": [
      {"trigger":"idle","file":"characters/cha_smile.png"},
      {"trigger":"working","file":"characters/cha_earnest.png"}
    ]
  },
  "effects": {
    "contextMs": 600,
    "backgroundMs": 1000,
    "colorMs": 600,
    "fullTransition": "underlay",
    "layerTransition": "swap",
    "retreat": {"exitMs":1000,"enterMs":600,"margin":176,"easing":"ease-in-out"}
  },
  "motions": {
    "gentle-hop": {
      "duration": 250,
      "easing": "ease-in-out",
      "keyframes": [{"translate":"0px 0px"},{"translate":"0px -3px"},{"translate":"0px 0px"}]
    }
  },
  "interactions": {
    "click": {
      "fadeMs": 50,
      "holdMs": 3000,
      "tiers": [{"maxClicks":null,"file":"characters/cha_smile.png","motion":"gentle-hop","reportText":"这一阵摸头，让刚写好的小故事也变得轻快了。"}]
    }
  },
  "extensions": {"example:credits":{"artist":"按实际授权填写"}}
}
```

### 3.1 三模块合包：背景、立绘、品牌与欢迎语

将下方完整清单保存为 ZIP 根目录的 `manifest.json`。按清单路径放入两张背景、同尺寸透明底图与两张同画布局部表情，以及两张可染色的静态 SVG。选用 PNG 品牌素材时，图标和字标会保留原色。文件名必须与清单完全一致。

静态 SVG 需要显式的整数 width/height、viewBox、SVG 命名空间和静态 path。

```json
{
  "schemaVersion": 2,
  "id": "harbor-studio",
  "name": "海港工作室",
  "version": "0.1.0",
  "requires": [
    "portrait.layered",
    "settings.portable",
    "brand.modular",
    "brand.calendar"
  ],
  "portraitMode": "layered",
  "characterBase": "characters/cha_base.png",
  "characters": [
    "characters/idle.png",
    "characters/working.png"
  ],
  "backgrounds": [
    "backgrounds/day.png",
    "backgrounds/night.png"
  ],
  "roles": {
    "idle": "characters/idle.png",
    "working": "characters/working.png"
  },
  "theme": {
    "light": {
      "background": "#eef3f9",
      "surface": "#f8fbff",
      "foreground": "#19273e",
      "accent": "#2f5aa8"
    },
    "dark": {
      "background": "#161f30",
      "surface": "#202d42",
      "foreground": "#ecf3fd",
      "accent": "#99bcff"
    }
  },
  "defaults": {
    "background": {
      "light": 0,
      "dark": 1,
      "enabled": true,
      "alpha": 65
    },
    "chatPortraitMask": {
      "enabled": true,
      "threshold": 35,
      "opacity": 20
    },
    "chatTextPlate": {
      "enabled": true,
      "color": "#23324c",
      "opacity": 35
    }
  },
  "brand": {
    "mark": "brand/mark.svg",
    "wordmark": "brand/wordmark.svg",
    "markColor": "#235296",
    "markDarkColor": "#9CC3FF",
    "wordmarkColor": "#19273E",
    "wordmarkDarkColor": "#ECF3FD",
    "showHarness": false,
    "showPreview": false,
    "greetings": [
      "欢迎来到{皮肤名}。",
      "今天从哪里开始？"
    ],
    "greetingSchedule": {
      "periods": {
        "morning": [
          "{时段}好，桌上有热茶。",
          "上午好，想先做哪件事？"
        ]
      },
      "holidays": [
        {
          "date": "2027-10-05",
          "start": "09:30",
          "greetings": [
            "今天是工作室纪念日。"
          ]
        }
      ]
    }
  }
}
```

`defaults.background.light/dark` 分别选用第 1、2 张背景（索引从 0 开始），与立绘档位无关。`chatPortraitMask` 只让与聊天区交界的立绘渐隐；`chatTextPlate` 给助手正文加独立底板。两项都是包内默认值，不修改其他皮肤。欢迎语优先级、机器本地时间和日期写法见[品牌与欢迎语](品牌与欢迎语.md#配置分时和节日欢迎语)。

**合包验收**

1. 运行 `node scripts/validate-skin.mjs "harbor-studio.zip"`。应返回 `ok: true`、`mode: "layered"`、2 张表情和 2 张背景。
2. 在受支持的 DSH 中导入并绑定测试 Preset。新会话应显示三个模块；切换浅／深色验证背景、Logo 和字标，切换表情确认底图位置不跳动。
3. 让聊天区与立绘相交：遮罩只影响立绘；收到助手回复时核对正文底板和文字可读性。
4. 重新进入主欢迎页验证随机文案。若测试日期和时段命中，顺序应是节日 → 时段 → 普通；测试日期可只在测试副本中改为当天。禁用皮肤后应恢复原生外观。

## 4. 底图与自动识别

- `portraitMode: "full"`：每张 `characters` 都是完整立绘，不识别底图。
- `portraitMode: "auto"`：新版默认。寻找表情所在目录内唯一的 `cha_base.png`，可以未列入 `characters`。
- `portraitMode: "layered"`：必须能找到底图；可用 `characterBase` 指定任意合法图片路径。
- 明确的 `characterBase` 优先；多个自动候选、PNG画布不一致或不满足自动识别条件时拒绝猜测。
- 自动识别要求表情是与底图同画布的透明 PNG。其他受支持格式可明确声明，由客户端加载时检查画布。
- 底图不会进入档位、自动规则、互动、会话选择或 Agent 目录。不要把任何规则指向底图。
- 如果列表包含底图，导入会排除它并按原资源引用重排数字角色索引。建议直接用文件路径填写新版 `roles`。
- 不按图片体积或透明面积猜测用途。完整立绘包应明确写 `full`，避免约定文件名造成歧义。

## 5. 设置归属与覆盖顺序

作者默认值写在 `defaults`；位置、背景、遮罩、布局、切换时长和自动规则都属于包数据。
`theme`、`effects`、`motions`、`interactions` 是包内的其他作者配置。
用户在设置页保存的调整位于已安装目录的 `settings.json`，不回写项目源图目录。

```json
{"schemaVersion":1,"overrides":{"portrait":{"offsetX":150},"background":{"alpha":25}}}
```

生效顺序：用户覆盖 → 作者默认 → 插件兼容默认。同对象逐字段覆盖，`sceneRules` 整个数组替换；
`sceneRules: []` 明确关闭包自带自动规则，不能把它当作未配置。

要按指定工具切换，可在 `defaults.sceneRules` 中写入 `{"trigger":"tool","tool":"read_file","file":"characters/cha_earnest.png"}`。将 `read_file` 换成宿主实际执行名称，图片换成包内表情路径。native 和 PTC 使用相同字段。规则仅在工具实际执行时触发，不授予工具权限。详见[指定工具的候选范围](自动切档指南.md#指定工具的候选范围)。

摸头互动的 `reportText` 只需描述角色反应。触发广播时，插件在 `<hint>` 中说明计数规则，将转义后的文案放入 `<reaction>`。

用户覆盖可以包含上述所有 `defaults` 键，也可包含完整 `theme`、`effects`、`motions` 和 `interactions`。
通过 `/settings` 对某个顶层键传 `null` 可以删除该用户覆盖，恢复作者默认。

总开关、Agent 切换权限、锁定、默认组和预设绑定不属于包；包不能开启这些宿主权限。
自动规则按宿主当前的自动切换开关执行。某个工具未安装时，相应规则不会触发。
时间规则不是定时唤醒；不会让 Agent 主动开新轮。

## 6. 动画与切换

`motions` 最多64个动作，每个2–64个关键帧。支持 `translate`、`rotate`、`scale`、`opacity`、`offset`。
位移用两轴 px 字符串（各±400px），角度用 deg（±360deg），缩放0.2–2，透明度和offset为0–1。
`duration` 为1–60000ms整数；`iterations` 可选1–10，默认1。动作在独立的 gesture 通道执行。
不要写 `transform` 或布局属性；位置、退场和短动作的通道由插件协调。

完整立绘切换支持 `underlay`（新图兜底、旧图淡出）、`crossfade`、`swap`。
组合表情切换支持 `swap`、`fade-through`（旧表情退完后新表情进入）；同一时刻只呈现一张差分。
时长取 `defaults.portraitTiming.fadeMs` 或用户设置。点击互动未自定义组内时长时沿用 `interactions.click.fadeMs`。
上下文、背景和配色时长分别由 `contextMs`、`backgroundMs`、`colorMs` 控制，允许0–60000ms整数。
系统减少动态效果、用户隐藏人物和卸载清理始终由插件负责。

## 7. 校验、安装与导出接口

前缀：当前 DSH 本机地址的 `/dsh-skin-groups`。不要假定固定端口。

| 请求 | 内容 |
| --- | --- |
| `GET /capabilities` | 查询包格式版本、必需能力标识与设置格式版本 |
| `GET /guide` | 读取本指南；插件分发内容也包含指南与格式文档 |
| `POST /validate` | ZIP字节流，仅校验，返回规范化清单与资源数，不安装 |
| `POST /import` | 兼容旧客户端，原始 ZIP 仅可新建，检查容器而非完整解码；更新须走设置页预检 |
| `POST /validate?preview=1` | 上传 ZIP；返回 preview.id、files、replaces。令牌仅保留 5 分钟，新预检会替换旧预检 |
| `GET /preview?id=<令牌>&index=<序号>` | 按 files 顺序从 0 起逐张读取并实际解码，记录宽、高；失败则停止 |
| `DELETE /preview?id=<令牌>` | 取消或解码失败时释放本次预检。旧令牌不会清除新预检 |
| `POST /import?preview=<令牌>` | 提交 JSON：sizes 按顺序写入每张图的 [宽,高]；覆盖时须用户先确认并传 replace:true。一次提交后令牌失效 |
| `GET /settings?id=<id>` | 读取用户覆盖与生效组 |
| `POST /settings` | JSON：`{"id":"...","patch":{"portrait":{"offsetX":100}}}` |
| `GET /export?id=<id>&mode=current` | 导出作者配置＋当前用户覆盖 |
| `GET /export?id=<id>&mode=author` | 导出作者原版，不含用户覆盖 |

遇到 `preview-expired` 或 `stale-target`，重新获取目标状态，重新预检、逐张解码并确认覆盖。不要重放旧的提交请求。

同 ID 更新保留本机用户覆盖，优先于新包携带的覆盖；失效自动规则会清理并返回警告。
背景重新排列时，用户选图按原文件名重映射；被移除的背景恢复作者默认并返回警告。
更新删除了用户互动引用的图片时，应先明确调整该互动，再更新；不要默默丢弃用户配置。
需要改名时同步更新全部路径引用；不依赖加载器模糊纠错。

没有运行中的DSH时，也可在项目或安装包目录执行 `node scripts/validate-skin.mjs <皮肤包.zip>`，它只读取校验、不安装。

## 8. 交付检查

- v2 纯品牌或纯背景包可省略 `characters`，无需占位图。提供立绘时使用 1–64 张表情，固定底图另计。
- 单张人物或底图不超过 8 MiB，背景不超过 16 MiB，总展开不超过 128 MiB，ZIP 最多 512 条目。
- `id` 使用唯一的小写字母、数字和连字符；名称与ID分开，不冒用已安装组。
- 所有角色、规则、互动池引用必须落在排除底图后的表情集合中。
- 保留作者默认与用户调整的区别；确认导出再导入后配置和图片字节一致。
- 记录真实验证结果和未验收项目；不要声称已看过未打开的页面或已送达未核实的广播。
