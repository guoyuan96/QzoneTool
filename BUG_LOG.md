# BUG_LOG
- 2026-12-20 Electron+Vue3 重做：解决 tkinter 灰底/聚焦高亮/页签缩放/直角按钮/配色问题；圆角按钮、清新绿、页签等大不缩放、并发框不自动选中。
- 复用 Python 版逻辑：二维码直连、原图地址优先选含 /b&bo=、本地已有算跳过不算失败、失败=对比后确实缺失、每册立即校验累计、断点续传 .part+Range。
- 未签名打包会被 Gatekeeper/SmartScreen 拦截，正式分发需开发者账号签名公证。
- 一比一复刻原 Python 版：灰色页签四步、登录页、相册表格分页+全部相册、下载页并发/进度/日志、失败项页，QR 弹窗。去掉统一绿色配色，图标用原黄色五角星 icon.png。
- 2026-12-20 扫码二维码弹窗无倒计时、一直等待不自动关闭（主进程固定轮询 180 秒）：弹窗显示倒计时，默认 10 秒，登录页「扫码倒计时（秒）」可设 5-180 并存 localStorage（qzone-qr-countdown-sec）下次记住；超时自动关弹窗、取消主进程轮询，状态行提示扫码超时请重新点击登录。秒数经 preload 传主进程，deadline 与倒计时对齐兜底停轮询；成功/手动关闭/超时均清定时器，渲染层 loginSeq 与主进程 loginGen 代次失效旧结果，防旧回调覆盖状态/重复弹窗、立即重扫不受旧轮询干扰；二维码过期（code 65）自动刷新保留且不重置倒计时。
- 2026-12-20 无退出登录、cookie 有效期内重复扫码、相册与接口返回对不上无法排查：登录成功后 cookie+uin 存 userData/qzone-session.json（0600），启动和点「开始扫码登录」先用相册接口验 cookie，有效直接进相册页不扫码，失效才扫码；登录页加「退出登录」，清 cookie/会话文件/相册与失败项，可换账号。相册接口改为返回 {albums,raw,rawText}，raw 为 JSON 原数据未过滤；提取合并 albumListModeClass/albumListModeSort/albumList 三处并按 id 去重（只取分类会漏仅在其它列表出现的相册），字段兼容 albumName/topicId/picNum 等。相册页表格下展示接口原数据：返回相册数、表格数是否一致、各相册名与照片数、完整 JSON 原文滚动框；表格与原数据同源提取，接口没返回的相册（如隐私相册）会在原数据里直接看出来是接口问题还是程序问题。
- 2026-12-20 扫码假登录成功、QQ 号补零：ptqrlogin 返回 code 0（手机已确认）就直接报登录成功，不验 cookie，check_sig 的 302 跳转也没跟，p_skey/uin 可能根本没拿到，相册接口原数据返回未登录却已切到相册页。改：get() 跟随重定向并逐跳收 Set-Cookie；code 0 后走 check_sig，必须拿到 uin 且有 p_skey/skey，再调相册接口验证 code===0，三步全过才 saveSession 并返回 ok+albums+raw；任一步失败清会话、返回具体原因（cookie 缺失/接口 code），界面显示登录失败不切页，接口原数据保留可排查。QQ 号 cookie 是 o+十位补零，normalizeUin 去 o 和前导零（九位正常显示九位、不补零），旧会话加载和界面显示同样处理，hostUin 用真实号码。
- 2026-12-20 扫码确认后窗口立即关闭、拿不到 cookie：倒计时（默认10秒）同时管等待扫码和确认后验证，用户在手机点确认时窗口被超时关掉并 cancelLogin，主进程还没走完 check_sig 拿 cookie 就结束，相册接口返回未登录（code -3000）。改分三阶段：waiting 等待扫码按设置倒计时超时关窗；scanned 已扫码（code 67）主进程 deadline 与渲染层倒计时都延长 60 秒给手机确认；verifying 已确认（code 0）主进程先发 login:phase，渲染层停倒计时、窗口保持打开、关闭按钮禁用显示「验证中…」，等 check_sig 拿到 cookie 且相册接口验证 code===0 成功才关窗切相册页。三种关闭分清并带 closeReason：timeout 超时自动关（扫码超时/扫码后未确认文案不同）、manual 手动关、success 验证成功关；verify-failed（cookie 缺失/接口未登录/check_sig 请求异常）不关窗，留窗显示具体原因由用户手动关，接口原数据保留排查。check_sig 请求异常也捕获返回原因，不再让 login 抛错被渲染层笼统关窗。

