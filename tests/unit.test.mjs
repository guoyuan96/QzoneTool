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
