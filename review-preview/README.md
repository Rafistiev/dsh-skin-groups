# PR #1 对接试用

这是供讨论的 0.7.0-pr1.1 试用稿，不是正式发布。兼容 DSH 0.3.0-rc.3。建议用单独的测试 profile，不替换日用安装。

1. 下载同目录的 [插件 TGZ](./dsh-skin-groups-0.7.0-pr1.1.tgz)，解压。在 DSH 第三方插件安装界面选择解压后含 package.json 的目录。
2. 单独下载 [动态汐皮肤 ZIP](../skin/whale-maid-ready-for-duty-portrait-rig-v1.zip)，在 设置 → 皮肤组 直接导入 ZIP，并在「按预设绑定皮肤组」选择测试 Preset。若测试 profile 已有同 ID 旧包，请先备份。
3. 重新打开 DSH 网页查看开场；开场可用点击/按键跳过。模型与账户不是看开场的先决条件。

[制包接口拟稿](../docs/立绘动态接口-v1.md) · [素材署名与许可](../ASSETS-LICENSE.md)

汐立绘沿用 CC BY-NC-SA 4.0。原 PR 的开场线稿与动态标定署名 wangyuanchuan2022；本稿只改变接入方式。源码基线 48e13232435ee42b3665bf7b133534699982ef6e。插件 TGZ 的 SHA-256 为 2FE4325A7C93FBF3F1FF7B758FF65BF92FF2AC6EA58242BF063FC34A9B98E8E4。