## 2026-12-20 扫码成功仍 -3000 未登录：与 Python 版逐项对齐
- 对照 ~/workspace/qzone-fix/login.py + qzone.py：ptqrlogin 参数 js_ver 改回 20032614、去掉 Python 没有的 pt_3rd_aid；UA 对齐 Chrome/126.0；check_sig 地址按 Python 取 ptuiCB 第三个字段（原正则找含 check_sig 的引号串）。
- cookie 改域名 jar（同 Python cookiejar）：记录 Set-Cookie 的 Domain，只向匹配域名发送。原实现把 qrsig/pt_login_sig 等所有 cookie 发给所有域名，与 Python 行为不一致。
- check_sig 后访问 user.qzone.qq.com/<uin> 建立 pt4_token，相册接口验证失败隔 1 秒重试一次；相册接口 t 改秒（同 Python，原为毫秒）。
- 验证失败原因带已拿到 cookie 名称列表，便于排查 p_skey 是否真拿到。
- VM 网络访问 QQ 接口超时，无法实测扫码；vite build 通过。

## 2026-12-20 扫码成功仍 -3000（第二次逐行对比 GitHub 原 Python）
- 对比对象：qzone-fix 与 qzone-push 的 login.py 完全一致（diff 为空），即 GitHub 版；qzone.py list_albums 同步核对。
- 真原因：Python 登录阶段用 http.cookiejar 按域名发 cookie，但登录完成后 _cookie_dict() 把 jar 全部 cookie 摊平成 dict，qzone.py cookie_dict_to_header() 不分域名全部发给相册接口。Electron 旧版相册接口也按域名过滤（cookieMeta），check_sig 跳转中窄域名/无 Domain 的 p_skey 到 user.qzone.qq.com 被过滤，接口返回 code -3000。且旧版 cookie 按名字摊平存储，任一域名同名删除/空值 cookie 会覆盖好值；Python jar 按域名|路径|名字分开存。
- 修复：真 jar（域名|路径|名字，过期/Max-Age=0 只删该条）；登录阶段按域名匹配发送（同 cookiejar），相册/照片接口摊平全部发送（同 qzone.py）；删掉 Python 没有的登录后访问 user.qzone.qq.com/<uin>（可能改写 cookie）；UA 与 login.py 逐字一致（补 (KHTML, like Gecko)），相册/照片 UA 改回 Python 的 Mozilla/5.0；login_sig 做 encodeURIComponent（同 urlencode）；二维码校验 PNG+qrsig（同 _fetch_qr）；轮询单次失败等 2 秒继续（同 _poll）；重定向上限 5→10（同 urllib）；parseJson 补 clean_control_chars（同 parse_qzone_json）。
- 验证：node --check 通过；jar 单元测试通过（host-only p_skey 在 flat 模式发出、jar 模式被过滤复现旧 bug、异域名删除不覆盖）；vite build 通过。无 QQ 账号，扫码全流程需真机打包实测；若仍失败，失败原因里带已拿到 cookie 名称列表，可看 p_skey 是否在列。

## 勾选了下载仍报没选中（2026-12-20）
- 现象：登录成功，勾全部/单个、表格下载和下载页按钮都报错下不了。
- 原因：勾选按相册 id 存对象（原 Python 是与相册平行的下标 BooleanVar 数组 album_vars），id 异常即对不上；且把 Vue 响应式代理对象直接经 IPC 传给主进程，过不了 Electron 结构化克隆，两个下载入口都死。
- 修复：checked 改下标数组（applyAlbums 初始化、全部相册全填、单册下载按下标、删除同步 splice）；下载/重下/导出传普通对象副本；下载按钮显示已选数量可核对。

