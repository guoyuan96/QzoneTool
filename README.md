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

## 启动自检 / 渲染测试 + 全局错误弹框（2026-12-21）
- `npm run build && npm run test:render`：无头 Electron 真加载 `renderer-dist/index.html`（隐藏窗口、桩掉 `window.api` 不登录不联网），断言 DOM 含扫码登录/选择相册等关键文字、无 console error、无全局错误弹框；白屏或致命错误 exit 非 0。跨平台：Linux 无显示器自动套 xvfb-run，Mac 直接跑、无需 xvfb。发版/打包前建议 test + build + test:render 三连全过再打包。
- 全局错误弹框：启动/渲染期致命错误（window error、未处理 Promise 拒绝、Vue 渲染错误、mount 异常）会弹框显示原因，并追加写 `userData/logs/client-error.log`；登录/下载等业务错误仍走界面状态行和原弹框。写 log 依赖主进程 `qzone:client-error` IPC，需重新打包一次后生效（打包前热更新的新界面只弹框不写 log）。

## 2026-12-21 登录信息文案 + 二维码清晰度
- 保存的是什么：扫码登录成功后，主进程把 QQ 号和登录 cookie（uin/p_skey 等）保存在本机 `userData/qzone-session.json`（权限 600），下次打开在已登录账号列表点选、验证有效就免扫码进相册；点「退出登录」/关 App 都不删除。界面/日志只显示 cookie 名称和长度，真值不显示。
- 文案：没保存过/已过期，登录状态只显示「未登录」；有保存显示保存路径并验证。不再出现「无有效已保存 cookie」或冗长提示。主进程文案需重新打包一次生效，界面文案热更新。
- 二维码：腾讯 ptqrshow 返回的 PNG 原图（不是本 App 生成的），原始尺寸较小。此前界面硬拉到 280px 放大插值变糊；现按原始尺寸显示（width/height auto）+ `image-rendering:pixelated`，登录信息框会记录腾讯返回的原始宽高。

## 2026-12-21 登录状态只显示未登录
- 打开 App 未登录时，状态行和登录信息只显示「未登录」，删冗长提示；同一条登录信息实时推送与恢复兜底重复到达时去重，只显示一行。界面热更新，主进程文案需打包一次。
- 2026-12-21 数据目录统一：`~/Library/Application Support/QzoneTool/`（session/日志索引/logs），旧 `qzone-tool` 一次性迁移（session 保持0600），旧目录保留。主进程改动需打包。

## 2026-12-21 已登录账号列表 + 扫码并存、退出保留（用户明确要求，取代此前「退出删除」）
- 登录页展示**已登录账号列表**（QQ 号 + 上次登录时间），点「进入相册」验证有效就免扫码直接进相册列表；顶部和登录页都显示当前已登录 QQ 号，扫码登的哪个、免扫码读的哪个都明确展示，不会不知道登的谁。
- **扫码登录入口保留**，与账号列表并存：点「开始扫码登录」真扫码（扫哪个 QQ 登哪个），成功后加入/更新已登录账号列表；过期账号重新扫码即更新该账号。
- 账号存 `qzone-session.json`（`{currentUin,accounts:[{uin,cookies,updatedAt}]}`，兼容旧单账号格式），权限 **600**（只有本机当前用户能读写，防其他账号读走 cookie 真值）；界面只拿到 QQ 号/时间，cookie 真值不出主进程。**点「退出登录」和关 App 都不删除**，退出只清当前界面登录态并往日志追加一段。
- 只有某账号 cookie 过期、相册接口明确报未登录（code -3000 等）时才提示「QQ xxx 登录已过期，请重新扫码」，账号仍留在列表并标已过期；网络/其它接口失败不误报过期。
- 日志**不退出删**：`logs/QQ号_时间戳.log` 和 `client-error.log` 只追加、永不自动删；日志也设 600（含 QQ 号/IP/相册数据，cookie 已脱敏）。日志索引 `qzone-log-index.json` 也是 600、退出不删。
- 主进程/preload 改动，需打包一次生效；界面热更新（旧包无账号接口时列表为空、扫码照常）。
