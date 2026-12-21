// 启动自检 / 渲染测试（2026-12-21）：无头 Electron 真加载 renderer-dist/index.html，
// 断言界面真渲染出来（不是白屏）、无 console 致命错误、无全局错误弹框。
// 用法：npm run build && npm run test:render
// 跨平台：本文件双模式——node 下是启动器（Linux 无 DISPLAY 时自动套 xvfb-run，
// Mac/Windows 直接拉 Electron，无需 xvfb）；Electron 下是自检本体。
// 退出码：0 通过；1 断言失败（白屏/缺标记/console error/错误弹框）；2 超时或加载失败。
const fs = require('fs')
const os = require('os')
const path = require('path')

const ROOT = path.join(__dirname, '..')
const INDEX = path.join(ROOT, 'renderer-dist', 'index.html')
// 初始页（tab0）必然出现的关键文字，取自 src/App.vue：页签 + 登录按钮 + 登录信息框
const MARKERS = ['第一步：扫码登录', '第二步：选择相册', '开始扫码登录', '登录信息']

if (!process.versions.electron) {
  // ---- 启动器模式（node scripts/render-check.cjs）----
  const { spawnSync } = require('child_process')
  let electronBin = process.env.ELECTRON_BIN || '' // 可选覆盖：本机 electron dist 没装全时指向同版本二进制
  if (!electronBin) { try { electronBin = require('electron') } catch { electronBin = '' } }
  if (!electronBin || typeof electronBin !== 'string' || !fs.existsSync(electronBin)) {
    console.error('[render-check] FAIL 找不到 Electron，先跑 npm install')
    process.exit(2)
  }
  const args = [__filename, '--disable-gpu']
  if (process.platform === 'linux') args.push('--no-sandbox') // VM/CI 常以 root 跑，沙箱会直接拒启
  let cmd = electronBin, cmdArgs = args
  if (process.platform === 'linux' && !process.env.DISPLAY) {
    cmd = 'xvfb-run' // 无显示器的 Linux 用虚拟显示；Mac 没有也不需要 xvfb
    cmdArgs = ['-a', electronBin, ...args]
  }
  const r = spawnSync(cmd, cmdArgs, { stdio: 'inherit', env: process.env })
  if (r.error) {
    console.error(`[render-check] FAIL 启动失败：${r.error.message}` +
      (cmd === 'xvfb-run' ? '（Linux 无 DISPLAY 需要 xvfb-run）' : ''))
    process.exit(2)
  }
  process.exit(r.status === null ? 2 : r.status)
}

// ---- 自检本体（Electron 主进程）----
const { app, BrowserWindow } = require('electron')
app.disableHardwareAcceleration()

const consoleErrors = []
let finished = false
function finish(code, lines) {
  if (finished) return
  finished = true
  for (const l of lines) (code === 0 ? console.log : console.error)(l)
  app.exit(code)
}
setTimeout(() => finish(2, ['[render-check] FAIL 超时（20 秒内没渲染完）']), 20000).unref?.()

// 临时 preload：桩掉 window.api（自检不登录、不联网），session 返回未登录，
// 界面应停在扫码登录页；clientError 桩住，避免自检把假错误写进真日志。
function stubPreload() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qzone-render-check-'))
  const file = path.join(dir, 'preload.cjs')
  fs.writeFileSync(file, `
const { contextBridge } = require('electron')
contextBridge.exposeInMainWorld('api', {
  login: async () => ({ ok: false, closeReason: 'timeout', reason: 'render-check stub', trace: [] }),
  cancelLogin: async () => {},
  albums: async () => ({ ok: false, albums: [], raw: null, rawText: '' }),
  session: async () => ({ ok: false, trace: [] }),
  logout: async () => ({ ok: true, logFile: '', accounts: [] }),
  accounts: async () => [{ uin: '123456789', updatedAt: '2026-12-21T21:00:00.000Z', current: true }],
  selectAccount: async () => ({ ok: false, expired: false, uin: '123456789', accounts: [], trace: [] }),
  chooseDir: async () => '',
  download: async () => ({ failed: [] }),
  redownload: async () => ({ ok: 0, skip: 0, failed: [] }),
  exportFailed: async () => '',
  clientError: async () => ({ ok: true }),
  on: () => {},
})`)
  return file
}

app.whenReady().then(async () => {
  if (!fs.existsSync(INDEX)) {
    return finish(2, [`[render-check] FAIL 缺 ${INDEX}，先跑 npm run build`])
  }
  const win = new BrowserWindow({
    show: false, width: 880, height: 640,
    webPreferences: {
      preload: stubPreload(),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false, // 隐藏窗口不节流定时器/渲染，避免假超时
    },
  })
  win.webContents.on('console-message', (...a) => {
    // Electron 33: (event, level, message, line, sourceId)；level 3 = error
    const level = typeof a[1] === 'number' ? a[1] : a[0]?.level
    const message = typeof a[2] === 'string' ? a[2] : (a[0]?.message || '')
    if (level >= 3 && message) consoleErrors.push(message)
  })
  win.webContents.on('did-fail-load', (_e, code, desc) =>
    finish(2, [`[render-check] FAIL 页面加载失败 ${code} ${desc}`]))
  win.webContents.on('render-process-gone', (_e, d) =>
    finish(2, [`[render-check] FAIL 渲染进程退出：${d?.reason || 'unknown'}`]))

  try {
    await win.loadFile(INDEX)
  } catch (e) {
    return finish(2, [`[render-check] FAIL loadFile 异常：${e.message}`])
  }
  // 等 Vue mount + onMounted 的 session 桩返回后稳定下来，再读 DOM
  await new Promise(r => setTimeout(r, 1000))

  let probe
  try {
    probe = await win.webContents.executeJavaScript(`({
      text: document.body ? document.body.innerText : '',
      appChildren: document.getElementById('app') ? document.getElementById('app').childElementCount : -1,
      globalError: !!document.getElementById('qzone-global-error'),
    })`)
  } catch (e) {
    return finish(2, [`[render-check] FAIL 读 DOM 异常：${e.message}`])
  }

  const problems = []
  if (!probe.text || !probe.text.trim() || probe.appChildren <= 0) {
    problems.push(`白屏：#app 子元素数=${probe.appChildren}，body 文字长度=${(probe.text || '').length}`)
  }
  for (const m of MARKERS) {
    if (!probe.text.includes(m)) problems.push(`缺关键文字「${m}」`)
  }
  if (probe.globalError) problems.push('出现全局错误弹框 #qzone-global-error（启动期致命错误）')
  for (const e of consoleErrors) problems.push(`console error: ${e}`)

  if (problems.length) {
    finish(1, ['[render-check] FAIL', ...problems.map(p => '  - ' + p),
      `  DOM 文字摘录：${probe.text.replace(/\s+/g, ' ').slice(0, 200)}`])
  } else {
    finish(0, [`[render-check] PASS 标记齐全（${MARKERS.join(' / ')}），#app 子元素数=${probe.appChildren}，console error 0 条，无全局错误弹框`])
  }
}).catch(e => finish(2, [`[render-check] FAIL 启动异常：${e && e.message || e}`]))