## 下载报 ERR_INVALID_PROTOCOL http 不支持（2026-12-20）
- 现象：登录/相册正常，点下载整批失败：`Error invoking remote method 'qzone:download': TypeError [ERR_INVALID_PROTOCOL]: Protocol "http:" not supported. Expected "https:"`。
- 原因：照片原图地址接口返回的是 http://，原 Python aiohttp 同时支持 http/https 并跟随重定向；Electron 主进程只 require https，https.get('http://...') 同步抛错，异常穿透 Promise.all 打死整批下载（不是单张失败）。
- 全流程再对照原 Python（login.py/qzone.py，qzone-fix 与 qzone-push 一致）修复：main.js 按协议选 http/https 模块、支持协议相对地址；get() 与 downloadOne 都跟随重定向（get 逐跳收 cookie 不变）、加超时（接口30秒/下载120秒，同 Python）；downloadOne 任何单张失败只记失败带原因绝不 reject，退避改回 Python 的 1秒/3秒、<100字节算空文件、UA 改回 Python 下载的 Mozilla/5.0；文件名改回 Python 逐字格式（序号4位补零、ext 只 png/gif/jpg、shoottime 清理、为空不加下划线），否则与 Python 已下载的本地文件对不上号会重复下载；并发数钳制 1-32 防 0/NaN 死循环。
- 界面颜色区分：接口原数据 JSON 框语法高亮（键名蓝紫、字符串绿、数字橙、true/false/null 红，先转义防原数据破坏页面），一致绿/不一致红；失败项框逐项上色（相册蓝、原因红、地址紫、序号灰），超100张汇总同样上色；下载日志每册完成行失败0绿、有失败黄。
- 验证：本地 http 服务器实测 downloadOne 的 http 直下/302重定向/.part断点续传均 ok，坏协议只 resolve fail 不抛错；vite build 通过。无 QQ 账号，真实相册下载需打包实测。

## 登录页下半空、登录过程看不见（2026-12-20）
- 现象：扫码登录成功后登录页下半部分是空的，二维码地址、扫码请求、回调、拿到哪些 cookie、接口返回什么都看不见，出问题没法排查。
- 修复：登录页下半加「登录信息」富文本滚动框（300px、自动滚到底、带颜色：地址紫、cookie 绿、成功绿、警告黄、失败红、普通信息蓝标签）。主进程 login:trace 逐条推送：登录页地址、二维码地址(ptqrshow)、扫码请求地址(ptqrlogin，只记第一次防轮询刷屏)、扫码返回 code 变化(66/67/65/0)、回调地址(check_sig)、各阶段 cookie 名称、登录账号、相册接口请求与返回 code/相册数、成功/失败/超时/手动关闭原因；已保存 cookie 复用和失效也记录。每次点登录清空重记，退出登录清空。
- 脱敏：cookie 值一律不显示，只显示名称=****(长度位)；URL 中 sig/token/key/g_tk 等参数值打码为 ***，p_skey 等真值不进界面。登录/会话返回值带 trace 快照兜底。
- 验证：node --check main.js/preload.js 通过；maskUrl 打码实测（ptqrtoken/login_sig/sig/g_tk 均变 ***）；vite build 通过（10 modules）。无 QQ 账号，扫码全流程需打包实测看信息框逐条出现。

## 登录信息只在界面、关掉就没了（2026-12-20）
- 需求：登录信息、cookie 信息、相册列表、接口 JSON 原数据、失败列表全部写入新建 .log 日志；文件名用当前 QQ 号加当前日期时间戳拼成唯一文件名；退出登录时写入；同一人重复登录追加、不覆盖。
- 实现：日志放 userData/logs/，首次登录成功（扫码或 cookie 复用）按 `QQ号_YYYYMMDDHHmmss.log` 定文件名并记进 userData/qzone-log-index.json，同一 QQ 重复登录复用同一文件。退出登录时主进程用 fs.appendFileSync（追加 open 'a'）把本次全部信息写入：登录信息框逐条、cookie 信息、相册列表、相册接口 JSON 原数据、失败列表（渲染层当前失败项经 preload 传主进程，下载/重下结果主进程也留存兜底）；写完才清会话，界面状态行显示日志完整路径。登录信息框里也有一条日志文件路径。
- 脱敏：cookie 值不进日志，只记名称=****(长度位)、域名、路径；URL 里 sig/token/g_tk 等在登录信息里已打码。p_skey 真值写进明文日志等于把登录凭证落盘，谁拿到文件谁能冒充登录，所以不写。
- 验证：node --check main.js/preload.js 通过；假 Electron 环境实测退出写日志：文件名符合 QQ号_14位时间戳.log、五段齐全、失败项写入、cookie 脱敏无真值；模拟同一 QQ 重复登录再退出，复用同一文件、退出记录 1 条变 2 条、旧内容保留，证明追加不覆盖。vite build 未跑（见汇报说明），真实扫码/相册/下载后退出需打包实测日志内容。

