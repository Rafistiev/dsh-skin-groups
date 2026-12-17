# DSH 皮肤组

为 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 的 Agent 预设绑定外观。可单独制作背景、立绘或品牌包，也可组合使用。未单独绑定的预设继承默认组，选择「不启用」即可例外。此项目为社区插件，不是 DeepSeek 官方产品。

| 模块 | 功能 |
| --- | --- |
| 背景 | 浅、深主题可各用一张图；可调透明度、模糊和遮罩。 |
| 立绘 | 调位置、大小、表情和文字避让；可手动换档，或按会话状态、Agent 工具、规则切换。没有立绘的皮肤不运行表情工具或摸头广播。 |
| 品牌与欢迎语 | 替换侧栏图标和字标、首页图标和欢迎语。PNG 保持原色；静态 SVG 图标可分浅色、深色调色，侧栏和首页同步。自定义徽章可分别开关。 |
| 通用外观 | UI 配色、文字与对比度、回复正文底板按组保存；编辑预览的深浅色彼此独立。 |

## 安装

当前验证目标：**DeepSeek Harness 0.3.0-rc.3**。使用 DSH CLI 安装需要在 PATH 上提供 pnpm。不需要 npm 发布或额外构建权限，仓库包含可直接加载的 JavaScript。

~~~powershell
dsh plugin --profile web add "github:Rafistiev/dsh-skin-groups#v0.6.0"
dsh --profile web --dump-config
~~~

安装进你实际使用的 profile；上例用的是 `web`。校验输出包含 `dsh-skin-groups`，然后在对应界面打开「设置 → 皮肤组」。固定版本安装也可以将标签替换成该版本的完整 Git commit SHA。想从本地安装，可克隆或解压仓库并保留目录，用插件管理器的「安装组合包」，或执行：

~~~powershell
dsh plugin --profile web add "./dsh-skin-groups"
~~~

卸载用 `dsh plugin --profile web remove dsh-skin-groups`。安装插件不会自动导入示例，也不会更换默认皮肤。

### 可选示例：鲸鱼女仆·随时待命

1. 下载 [示例皮肤 ZIP](skin/whale-maid-ready-for-duty-current.zip)。它和图标不属于 MIT，先阅读 [素材署名与许可](ASSETS-LICENSE.md)。
2. 在「设置 → 皮肤组」导入 ZIP，不用解压。
3. 启用插件后，把示例绑定到一个测试预设，打开新会话，确认能看到背景和立绘。未生效时检查当前会话是否使用该预设。关闭皮肤组开关即可恢复原生外观。

## 制作一个皮肤包

### 1. 从最小包开始

在空目录创建 UTF-8 的 `manifest.json`。下面只用文案就能做出可导入的品牌包，无须图片：

~~~json
{
  "schemaVersion": 2,
  "id": "hello-harness",
  "name": "你好，Harness",
  "version": "0.1.0",
  "requires": ["brand.modular"],
  "brand": {
    "greetings": ["你好，今天想做什么？", "欢迎回来。"]
  }
}
~~~

新皮肤使用独立 ID；更新同一皮肤时保留 ID。`schemaVersion` 是格式版本，`version` 是皮肤自定版本。

### 2. 按需加入图片

| 需求 | 清单字段 | 准备素材 |
| --- | --- | --- |
| 背景 | 顶层的 `backgrounds` | 相对路径数组，如 `["backgrounds/day.png","backgrounds/night.png"]`。 |
| 立绘 | 顶层的 `characters` | 推荐透明 PNG；差分保持画布、锚点、构图一致。 |
| 品牌图标或字标 | `brand.mark` / `brand.wordmark` | 引用包内 PNG 或仅路径图形的静态 SVG；SVG 图标可设 `markColor` 与 `markDarkColor`。 |

每个路径采用 `/`，且对应文件必须存在。背景和立绘各自可以省略。ZIP 根目录直接放 `manifest.json` 和对应资源，不使用额外套层：

~~~text
hello-harness.zip
├── manifest.json
├── backgrounds/day.png
├── characters/idle.png
└── brand/mark.svg
~~~

例中三个图片路径都只是可选项：只打包清单实际引用且有权分发的文件。需要分层立绘、动画、配色保存或脚本规则时，参阅 [完整皮肤格式](SKIN-FORMAT.md) 和 [外部 Agent 制包指南](docs/外部Agent皮肤包编写指南.md)。

### 3. 可选：按时段或节日欢迎

把 `brand.calendar` 加入 `requires`，然后在 `brand` 下增加 `greetingSchedule`，例如与普通 `greetings` 同时使用：

~~~json
{
  "greetings": ["欢迎回来，{皮肤名}在这里。"],
  "greetingSchedule": {
    "periods": { "morning": ["{时段}好，今天从哪里开始？"] },
    "holidays": [
      { "date": "2027-10-05", "start": "09:30", "greetings": ["今天是纪念日。"] }
    ]
  }
}
~~~

每次打开新欢迎页，按 Host 本地时间依次尝试节日、时段、普通随机语。节日和时段的额度互不占用、全窗口共享；已打开的页面不会整点换字。日期格式、七个时段、默认 04:00、模板字段及跨窗口行为见 [品牌与欢迎语](docs/品牌与欢迎语.md)。欢迎语只显示在界面，不发给模型。

### 4. 校验和实测

~~~powershell
node scripts/validate-skin.mjs "<你的皮肤包.zip>"
~~~

校验通过后仍要在设置页导入，打开测试会话，检查所需模块、浅深主题以及禁用后能否恢复原生。同 ID 更新时，界面会提示替换；确认前保留旧包与设置备份。

## 交给 Agent 安装

可以复制下面的请求给支持本地 DSH 的 Agent：

> 请先读此 README，核对本机 DSH 版本，再把本仓库指定版本安装进我指定的 profile。用 dump-config 和「设置 → 皮肤组」验证，报告安装的版本与 profile。示例皮肤可下载；只有我明确选择示例，并指定试用预设或同意改默认组，才导入、绑定或替换现有皮肤。

安装机制见 [DSH 官方打包文档](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/develop/basic/publish.zh.md)。源码许可见 [LICENSE](LICENSE)；示例素材与图标另见 [素材署名与许可](ASSETS-LICENSE.md)。
