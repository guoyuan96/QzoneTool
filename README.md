# QQ空间相册下载（Electron + Vue3 跨平台桌面版）
Mac / Windows 同一套界面：一比一复刻原 Python 版布局（灰色四页签 扫码登录/选择相册/下载/失败项），图标为原黄色五角星。
## 运行
```bash
npm install
npm start
```
## 打包（不签名，本地/发给熟人右键打开）
```bash
npm run pack   # electron-builder 出 dmg / nsis exe，未签名会被系统拦截提示
```
## 功能
- 二维码直连登录（ptqrshow/ptqrlogin，过期自动刷新），无内嵌浏览器
- 相册分页表格（每页10个，实线边框），全部相册复选框，未登录弹框「请先扫码登录」，未登录显示5行空表格
- 下载：分页流式处理、恒定内存、有界并发、.part 断点续传、本地已有跳过、每册完成立即校验并累计失败数
- 失败项：≤100 逐个列相册/完整路径/原因/地址并可导出，>100 按相册汇总，全部重新下载；无原图地址不拿预览图冒充成功

## 界面热更新（2026-12-21）
- 照 proxy-app/ClashData 机制：启动优先加载桌面源码目录 `~/Desktop/QzoneTool/renderer-dist/index.html`（比打包内新才用，旧的不盖新包）；`fs.watch` + 2 秒轮询 mtime/size，变化后等 600ms 自动 `loadFile` 刷新。
- 改界面不用重新打包：`vite build` 后把 `renderer-dist/`（assets 先、index.html 最后）同步到桌面源码目录，运行中的 App 自动刷新。主进程 `main.js`/`preload.js` 改动仍需重新打包/重启。注意刷新会重载界面，登录态在主进程/session 文件里，不受影响。
- 路径可用环境变量 `QZONE_RENDERER` 覆盖（指向 index.html）。`package.json` 的 `build.files` 已含 `renderer-dist/**`，无需改。

## 2026-12-21 点 X 不退出
- macOS 点窗口 X 只关窗口、不退出 App，点 Dock 图标经 activate 重开/唤回窗口；真正退出走 Cmd+Q 或 Dock 右键退出。主进程改动，需重新打包一次后生效，界面热更新机制不变。

- 2026-12-21 构建目录防递归膨胀（全 App 统一）：vite（界面构建，类似 webpack 的打包器）输出只用 `renderer-dist/`，electron-builder（把 Electron 打成 .app/.dmg）输出只用 `release/`，`build.files` 只收 `renderer-dist/**` 并明确排除 `!dist/**`、`!release/**`。原理：两者若同用 `dist/` 且 files 含 `dist/**`，builder 生成 `dist/mac-arm64/*.app` 的同时会把这个半成品 .app 当普通文件塞进 app.asar，下一轮再把上一轮的塞进去，体积滚雪球（摄像头实测 asar 268MB），还会损坏 preload/main。打包命令相应改为 `cp -R release/mac*/*.app ~/Desktop/`。旧 `dist/` 只是历史打包产物，不再使用，可移废纸篓。

## 版本号 / 检查更新 / DMG（2026-12-21）
- 当前版本 v1.0.0，唯一来源 `package.json` 的 `version`；界面显示版本号。
- 「检查更新」手动触发：查 GitHub 仓库 `guoyuan96/QzoneTool` 的 Releases 最新版并比对版本号；有新版显示「打开下载」下 DMG 手动安装。仓库私有/未发 Release 时接口 404，界面如实提示未找到公开版本，不假装最新。不自动下载安装（未签名自动更新会被 Gatekeeper 拦）。
- DMG：electron-builder mac target 为 dmg+zip，产物名带版本号和架构，`npm run pack` 在 `release/` 生成 DMG（本地打包不发布）；`npm run dist` 额外发布到 GitHub Releases（需 GH_TOKEN）。
- 发版流程：改代码 → `npm test` 全过 → 升版本号 → 打包真机验证 → 推 GitHub → 打 tag 发 Release 并上传 DMG。

- 2026-12-21 改名：桌面源码文件夹 `qzone-downloader` → `QzoneTool`，GitHub 仓库 `QzoneDownloader` → `QzoneTool`；热更新路径、检查更新仓库名、package name 同步。appId 不变。打包：`cd ~/Desktop/QzoneTool && npm install && npm run pack && cp -R release/mac*/*.app ~/Desktop/`（先 Cmd+Q）。
