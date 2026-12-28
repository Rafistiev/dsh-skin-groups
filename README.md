# DSH 皮肤组

为 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 的 Agent 预设绑定外观。可单独制作背景、立绘或品牌包，也可组合使用。未单独绑定的预设继承默认组，选择「不启用」即可例外。皮肤组作者：**Rafistev**。本项目由社区维护。

| 模块 | 功能 |
| --- | --- |
| 背景 | 浅、深主题可各用一张图；可调透明度、模糊和遮罩。 |
| 立绘 | 调位置、大小、表情和文字避让；可手动换档，或按会话状态、Agent 工具、规则切换。没有立绘的皮肤不运行表情工具或摸头广播。 |
| 品牌与欢迎语 | 替换侧栏图标和字标、首页图标和欢迎语。PNG 保持原色；静态 SVG 图标可分浅色、深色调色，侧栏和首页同步。自定义徽章可分别开关。 |
| 通用外观 | UI 配色、文字与对比度、回复正文底板按组保存；编辑预览的深浅色彼此独立。 |

## 安装与升级

**0.6.5 适配 DeepSeek Harness 0.4.0-rc.1。** 运行 `dsh --version` 确认宿主版本。完整改动见[更新日志](CHANGELOG.md)。

| DSH 版本 | 建议使用 | 验证范围 |
| --- | --- | --- |
| 0.4.0-rc.1 | [v0.6.5 源码 ZIP](https://github.com/Rafistiev/dsh-skin-groups/archive/refs/tags/v0.6.5.zip) | 本次适配和回归使用的版本 |
| 0.3.0-rc.3 | [v0.6.0 源码 ZIP](https://github.com/Rafistiev/dsh-skin-groups/archive/refs/tags/v0.6.0.zip) | 0.6.5 保留原版安装范围和工具兼容分支，未在旧宿主上复测 |

其他宿主版本未列入本版兼容范围。[历史版本](https://github.com/Rafistiev/dsh-skin-groups/tags)按 Git 标签保存。

1. **升级前**保留旧插件目录，备份 `DSH_HOME/skin-groups.json` 和 `DSH_HOME/skin-groups/`。使用本机表情脚本时也备份 `DSH_HOME/skin-group-scripts/`。
2. 将对应版本的**插件源码 ZIP** 解压到独立的常驻目录。在 DSH 的「插件」里安装第三方插件，选择包含 `package.json` 的目录。升级时在原 profile 中更新同名插件。原有皮肤和预设绑定可继续使用。
3. 若使用 CLI，请替换示例目录，并选择实际使用的 profile。下例用于 Windows 的 RC.1 桌面端。**运行 `dsh plugin --profile desktop` 前，先打开一次桌面端完成初始化，等当前任务结束后完全退出桌面端。** 只使用 Web 端时，将两处 `desktop` 换成 `web`，无需先初始化桌面端。

~~~powershell
dsh plugin --profile desktop add "link:C:\DSH-plugins\dsh-skin-groups-0.6.5"
dsh plugin --profile desktop list --depth 0
~~~

4. 安装后重新打开对应的 DSH 客户端或重启 Web 服务。在「插件」确认版本，并在「设置 → 皮肤组」检查原有绑定。使用 `link:` 安装后请保留解压目录。

**回退**时使用与旧版匹配的宿主，在相同 profile 重新指向原目录。若还要恢复设置，先备份当前数据，再在 DSH 退出后还原升级前的数据。仅卸载插件可执行 `dsh plugin --profile desktop remove dsh-skin-groups`。

### 可选示例：鲸鱼女仆·随时待命

安装插件不会自动导入皮肤，也不会替你绑定预设或更换默认组。

1. 下载 [汐立绘包 ZIP（最新署名）](https://raw.githubusercontent.com/Rafistiev/dsh-skin-groups/main/skin/whale-maid-ready-for-duty-current.zip)。皮肤组与此立绘包由 **Rafistev** 制作；适用 **CC BY-NC-SA 4.0**，保留 ZipZipPipe 与上善无形的署名。详见 [汐立绘包与原帖](skin/README.md)及[素材署名与许可](ASSETS-LICENSE.md)。
2. 在「设置 → 皮肤组」导入 ZIP，不用解压；确认「启用皮肤组」已打开。
3. 在「设置 → 皮肤组 → 按预设绑定皮肤组」找到想用立绘的 Agent 预设（Preset），在该预设右侧选择「鲸鱼女仆·随时待命」。用同一个 Preset 打开新会话，确认背景和立绘已显示。无需改「默认皮肤组」；关闭「启用皮肤组」可恢复原生外观。

## Agent 如何切换表情

启用立绘并绑定到当前预设后，Agent 可按权限调用 `switch_scene`。背景包和纯品牌包无需配置立绘。角色、图片、动作和自动切换规则均由皮肤包或用户指定。

- 闲聊时可随语境换图。执行任务和汇报进度时不主动切换。等本轮业务工具全部结束，可在最终汇报前按需切换，整轮最多一次。用户明确要求时按权限处理，正文无需解释换图。
- 调用次数由提示词引导，插件不设硬性计数。手动选择、自动切档和互动沿用各自规则。摸头计数的含义随实际广播送达。
- 以当前会话最新目录为准。原生工具可用 `switch_scene({ file: "cha_shy" })`，PTC 在 `run_code` 中用 `await tools.switch_scene({ file: "cha_shy" })`。将示例名换成目录中的名称。
- `applied=true` 表示已显示，`deferred=true` 表示仍待确认。`previous` 记录同会话、同皮肤组上次成功的 Agent 主动选择，手动与自动切换不更新它。

详见[自动切档指南](docs/自动切档指南.md)与[本机表情脚本](docs/表情脚本.md)。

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

安装机制见 [DSH 官方打包文档](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/develop/basic/publish.zh.md)。

## 开发与验证

在源码根目录运行以下命令，需 Node.js 20 或更高版本。基准测试使用临时皮肤库。

~~~sh
npm test
npm run benchmark
node scripts/validate-skin.mjs skin/whale-maid-ready-for-duty-current.zip
~~~

以下两项单独运行。第一项使用 RC.1 安装目录中的 Electron 和宿主模块，第二项使用本机的 Playwright Core 与 Chromium，后者模拟宿主页面结构。

~~~sh
node scripts/verify-policy-runtime.mjs "<DSH resources/app.asar 路径>"
node scripts/verify-import-browser.mjs "<playwright-core 目录>" "<Chrome 或 Chromium 可执行文件>"
~~~

## 贡献与许可

感谢 [wangyuanchuan2022](https://github.com/wangyuanchuan2022) 在 [PR #1](https://github.com/Rafistiev/dsh-skin-groups/pull/1) 提供主题隔离、立绘布局、资源读写、ZIP 校验和测试改进。0.6.5 基于 [cbcf535](https://github.com/Rafistiev/dsh-skin-groups/commit/cbcf535c2aaafba28cad305d81e5c1af4f9f1f16) 整合通用部分。

插件代码和文档采用 [MIT](LICENSE)。示例皮肤及图标遵循 [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/)。皮肤组与汐立绘包由 **Rafistev** 制作发布，形象二创为 **ZipZipPipe**，角色原型为 **上善无形** 的「溟月」。使用或改编时请保留[素材署名、原帖链接与许可说明](ASSETS-LICENSE.md)，仅限非商业使用，改编发布须注明修改并沿用相同许可。