## .log 首行加 QQ号与三个 IP、追加虚线分割（2026-12-20）
- 需求：log 第一行写入 QQ号 + 公网IP + 局域网IP + 代理IP；追加时也要写，并用虚线分割线区分；第一次写入不加分割线。
- 实现：writeLogoutLog 改异步，每段第一行固定 `QQ号：… 公网IP：… 局域网IP：… 代理IP：…`。公网IP 用 Node https 直连 ipify/icanhazip（不走系统代理，超时4秒、失败写「未获取到」）；局域网IP 取 os.networkInterfaces 非内部 IPv4（多个逗号拼接）；代理IP 先 session.resolveProxy 判断，有代理才用 Electron net（走系统/会话代理）请求 ipify 拿代理出口 IP，无代理写「无代理」，获取失败写「未获取到」。写入前查日志文件是否已存在且非空：第一次写入不加分割线、首行即文件第一行；追加时先写一行虚线（`- - - …`）再写首行。原 `===` 标题行去掉，避免首行不是 QQ/IP 行。
- 验证：node --check main.js 通过；假 Electron 环境模拟同一 QQ 两次退出：同一日志文件、第一次无分割线且第一行含 QQ号/公网IP/局域网IP/代理IP、第二次追加出现 1 条虚线分割线且首行共出现 2 次、cookie 真值仍不泄漏。真实代理环境（小火箭/Surge 系统代理）下代理出口 IP 需打包后在 Mac 上退出登录实测。

## 2026-12-21 界面热更新（照 proxy-app）
- main.js 新增 extDist 热更新：启动优先加载 `~/Desktop/qzone-downloader/renderer-dist/index.html`（mtime 不旧于打包内才用），fs.watch+2 秒轮询 mtime/size，变化等 600ms 自动 loadFile；环境变量 `QZONE_RENDERER` 可覆盖路径。界面改动同步 renderer-dist 到桌面源码即自动刷新，不用打包；main.js/preload.js 改动仍需打包。登录态在主进程与 session 文件，界面重载不丢登录。
- 验证：node --check 通过；假 electron 驱动真 main.js，外部 index.html 变更后自动二次 loadFile；vite build 通过（index.html 368B、js 84001B、css 3239B，hash 与桌面既有产物一致）。桌面源码 main.js/README/BUG_LOG/renderer-dist 已同步并回读核对。未验证：打包后真机运行中热刷新（需重新打包一次让热更新代码进包，之后界面改动免打包）。

## 2026-12-21 点 X 不退出
- macOS 点窗口 X 只关窗口、不退出 App，点 Dock 图标经 activate 重开/唤回窗口；真正退出走 Cmd+Q 或 Dock 右键退出。主进程改动，需重新打包一次后生效，界面热更新机制不变。

- 2026-12-21 构建目录防递归膨胀（全 App 统一）：vite（界面构建，类似 webpack 的打包器）输出只用 `renderer-dist/`，electron-builder（把 Electron 打成 .app/.dmg）输出只用 `release/`，`build.files` 只收 `renderer-dist/**` 并明确排除 `!dist/**`、`!release/**`。原理：两者若同用 `dist/` 且 files 含 `dist/**`，builder 生成 `dist/mac-arm64/*.app` 的同时会把这个半成品 .app 当普通文件塞进 app.asar，下一轮再把上一轮的塞进去，体积滚雪球（摄像头实测 asar 268MB），还会损坏 preload/main。打包命令相应改为 `cp -R release/mac*/*.app ~/Desktop/`。旧 `dist/` 只是历史打包产物，不再使用，可移废纸篓。

