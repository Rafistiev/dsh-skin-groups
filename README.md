# DSH 皮肤组

为 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 的 Agent 预设绑定外观。可单独制作背景、立绘或品牌包，也可组合使用。未单独绑定的预设继承默认组，选择「不启用」即可例外。皮肤组作者：**Rafistev**。此项目为社区插件，不是 DeepSeek 官方产品。

| 模块 | 功能 |
| --- | --- |
| 背景 | 浅、深主题可各用一张图；可调透明度、模糊和遮罩。 |
| 立绘 | 调位置、大小、表情和文字避让；可手动换档，或按会话状态、Agent 工具、规则切换。没有立绘的皮肤不运行表情工具或摸头广播。 |
| 品牌与欢迎语 | 替换侧栏图标和字标、首页图标和欢迎语。PNG 保持原色；静态 SVG 图标可分浅色、深色调色，侧栏和首页同步。自定义徽章可分别开关。 |
| 通用外观 | UI 配色、文字与对比度、回复正文底板按组保存；编辑预览的深浅色彼此独立。 |

导入示例皮肤「鲸鱼女仆·随时待命」后，在 **设置 → 皮肤组** 顶部的「启用皮肤组」下方可单独切换 **开机动画**。开关默认开启，沿用已保存的选择，下次打开或刷新网页时生效。关闭时首页不加载动画脚本和线稿。目光跟随、尾鳍互动和待机动画仍可在「立绘互动」中分别设置。

开场动画约 5.7 秒，另加等待会话恢复的时间，点击或按键可跳过。光带沿发梢和耳翼收束，粒子随光尾散开。独立绘制线程沿手绘 SVG 曲线逐笔勾出轮廓、发丝和衣褶，光晕只跟随已画出的笔迹。如果会话还没恢复，绘制线程会先勾出闭眼浅笑。原生 SVG 接续同一组笔画并按当前表情逐笔补出五官。收笔时原画开始显色，随后高光和线稿淡出。线稿不读取立绘像素。不支持独立绘制时使用页面上的 SVG 和画布。

默认组和所有已绑定的预设都使用这套皮肤时，网页刚开始加载就播放开场。若不同预设可能使用其他皮肤或关闭皮肤，等当前预设确认后再播放。会话恢复较慢时，头饰、长发和衣褶会继续绘制，画完后保留微光和粒子，等收到会话表情和桌面位置再落位。更新本版后需重启 DSH 网页服务，让首页加载新的开场脚本。

开合左右侧栏时，立绘会跟随主会话区域移动，空间不足时临时缩小，保留已保存的位置和缩放。开启正文区立绘遮罩时，窄栏中会适当保留人物轮廓，避免人物完全消失。

鼠标掠过尾鳍时，两片鳍叶、分叉处和下面一小段尾柄一起左右轻摆。靠近围裙的鳍叶能摆出裙边，再从围裙后方收回。点击时摆幅加大，点尾鳍不计入摸头次数。开启待机动画时尾鳍会偶尔摆动。切换会话或表情不会重播开场。若已启用独立的 `dsh-boot-animation` 启动屏，则优先显示该启动屏。系统开启「减少动态效果」时四项动画均暂停。

开发时可用浏览器回归测试所需的 Chrome 和 `playwright-core` 运行 `node scripts/export-portrait.mjs mingyue.svg`。可追加表情文件名，例如 `cha_smile.png`。导出的 SVG 以原始 PNG 为纹理，用裁切路径拆分身体、尾鳍、脸、双眼和嘴，内含默认隐藏的描线层。导出前会按原始尺寸逐像素比对合成结果。此文件用于分层创作，皮肤 ZIP 继续使用原始素材。

试用的声明式动画能力见[立绘动态接口 v1](docs/立绘动态接口-v1.md)。

## 安装

**只支持 DeepSeek Harness 0.3.0-rc.3。** 先执行 `dsh --version`，或在桌面端查看版本。不匹配时，DSH 默认拒绝安装；已安装的组合包在启动时会被跳过。请使用兼容版本，不要绕过检查。

1. 下载安装用的 [v0.6.0 插件源码 ZIP](https://github.com/Rafistiev/dsh-skin-groups/archive/refs/tags/v0.6.0.zip)，解压到常驻目录。保留含 `package.json` 的目录，不要把它当皮肤 ZIP 导入。
2. 在 DSH 的插件管理器里选「安装第三方插件」，输入该目录的路径。也可以用 CLI：先确认 `pnpm --version` 可用，再将下面的路径和 `web` 换成你的常驻目录和实际使用的 profile。

~~~powershell
dsh plugin --profile web add "link:C:\DSH-plugins\dsh-skin-groups-0.6.0"
dsh --profile web --dump-config
~~~

3. 安装后打开「设置 → 皮肤组」。CLI 的校验输出应包含 `dsh-skin-groups`。卸载命令：`dsh plugin --profile web remove dsh-skin-groups`。

如果 GitHub 的 Git 连接正常，也可执行 `dsh plugin --profile web add "github:Rafistiev/dsh-skin-groups#v0.6.0"`。用完整 commit SHA 固定的是源码，不会解决网络超时。遇到 Git 拉取失败就用上面的 ZIP；本地安装也不会免除 CLI 的 pnpm 要求。

### 可选示例：鲸鱼女仆·随时待命

安装插件不会自动导入皮肤，也不会替你绑定预设或更换默认组。

1. 下载 [汐立绘包 ZIP（最新署名）](https://raw.githubusercontent.com/Rafistiev/dsh-skin-groups/main/skin/whale-maid-ready-for-duty-current.zip)。皮肤组与此立绘包由 **Rafistev** 制作；适用 **CC BY-NC-SA 4.0**，保留 ZipZipPipe 与上善无形的署名。详见 [汐立绘包与原帖](skin/README.md)及[素材署名与许可](ASSETS-LICENSE.md)。
2. 在「设置 → 皮肤组」导入 ZIP，不用解压；确认「启用皮肤组」已打开。
3. 在「设置 → 皮肤组 → 按预设绑定皮肤组」找到想用立绘的 Agent 预设（Preset），在该预设右侧选择「鲸鱼女仆·随时待命」。用同一个 Preset 打开新会话，确认背景和立绘已显示。无需改「默认皮肤组」；关闭「启用皮肤组」可恢复原生外观。

试用带动画的汐时使用另一个包：[汐立绘包（动态 v1）](skin/whale-maid-ready-for-duty-portrait-rig-v1.zip)。旧版静态 ZIP 不需要替换名称，也不会自动使用新动效。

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

例中三个图片路径都只是可选项：只打包清单实际引用且有权分发的文件。需要分层立绘、动画、配色保存或脚本规则时，参阅 [完整皮肤格式](SKIN-FORMAT.md) 和 [外部 Agent 制包指南](docs/外部Agent皮肤包编写指南.md)。有三类素材的包可直接照着[三模块合包示例](docs/外部Agent皮肤包编写指南.md#31-三模块合包背景立绘品牌与欢迎语)填写。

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

> 请按上面的安装步骤核对 DSH 版本，安装进我指定的 profile，并报告验证结果。仅在我选择试用皮肤并指定 Preset 后，才按「可选示例」导入并绑定到该 Preset；保留现有默认组。

安装机制见 [DSH 官方打包文档](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/develop/basic/publish.zh.md)。源码许可见 [LICENSE](LICENSE)；示例素材与图标另见 [素材署名与许可](ASSETS-LICENSE.md)。
