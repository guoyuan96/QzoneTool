import { createApp } from 'vue'
import App from './App.vue'

// 全局错误兜底（2026-12-21）：启动/渲染期致命错误不能白屏无声。
// 业务错误（登录失败、下载失败等）已在 App.vue 里用状态行/弹框处理，不走这里；
// 这里只接未捕获的 window error / unhandledrejection / Vue errorHandler / mount 异常：
// DOM 弹框显示原因 + 经 client-error IPC 追加写 userData/logs/client-error.log。
// 旧包（未重新打包）没有 clientError 通道时只弹框不写 log，不报错、不挡界面。
const seen = new Set()
function reportToLog(source, message, stack) {
  try {
    const p = window.api?.clientError?.({
      source, message, stack: stack || '',
      url: location.href, time: new Date().toISOString(),
    })
    if (p && typeof p.catch === 'function') p.catch(() => {})
  } catch { /* 写 log 失败不能再抛错盖掉原错误 */ }
}
function showGlobalError(err, source) {
  const message = String(err?.message || err || '未知错误')
  const stack = String(err?.stack || '')
  console.error(`[global-error:${source}]`, err)
  reportToLog(source, message, stack)
  const key = source + '|' + message
  if (seen.has(key)) return // 同一错误重复触发只弹一次，log 上面已逐条记
  seen.add(key)
  try {
    let box = document.getElementById('qzone-global-error')
    if (!box) {
      box = document.createElement('div')
      box.id = 'qzone-global-error'
      box.setAttribute('role', 'alertdialog')
      box.style.cssText = 'position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;background:rgba(60,40,40,.35);font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif'
      const card = document.createElement('div')
      card.style.cssText = 'max-width:560px;width:calc(100% - 48px);max-height:80vh;overflow:auto;background:#fff7f7;border:1px solid #e5a3a3;border-radius:12px;padding:20px 24px;box-shadow:0 12px 40px rgba(0,0,0,.25);color:#5a1f1f'
      const title = document.createElement('div')
      title.textContent = '程序出错了'
      title.style.cssText = 'font-size:16px;font-weight:700;margin-bottom:8px'
      const body = document.createElement('pre')
      body.id = 'qzone-global-error-body'
      body.style.cssText = 'white-space:pre-wrap;word-break:break-all;font-size:13px;line-height:1.6;margin:0 0 8px;font-family:Menlo,monospace'
      const hint = document.createElement('div')
      hint.textContent = '错误已记录到日志（userData/logs/client-error.log）。关掉本框后若界面仍不正常，请退出 App 重新打开。'
      hint.style.cssText = 'font-size:12px;color:#8a5a5a;margin-bottom:14px'
      const btn = document.createElement('button')
      btn.textContent = '确定'
      btn.style.cssText = 'border:1px solid #d99;background:#fff;border-radius:8px;padding:7px 22px;cursor:pointer;font-size:14px;color:#5a1f1f'
      btn.addEventListener('click', () => { box.remove(); seen.clear() })
      card.append(title, body, hint, btn)
      box.appendChild(card)
      document.body.appendChild(box)
    }
    const body = box.querySelector('#qzone-global-error-body')
    const line = `[${source}] ${message}` + (stack && !stack.startsWith(message) ? `\n${stack}` : '')
    body.textContent = body.textContent ? `${body.textContent}\n\n${line}` : line
  } catch { /* DOM 还没就绪时至少 console + log 已留痕 */ }
}

window.addEventListener('error', (e) => {
  if (!e.error && !e.message) return // 资源加载类事件无 error 对象，不弹框
  showGlobalError(e.error || new Error(e.message), 'window-error')
})
window.addEventListener('unhandledrejection', (e) => {
  showGlobalError(e.reason instanceof Error ? e.reason : new Error(String(e.reason ?? '未处理的 Promise 拒绝')), 'unhandledrejection')
})

try {
  const app = createApp(App)
  app.config.errorHandler = (err, _instance, info) => showGlobalError(err, `vue:${info || 'error'}`)
  app.mount('#app')
} catch (err) {
  showGlobalError(err, 'mount')
}