## 2026-12-21 版本号/检查更新/DMG
- 此前有版本号但界面不显示、无检查更新、DMG 产物名不带版本且无发布配置。现界面显示 v1.0.0，手动检查更新查 `guoyuan96/QzoneDownloader` Releases（私有/无 Release 时 404 如实提示），DMG 配置补齐。单测补版本号比对与 404/新版/最新版判定（假 fetch）。
- 2026-12-21 改名 QzoneTool（不是 QzoneDownloader）：文件夹/仓库/热更新路径/检查更新同步改名，旧名仅保留在本日志历史条目中；appId 不改。主进程路径改动需打包一次。

## 2026-12-21 启动自检/渲染测试 + 全局错误弹框
- 问题：界面白屏/启动期 JS 致命错误此前无声无息（无弹框、无日志），打包前也没有真渲染验证，`npm test` 只测纯函数、测不出白屏。
- 渲染测试 `scripts/render-check.cjs`（`npm run test:render`，先 `npm run build`）：双模式单文件——node 下是启动器（Linux 无 DISPLAY 自动套 `xvfb-run -a`，Mac/Windows 直接拉 Electron、无需 xvfb；`ELECTRON_BIN` 可覆盖二进制路径），Electron 下是自检本体：`show:false`+`backgroundThrottling:false` 真加载 `renderer-dist/index.html`，临时 preload 桩掉 `window.api`（不登录不联网，session 返回未登录），收集 console error，断言 DOM 含「第一步：扫码登录/第二步：选择相册/开始扫码登录/登录信息」、#app 非空、无全局错误弹框；白屏/缺标记/console error/错误弹框 exit 1，超时/加载失败 exit 2。
- 全局错误弹框 `src/main.js`：入口 try/catch mount + `window error` + `unhandledrejection` + Vue `errorHandler`，致命错误 DOM 弹框（#qzone-global-error，textContent 渲染防注入、同错误只弹一次）显示来源/原因/堆栈，并经新增 `qzone:client-error` IPC（preload `api.clientError`）追加写 `userData/logs/client-error.log`（append-only、字段截断）。现有 .log 是按 QQ 号退出登录才写的、登录前崩了没处落，故新开 client-error.log。业务错误（登录/下载失败等）仍走 App.vue 状态行/原弹框，不进全局弹框。
- 打包注意：`main.js`/`preload.js` 改动需重新打包一次，client-error 写 log 才生效；打包前新界面经热更新先到时只弹框、不写 log（`window.api?.clientError?.()` 兜底不报错）。`scripts/` 不进 `build.files`，不影响包体积。
- 验证：`npm test` 7/7；`npm run build` 通过（js 88.70 kB）；`npm run test:render` PASS（标记齐全、console error 0、无错误弹框；VM 里本工程 electron dist 未装全，用同版本 33.4.11 的 proxy-app 二进制经 ELECTRON_BIN 实跑，Mac 上 npm install 后默认路径即可）；反向注入启动 throw 后自检 FAIL exit 1 且错误弹框真出现，恢复构建后 PASS；假 Electron 驱动真 main.js 调 client-error handler 两次，client-error.log 追加两条不覆盖。未验证：Mac 真机打包后弹框与写 log（需打包实测）。

## 2026-12-21 打开提示已保存 cookie / 二维码模糊
- 现象：打开 App 登录信息显示「已保存 cookie / 无有效已保存 cookie，需要扫码登录」，用户不知道保存了什么、谁保存的；扫码二维码模糊失真。
- 根源：cookie 是扫码成功后 saveSession() 写入本机 userData/qzone-session.json 免重复扫码，但 checkSession 文案只说「已保存 cookie」不解释来源/位置/删除方式，没保存过也这么说，误导。二维码是腾讯 ptqrshow 返回 PNG 原图，App.vue 写死 width=280 放大显示，插值模糊。
- 修复：文案分清没保存过/有保存（带路径）/已过期/已保存（退出登录删除）；二维码去掉 280 拉伸，按原始尺寸 + pixelated 显示，主进程记录 PNG 原始宽高。界面热更新，主进程文案需打包一次。

