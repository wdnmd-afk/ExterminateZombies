# 首页按钮错位修复

用户报告首页 UI 错位。真实浏览器复现：普通首页的整备按钮与第一排功能按钮重叠 8 个逻辑像素；挂起战局后重叠扩大为 21 像素，最后一排按钮几乎贴上页脚。

`MainMenuScene.createMissionPanel` 改为由同一组面板尺寸计算位置。主按钮与功能网格保留 8 像素间距，功能行间距 8 像素、列间距 14 像素。挂起战局时「继续游戏」和「进入整备」并排，功能网格的位置保持稳定；标题、按钮左右边缘统一对齐。

## 验证

- 使用既有 Chrome/CDP 和 Vite，无依赖安装或存档注入。
- 修复前后分别运行 `scripts/cdp-main-menu-layout.mjs`，覆盖 1920×1080、1366×768、960×720，三个关卡分页及挂起战局状态，共 7 个布局快照。
- 修复后按钮重叠数均为零，文字位于按钮内，最后一排与页脚保持至少 8 像素距离。已人工查看宽屏首页和窄屏挂起状态截图。
- 真实鼠标点击整备、无尽、狂潮、通道、武器库、怪物图鉴、设置和制作许可入口均进入对应场景；实际开局、暂停回主页、进入整备返回后继续原战局通过。
- 浏览器异常与失败请求均为零；`pnpm exec vite build` 成功；`git diff --check` 通过。本轮未重跑已有 Phaser 类型兼容错误的完整类型检查。
- 测试浏览器与服务器已关闭。此前通道玩法改动保留在工作区。

[修复前布局数据](evidence/2026-11-10-main-menu-layout/menu-before-r01/layout-report.json) · [修复后布局数据](evidence/2026-11-10-main-menu-layout/menu-fixed-r01/layout-report.json)

[宽屏首页截图](evidence/2026-11-10-main-menu-layout/menu-fixed-r01/menu-wide.png) · [窄屏挂起状态截图](evidence/2026-11-10-main-menu-layout/menu-fixed-r01/menu-resume-narrow.png)
