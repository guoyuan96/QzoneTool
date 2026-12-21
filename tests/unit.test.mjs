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
