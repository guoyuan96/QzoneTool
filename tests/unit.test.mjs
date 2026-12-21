import fs from 'node:fs';
function extract(src,name){const i=src.indexOf('function '+name+'(');if(i<0)throw new Error('missing '+name);let d=0;for(let j=src.indexOf('{',i);j<src.length;j++){if(src[j]==='{')d++;if(src[j]==='}'&&--d===0)return src.slice(i,j+1)}throw new Error('unbalanced '+name)}
function load(file,names){const src=fs.readFileSync(new URL(file,import.meta.url),'utf8');return new Function(names.map(n=>extract(src,n)).join('\n')+';return {'+names.join(',')+'}')()}

import test from 'node:test'; import assert from 'node:assert';
const app=fs.readFileSync(new URL('../src/App.vue',import.meta.url),'utf8');
const clamp=new Function(app.match(/const clampCountdown=.*$/m)[0]+';return clampCountdown')();
const main=fs.readFileSync(new URL('../main.js',import.meta.url),'utf8');
const normalizeUin=new Function(main.match(/const normalizeUin=.*$/m)[0]+';return normalizeUin')();
test('qr countdown clamp 5..180 default10',()=>{assert.equal(clamp(''),10);assert.equal(clamp(1),5);assert.equal(clamp(999),180);assert.equal(clamp(30),30)});
test('normalize uin',()=>{assert.equal(normalizeUin('o00123'),'123');assert.equal(normalizeUin(' 123 '),'123')});
test('pagination math source present',()=>assert.match(app,/Math\.ceil\(albums\.value\.length\/10\)/));

// 检查更新：版本号比对 + GitHub Release 404/新版/最新版判定（假 fetch，不联网）
const _uc = fs.readFileSync(new URL('../src/update-check.js', import.meta.url), 'utf8')
const _extract = (src, name) => { const i = src.indexOf('function ' + name + '('); let d = 0; for (let j = src.indexOf('{', i); j < src.length; j++) { if (src[j] === '{') d++; if (src[j] === '}' && --d === 0) return src.slice(i, j + 1) } }
const _cmp = new Function(_extract(_uc, 'compareVersion') + ';return compareVersion')()
const _check = new Function('compareVersion', 'APP_VERSION', 'return async ' + _extract(_uc, 'checkForUpdate'))(_cmp, '1.0.0')
test('compareVersion', () => { assert.equal(_cmp('1.3.0','1.2.9'),1); assert.equal(_cmp('v2.0.0','2.0.0'),0); assert.equal(_cmp('1.0','1.0.1'),-1) })
test('checkForUpdate no-release 404 honest', async () => { const r = await _check('X','1.0.0', async () => ({ status: 404, ok: false })); assert.equal(r.status,'no-release') })
test('checkForUpdate available picks dmg', async () => { const r = await _check('X','1.0.0', async () => ({ status: 200, ok: true, json: async () => ({ tag_name: 'v1.1.0', html_url: 'h', assets: [{ name: 'a.zip', browser_download_url: 'z' }, { name: 'a.dmg', browser_download_url: 'd' }] }) })); assert.equal(r.status,'available'); assert.equal(r.url,'d') })
test('checkForUpdate latest', async () => { const r = await _check('X','1.0.0', async () => ({ status: 200, ok: true, json: async () => ({ tag_name: 'v1.0.0', assets: [] }) })); assert.equal(r.status,'latest') })
test('cookie wording plain, qr native size no upscale',()=>{
 assert.doesNotMatch(main,/无有效已保存 cookie|本地没有保存过登录信息|上次保存的登录信息已过期/)
 assert.match(main,/trace\('登录状态','未登录','info'\)/);assert.match(main,/trace\('登录状态','未登录','warn'\)/)
 assert.match(app,/loginStatus=ref\('未登录'\)/);assert.doesNotMatch(app,/尚未登录/)
 assert.match(app,/last\.time===e\.time&&last\.label===e\.label&&last\.text===e\.text/) // 同条 trace 去重，不重复两行
 assert.match(main,/qzone-session\.json|sessionFile\(\)/);assert.match(main,/原始尺寸/)
 assert.doesNotMatch(app,/width="280"/);assert.match(app,/qr-img\{width:auto;height:auto;image-rendering:pixelated\}/)})

test('data dir unified QzoneTool, legacy qzone-tool migrated', () => {
  const m = fs.readFileSync(new URL('../main.js', import.meta.url), 'utf8')
  assert.match(m, /DATA_DIR_NAME='QzoneTool'/)
  assert.match(m, /qzone-tool/)
  assert.ok(!m.includes("getPath('userData'),'qzone-session"))
})

test('session 0600 kept on logout/close, account list + scan coexist, only expired prompts rescan', () => {
  const m = fs.readFileSync(new URL('../main.js', import.meta.url), 'utf8')
  const appVue = fs.readFileSync(new URL('../src/App.vue', import.meta.url), 'utf8')
  const preload = fs.readFileSync(new URL('../preload.js', import.meta.url), 'utf8')
  assert.match(m, /chmodSync\(sessionFile\(\),0o600\)/) // 保留 600
  assert.doesNotMatch(m, /unlinkSync\(sessionFile\(\)\)/) // 退出/关 App/扫码失败都不删会话文件
  assert.doesNotMatch(m, /clearSession\(\)/) // 旧删文件函数已去掉，只清内存
  assert.match(m, /function clearRuntimeSession\(\)/)
  assert.match(m, /async function logout[\s\S]*?clearRuntimeSession\(\)[\s\S]*?sessionKept:true/)
  assert.doesNotMatch(m, /unlinkSync\([^)]*\.log/) // 日志不删
  assert.match(m, /appendFileSync\(file,lines\.join\('\\n'\),\{encoding:'utf8',mode:0o600\}\)/)
  // 多账号列表：兼容旧单账号格式，界面只拿 QQ 号
  assert.match(m, /accounts:\[\{uin,cookies,updatedAt\}\]/)
  assert.match(m, /Array\.isArray\(s\.accounts\)/)
  assert.match(m, /function listAccounts\(\)\{return savedAccounts\.map\(a=>\(\{uin:a\.uin,updatedAt:a\.updatedAt,current:/)
  assert.match(m, /ipcMain\.handle\('qzone:accounts'/)
  assert.match(m, /ipcMain\.handle\('qzone:select-account',selectAccount\)/)
  assert.match(preload, /selectAccount:/)
  // 账号列表 + 扫码入口并存：扫码按钮保留，点扫码真扫码（不被免扫码复用挡住）
  assert.match(appVue, /开始扫码登录/)
  assert.match(appVue, /已登录账号/)
  assert.match(appVue, /进入相册/)
  assert.match(appVue, /已登录 QQ：\{\{ uin \}\}/)
  assert.match(appVue, /当前已登录账号 QQ/)
  assert.match(appVue, /请选择已登录账号进入相册，或扫码登录新账号/)
  assert.doesNotMatch(m, /existing\.ok/) // login 不再先复用挡扫码
  // 只有明确过期才提示重新扫码，带账号；网络失败不误报
  assert.match(m, /r\.code===-3000/)
  assert.match(m, /的登录已过期，请重新扫码登录该账号/)
  assert.match(m, /不判定为过期，保存的登录信息保留/)
  assert.match(appVue, /登录已过期，请重新扫码/)
  assert.match(appVue, /账号保留在列表，点选免扫码进入/)
  assert.doesNotMatch(m, /点退出登录会删除|退出登录删除|退出即删/)
})