## 2026-12-21 登录状态重复两行 + 冗长提示
- 现象：打开 App，登录信息同时间出现两行相同的「登录状态 本地没有保存过登录信息…请点击开始扫码登录…」，且文案太长。
- 根源：checkSession 的 trace 一边经 login:trace 实时推送，一边随 session 返回值兜底；渲染层先收到返回值时监听事件还没到，兜底先推一条，实时事件随后又推同一条，无去重故重复。
- 修复：pushTrace 对相邻同 time/label/text/kind 的同条记录去重；没保存过/已过期时主进程只记「登录状态 未登录」，界面状态行与空框也只显示「未登录」，删冗长提示。界面热更新，主进程需打包一次。
- 2026-12-21 数据目录统一：`~/Library/Application Support/QzoneTool/`（session/日志索引/logs），旧 `qzone-tool` 一次性迁移（session 保持0600），旧目录保留。主进程改动需打包。

## 2026-12-21 原型图「权限600退出即删」易误读
- 现象：原型图一句话把 session 与日志挤在一起，用户以为下载日志也权限600、退出即删。
- 核对代码：`clearSession()` 只 `unlinkSync(sessionFile())`；日志 `appendFileSync` 只追加，无任何删 .log 代码。原型图表述误导，非代码误删。
- 修复：原型图/README 分开写清；session 写入后补 chmod 0600（writeFileSync mode 对已存在文件不生效）；日志追加时 mode 0600+chmod。单测新增回归。主进程改动需打包，未真机验证。

## 2026-12-21 已登录账号列表 + 扫码并存、会话退出保留（用户明确要求）
- 需求：不想让 QQ 登录会话退出即删；界面必须展示已登录 QQ 账号（扫码的、免扫码读的都要明确是哪个 QQ）；已登录账号做成列表，点选直接进入相册列表；保留扫码登录入口新增账号，两者并存。
- 根源：旧 `clearSession()` 在退出登录、扫码开始、扫码验证失败时都 `unlinkSync(sessionFile())`；且只存单账号、打开自动复用，界面除一行 QQ 号外无账号列表，点扫码还会被免扫码复用挡住、加不了新账号。
- 修复：`qzone-session.json` 改多账号 `{currentUin,accounts:[{uin,cookies,updatedAt}]}`（兼容旧单账号，权限600，界面只拿 QQ 号/时间）；`clearRuntimeSession()` 只清内存、永不删文件，退出/关 App 保留全部账号。登录页账号列表点「进入相册」验证有效免扫码进相册，过期（接口明确未登录 code -3000 等）提示「QQ xxx 登录已过期，请重新扫码」并在列表标已过期，网络失败不误报；扫码入口保留且真扫码，成功加入/更新列表。顶部徽标+登录页明示当前已登录 QQ。原型图/README 同步去掉「退出即删/退出删除」（历史条目保留，本条为现行规则）。
- 验证：见本次单测/构建/渲染结果。主进程/preload 改动需打包一次生效，未真机验证（多账号点选、过期提示、退出重开列表需真机实测）。

## 2026-12-22 全量代码扫描修复（#bug #内存泄漏 #错误提示 #优化）
- 主进程：热更新选包由 `mtime(extDist)>=mtime(distFile)` 改为“桌面 renderer-dist 存在即优先，加载失败退回包内”，并按 index.html 内容 SHA-1 判变（此前打包后包内 mtime 更新会把桌面界面判旧，热更新失效）；`qzone:export-failed` 补 try/catch，返回 `{ok,path,error,canceled}`（写盘失败/取消有明确结果）；`client-error.log` 超 2MB 轮转；`downloadAlbums` 的 `totalAll` 用 `Number(a.total)||0` 防字符串拼接/NaN 进度。
- 渲染层：`doLogout`/`redownload`/`exportFailed`/`chooseDir` 加 try/catch+finally（此前 IPC 失败时 `downloading` 永久为 true、错误走全局弹框；导出兼容新旧主进程返回）；`timeoutQr`/`closeQr`/`onUnmounted` 的 `cancelLogin` 统一走 `cancelLoginSafe` 不再产生未处理拒绝；`runDownload` 用 finally 复位 downloading。
- 其他：`update-check` 网络失败/非 JSON/空数据友好中文提示。
- 验证：`node --check`、单测 10/10、`vite build` 通过；主进程改动需重新打包生效。

## 更新日志
- 2026-12-22 代码扫描修复：热更新优先桌面源+内容哈希、导出失败返回结构化结果并提示、IPC 异常兜底与 downloading 复位、cancelLogin 拒绝兜底、日志轮转与友好错误提示。
