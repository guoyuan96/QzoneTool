<template>
<div class="app">
  <nav class="tabs">
    <button v-for="(t,i) in tabs" :key="t" :class="{active:tab===i}" @click="tab=i">{{ t }}</button>
    <span v-if="uin" class="account-badge">已登录 QQ：{{ uin }}</span>
    <span style="margin-left:auto" class="muted">v{{ appVersion }}</span>
    <button class="btn sm" :disabled="updateChecking" @click="checkUpdate">{{ updateChecking ? '检查中…' : '检查更新' }}</button>
    <button v-if="updateUrl" class="btn sm" @click="openUpdateDownload">打开下载</button>
  </nav>
  <p v-if="updateMsg" class="muted" style="margin:4px 0">{{ updateMsg }}</p>
  <div class="panel">
    <section v-if="tab===0" class="pad">
      <div class="row">
        <button class="btn" @click="doLogin" :disabled="logging">开始扫码登录</button>
        <button v-if="uin" class="btn" :disabled="logging||downloading" @click="doLogout">退出登录</button>
      </div>
      <div class="row" style="margin-top:12px">
        <label>扫码倒计时（秒）：<input type="number" min="5" max="180" step="1" v-model.number="qrCountdownSec" @change="saveQrCountdown" class="conc"></label>
      </div>
      <p :style="{color:loginColor}">{{ loginStatus }}</p>
      <p v-if="uin" class="account-line">当前已登录账号 QQ：<strong>{{ uin }}</strong></p>
      <div v-if="accounts.length" class="accounts">
        <p class="accounts-title"><strong>已登录账号</strong><span class="muted">（点选直接进入相册列表，免扫码；过期会提示重新扫码）</span></p>
        <div v-for="a in accounts" :key="a.uin" class="account-row" :class="{current:a.uin===uin}">
          <span class="account-uin">QQ：{{ a.uin }}</span>
          <span v-if="a.uin===uin" class="account-tag">当前账号</span>
          <span v-else-if="expiredUins.includes(a.uin)" class="account-tag expired">已过期，需重新扫码</span>
          <span class="muted account-time">{{ a.updatedAt ? '上次登录 '+formatAccountTime(a.updatedAt) : '' }}</span>
          <button class="btn sm" :disabled="logging||downloading||selecting" @click="selectAccount(a.uin)">{{ selecting===a.uin ? '进入中…' : '进入相册' }}</button>
        </div>
      </div>
      <p class="muted hint">扫码登录哪个 QQ，界面就显示哪个 QQ，并加入已登录账号列表；登录成功后自动切换到相册页。</p>
      <div class="login-trace">
        <p class="login-trace-title"><strong>登录信息</strong><span class="muted">（登录过程记录；登录凭证只显示名称、不显示真值）</span></p>
        <div ref="traceBox" class="log login-trace-box">
          <div v-if="!loginTrace.length" class="muted">未登录</div>
          <div v-for="(e,i) in loginTrace" :key="i" class="trace-line">
            <span class="trace-time">{{ e.time }}</span>
            <span :class="'trace-label trace-'+(e.kind||'info')">{{ e.label }}</span>
            <span :class="'trace-text trace-'+(e.kind||'info')">{{ e.text }}</span>
          </div>
        </div>
      </div>
    </section>
    <section v-if="tab===1" class="pad-sm">
      <table>
        <thead><tr><th style="width:60px">序号</th><th>相册名称</th><th style="width:100px">照片数</th><th style="width:60px">勾选</th><th style="width:200px">操作</th></tr></thead>
        <tbody>
          <tr v-for="(a,i) in pageAlbums" :key="a.id">
            <td class="center">{{ page*10+i+1 }}</td><td>{{ a.name }}</td><td class="center">{{ a.total }}</td>
            <td class="center"><input type="checkbox" v-model="checked[page*10+i]"></td>
            <td><button class="btn sm" @click="downloadOneAlbum(page*10+i)">下载</button>
                <button class="btn sm" @click="deleteAlbum(page*10+i)">删除</button></td></tr>
          <tr v-for="n in emptyRows" :key="'e'+n"><td class="center">{{ n }}</td><td></td><td></td><td></td><td></td></tr>
        </tbody>
      </table>
      <div class="row pager">
        <button class="btn" :disabled="page===0" @click="page--">上一页</button>
        <span>第 {{ page+1 }}/{{ pages }} 页（共 {{ albums.length }} 个相册）</span>
        <button class="btn" :disabled="page>=pages-1" @click="page++">下一页</button>
        <label class="all"><input type="checkbox" v-model="allChecked" @change="toggleAll"> 全部相册</label>
      </div>
      <div class="raw-box">
        <p><strong>接口原数据（JSON）</strong>：接口返回相册 <span class="c-num">{{ rawAlbums.length }}</span> 个，表格展示 <span class="c-num">{{ albums.length }}</span> 个，<span :class="rawAlbums.length===albums.length?'c-ok':'c-bad'">{{ rawAlbums.length===albums.length?'一致':'不一致！' }}</span></p>
        <p v-if="rawAlbums.length">{{ rawAlbums.map(a=>`${a.name}（${a.total} 张）`).join('、') }}</p>
        <p v-else class="muted">尚未获取相册接口数据。</p>
        <pre class="log raw-json" v-html="rawJsonHtml"></pre>
      </div>
    </section>
    <section v-if="tab===2" class="pad">
      <div class="row">
        <label>并发数: <input type="number" min="1" max="32" v-model.number="concurrency" class="conc"></label>
        <button class="btn" :disabled="downloading" @click="doDownload">下载选中相册({{ checked.filter(Boolean).length }})</button>
        <button class="btn" @click="chooseDir">选择保存目录</button>
      </div>
      <p class="muted">保存到：{{ saveDir || '未选择（下载时选择）' }}</p>
      <div class="progress"><div :style="{width:percent+'%'}"></div></div>
      <p>{{ progressText }}</p>
      <div class="log"><div v-for="(line,i) in log" :key="i" :class="logClass(line)">{{ line }}</div></div>
    </section>
    <section v-if="tab===3" class="pad-sm">
      <p :class="{muted:!failed.length}">{{ failedSummary }}</p>
      <div class="log tall failed-box">
        <template v-if="!failed.length"><span class="muted">暂无失败项</span></template>
        <template v-else-if="failed.length<=100">
          <div v-for="(f,i) in failed" :key="i" class="failed-item">
            <span class="c-idx">{{ i+1 }}.</span> <span class="c-album">[{{ f.album }}]</span> <span class="c-path">{{ f.path }}</span><br>
            <span class="c-label">原因：</span><span class="c-reason">{{ f.reason }}</span>
            <template v-if="f.url"><br><span class="c-label">地址：</span><span class="c-url">{{ f.url }}</span></template>
          </div>
        </template>
        <template v-else>
          <div v-for="([a,n]) in failedByAlbum" :key="a"><span class="c-album">[{{ a }}]</span> <span class="c-reason">失败 {{ n }} 张</span></div>
        </template>
      </div>
      <div class="row">
        <button class="btn" :disabled="!failed.length||downloading" @click="redownload">全部重新下载({{ failed.length }})</button>
        <button class="btn" :disabled="!failed.length||failed.length>100" @click="exportFailed">导出失败地址(URL)</button>
        <span class="muted">超过100张不逐个展示，明细存内存，直接点重新下载。</span>
      </div>
    </section>
  </div>
  <div v-if="qrOpen" class="modal-mask"><div class="qr-modal">
    <img v-if="qr" :src="qr" class="qr-img" alt="登录二维码"><p v-else>正在获取二维码...</p>
    <p>请用手机 QQ 扫码登录</p>
    <p v-if="qrPhase==='waiting'">倒计时：{{ qrRemain }} 秒</p>
    <p v-else-if="qrPhase==='scanned'">已扫码，请在手机上确认（{{ qrRemain }} 秒内）</p>
    <p v-else-if="qrPhase==='verifying'">已确认，正在完成登录，请勿关闭…</p>
    <p class="muted">{{ qrHint }}</p>
    <button class="btn" :disabled="qrPhase==='verifying'" @click="closeQr">{{ qrPhase==='verifying'?'验证中…':'关闭' }}</button>
  </div></div>
  <div v-if="modal" class="modal-mask"><div class="modal"><p>{{ modal }}</p><button class="btn" @click="modal=''">确定</button></div></div>
</div>
</template>
<script setup>
import {ref,computed,nextTick,onMounted,onUnmounted} from 'vue'
import { APP_VERSION, checkForUpdate } from './update-check.js'
const appVersion = APP_VERSION
const updateChecking = ref(false), updateMsg = ref(''), updateUrl = ref('')
async function checkUpdate() {
  if (updateChecking.value) return
  updateChecking.value = true; updateMsg.value = '正在检查更新…'; updateUrl.value = ''
  try { const r = await checkForUpdate('QzoneTool'); updateMsg.value = r.message; updateUrl.value = r.status === 'available' ? r.url : '' }
  catch (e) { updateMsg.value = String(e?.message || e) }
  finally { updateChecking.value = false }
}
function openUpdateDownload() { if (updateUrl.value) window.open(updateUrl.value, '_blank') }

const tab=ref(0),qr=ref(''),qrOpen=ref(false),qrHint=ref(''),uin=ref('')
// 扫码三阶段：waiting 等待扫码(倒计时关窗) / scanned 已扫码待确认(延长60秒) /
// verifying 已确认拿cookie验证中(停倒计时、禁关窗，验证成功才关) / failed 验证失败(留窗看原因)
const qrPhase=ref('waiting')
const QR_COUNTDOWN_KEY='qzone-qr-countdown-sec'
const clampCountdown=v=>{const n=Math.round(Number(v));return v===''||v===null||!Number.isFinite(n)?10:Math.min(180,Math.max(5,n))}
const loadQrCountdown=()=>{try{const v=localStorage.getItem(QR_COUNTDOWN_KEY);return v===null?10:clampCountdown(v)}catch{return 10}}
const qrCountdownSec=ref(loadQrCountdown()),qrRemain=ref(qrCountdownSec.value)
let qrTimer=null,loginSeq=0
function saveQrCountdown(){qrCountdownSec.value=clampCountdown(qrCountdownSec.value)
  try{localStorage.setItem(QR_COUNTDOWN_KEY,String(qrCountdownSec.value))}catch{}}
function clearQrTimer(){if(qrTimer){clearInterval(qrTimer);qrTimer=null}}
const loginStatus=ref('未登录'),loginColor=ref('gray'),logging=ref(false)
const loginTrace=ref([]),traceBox=ref(null) // 登录信息框：主进程 login:trace 逐条推，自动滚到底
function pushTrace(e){const last=loginTrace.value[loginTrace.value.length-1]
  if(last&&last.time===e.time&&last.label===e.label&&last.text===e.text&&(last.kind||'info')===(e.kind||'info'))return // 实时推送与恢复兜底同条只显示一次
  loginTrace.value.push(e)
  nextTick(()=>{if(traceBox.value)traceBox.value.scrollTop=traceBox.value.scrollHeight})}
const albums=ref([]),checked=ref([]),page=ref(0),allChecked=ref(false),modal=ref('')
const accounts=ref([]),selecting=ref(''),expiredUins=ref([]) // 已登录账号列表（主进程只给 QQ 号，无 cookie）
const rawAlbums=ref([]),rawJsonText=ref('')
const concurrency=ref(12),saveDir=ref(''),percent=ref(0),progressText=ref(''),log=ref([]),failed=ref([]),downloading=ref(false)
const tabs=computed(()=>['第一步：扫码登录','第二步：选择相册','第三步：下载',`失败项(${failed.value.length})`])
const pages=computed(()=>Math.max(1,Math.ceil(albums.value.length/10)))
const pageAlbums=computed(()=>albums.value.slice(page.value*10,page.value*10+10))
const emptyRows=computed(()=>albums.value.length?0:5)
const failedSummary=computed(()=>!failed.value.length?'暂无失败项'
  :failed.value.length<=100?`失败 ${failed.value.length} 张，逐个列出如下（可上下滚动），可全部重新下载或导出地址：`
  :`失败 ${failed.value.length} 张（超过100张不逐个展示，明细存内存），按相册汇总，直接点全部重新下载：`)
const failedByAlbum=computed(()=>Object.entries(failed.value.reduce((m,f)=>(m[f.album]=(m[f.album]||0)+1,m),{})))
// JSON 语法高亮：关键字(键名)蓝紫、字符串绿、数字橙、true/false/null 红、标点灰。先转义再上色，防原数据里的 < > 破坏页面
const rawJsonHtml=computed(()=>{
  const esc=rawJsonText.value.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
  return esc.replace(/("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g,
    (m,str,colon,kw)=>str!==undefined
      ?(colon?`<span class="j-key">${str}</span><span class="j-punc">:</span>`:`<span class="j-str">${str}</span>`)
      :kw?`<span class="j-kw">${kw}</span>`:`<span class="j-num">${m}</span>`)})
const logClass=line=>/失败 0 张/.test(line)?'c-ok':/失败 [1-9]/.test(line)?'c-warn':''
const needLogin=()=>{if(!uin.value){modal.value='请先扫码登录。';return true}return false}
// 关闭原因分清：timeout 超时自动关 / manual 手动关 / success 验证成功关 / failed 验证失败留窗
function cancelLoginSafe(){try{const p=window.api?.cancelLogin?.();if(p&&typeof p.catch==='function')p.catch(()=>{})}catch{}}
function timeoutQr(seq){if(seq!==loginSeq||qrPhase.value==='verifying')return // 验证中绝不超时关窗
  const scanned=qrPhase.value==='scanned'
  loginSeq++;clearQrTimer();qrRemain.value=0;qrOpen.value=false;logging.value=false;qrPhase.value='waiting'
  loginStatus.value=scanned?'扫码后未在手机确认，超时已关闭，请重新点击登录'
    :'扫码超时，本次已失效，请重新点击登录';loginColor.value='red'
  cancelLoginSafe()}
function startQrTimer(seq,sec){clearQrTimer();const endAt=Date.now()+sec*1000;qrRemain.value=sec
  qrTimer=setInterval(()=>{if(seq!==loginSeq){clearQrTimer();return}
    const remain=Math.ceil((endAt-Date.now())/1000);qrRemain.value=Math.max(0,remain)
    if(remain<=0)timeoutQr(seq)},250)}
function applyAlbums(r){ // 表格与原数据同源：都来自这一次接口返回
  const list=Array.isArray(r)?r:(r?.albums||[])
  albums.value=list;rawAlbums.value=list;page.value=0;checked.value=list.map(()=>false);allChecked.value=false
  rawJsonText.value=r&&!Array.isArray(r)
    ?(r.raw?JSON.stringify(r.raw,null,2):(r.rawText||''))
    :JSON.stringify(list,null,2)}
const formatAccountTime=s=>{const d=new Date(s);return isNaN(d)?'':d.toLocaleString('zh-CN',{hour12:false})}
async function loadAccounts(){try{accounts.value=await window.api.accounts?.()||[]}catch{accounts.value=[]}
  if(!uin.value)loginStatus.value=accounts.value.length?'请选择已登录账号进入相册，或扫码登录新账号':'未登录'
  if(!uin.value)loginColor.value='gray'}
async function selectAccount(target){if(selecting.value||logging.value)return
  selecting.value=target;loginTrace.value=[]
  loginStatus.value=`正在进入 QQ ${target} 的相册…`;loginColor.value='orange'
  try{const r=await window.api.selectAccount(target)
    if(r?.trace?.length)r.trace.forEach(pushTrace)
    if(r?.accounts)accounts.value=r.accounts
    if(r?.ok){uin.value=String(r.uin).replace(/^0+(?=\d)/,'')
      expiredUins.value=expiredUins.value.filter(x=>x!==uin.value)
      applyAlbums(r);loginStatus.value=`已登录 QQ ${uin.value}（免扫码）`;loginColor.value='green';tab.value=1}
    else if(r?.expired){uin.value=''
      if(!expiredUins.value.includes(target))expiredUins.value.push(target)
      loginStatus.value=`QQ ${target} 登录已过期，请重新扫码`;loginColor.value='orange'}
    else{uin.value='';loginStatus.value=`QQ ${target} 进入失败，请重试或重新扫码`;loginColor.value='red'}
  }catch{uin.value='';loginStatus.value=`QQ ${target} 进入失败，请重试或重新扫码`;loginColor.value='red'}
  selecting.value=''}
async function doLogout(){
  try{
    const r=await window.api.logout(JSON.parse(JSON.stringify(failed.value)))
    loginTrace.value=[]
    uin.value='';albums.value=[];rawAlbums.value=[];rawJsonText.value=''
    checked.value=[];allChecked.value=false;page.value=0;failed.value=[]
    if(r?.accounts)accounts.value=r.accounts;else await loadAccounts()
    loginStatus.value=r?.logFile?`已退出登录（账号保留在列表，点选免扫码进入），日志已追加到：${r.logFile}`:'已退出登录（账号保留在列表，点选免扫码进入）'
    loginColor.value='gray';tab.value=0
  }catch(e){modal.value=`退出登录失败：${e?.message||e}`}
}
async function doLogin(){if(logging.value)return
  loginTrace.value=[] // 每次登录重新记，旧过程不混进来；点扫码就是扫码（免扫码走账号列表点选）
  saveQrCountdown();const sec=qrCountdownSec.value,seq=++loginSeq
  logging.value=true;qrOpen.value=true;qr.value='';qrHint.value='';qrPhase.value='waiting'
  loginStatus.value='正在获取二维码...';loginColor.value='orange'
  startQrTimer(seq,sec) // 倒计时只管等待扫码；已扫码延长、已确认停表（见 login:phase）
  let r
  try{r=await window.api.login(sec)}
  catch{if(seq!==loginSeq)return;clearQrTimer();logging.value=false
    qrPhase.value='failed';qrHint.value='登录失败，请关闭后重新点击登录'
    loginStatus.value='登录失败，请重新点击登录';loginColor.value='red';return}
  if(seq!==loginSeq)return // 已超时/手动关闭：状态已设置，旧结果不覆盖、不重复弹窗
  clearQrTimer();logging.value=false
  if(r.ok){qrOpen.value=false;qrPhase.value='waiting' // 成功关闭：cookie 已拿到且验证通过才关窗
    uin.value=String(r.uin).replace(/^0+(?=\d)/,'')
    loginStatus.value=`已登录 QQ ${uin.value}（已加入已登录账号列表，下次点选免扫码进入）`;loginColor.value='green'
    expiredUins.value=expiredUins.value.filter(x=>x!==uin.value);await loadAccounts()
    applyAlbums(r);tab.value=1}
  else{uin.value=''
    if(r.raw||r.rawText)applyAlbums(r) // 验证失败也把接口原数据留下来可排查
    loginStatus.value=r.closeReason==='manual'?'已手动关闭登录窗口，请重新点击登录'
      :(r.reason||'扫码超时，本次已失效，请重新点击登录');loginColor.value='red'
    if(r.closeReason==='verify-failed'){qrPhase.value='failed';qrHint.value=r.reason} // 留窗显示原因，手动关
    else{qrOpen.value=false;qrPhase.value='waiting'}}}
function closeQr(){if(qrPhase.value==='verifying')return // 验证中禁手动关，等 cookie 验证完
  loginSeq++;clearQrTimer();qrOpen.value=false;logging.value=false;qrPhase.value='waiting'
  loginStatus.value='已手动关闭登录窗口，请重新点击登录';loginColor.value='red'
  cancelLoginSafe()}
function toggleAll(){if(needLogin()){allChecked.value=false;return}
  checked.value=albums.value.map(()=>allChecked.value)}
function deleteAlbum(idx){const a=albums.value[idx]
  if(!confirm(`将从列表中移除「${a.name}」。\n确认？`))return
  albums.value.splice(idx,1);checked.value.splice(idx,1);rawAlbums.value=rawAlbums.value.filter(x=>x.id!==a.id)
  progressText.value=`已删除「${a.name}」`}
async function chooseDir(){try{const d=await window.api.chooseDir();if(d)saveDir.value=d}catch(e){modal.value=`选择保存目录失败：${e?.message||e}`}}
async function runDownload(list){
  if(needLogin())return
  if(!saveDir.value)await chooseDir();if(!saveDir.value)return
  tab.value=2;log.value=[];percent.value=0;downloading.value=true
  try{const plain=list.map(a=>({id:String(a.id),name:a.name,total:Number(a.total)||0}))
    const r=await window.api.download({albums:plain,saveDir:saveDir.value,concurrency:concurrency.value})
    failed.value=r.failed
    progressText.value=failed.value.length?`下载完成，失败 ${failed.value.length} 张，已切换到失败项页查看。`
      :`全部下载完成，校验通过！保存目录：${saveDir.value}/QQ空间_${uin.value}`
    if(failed.value.length)tab.value=3
  }catch(e){modal.value='下载失败：'+(e?.message||e)}
  finally{downloading.value=false}}
function doDownload(){if(needLogin())return
  const list=albums.value.filter((a,i)=>checked.value[i])
  if(!list.length)modal.value='请至少勾选一个相册。';else runDownload(list)}
function downloadOneAlbum(idx){if(needLogin())return;checked.value[idx]=true;runDownload([albums.value[idx]])}
async function redownload(){if(needLogin())return;tab.value=2;downloading.value=true
  const total=failed.value.length
  try{
    const r=await window.api.redownload({failed:JSON.parse(JSON.stringify(failed.value)),concurrency:concurrency.value})
    failed.value=r.failed
    if(!r.failed.length){progressText.value='失败项已全部重下成功！';modal.value=`全部 ${total} 张失败照片已重新下载成功。`}
    else{progressText.value=`重下完成，仍有 ${r.failed.length} 张失败`;tab.value=3
      modal.value=`本次重下成功 ${r.ok} 张，仍有 ${r.failed.length} 张失败，明细在「失败项」页。其中「接口未返回原图地址」的照片没有原图可下，请按列表里的相册和文件名去 QQ 空间核对。`}
  }catch(e){modal.value=`重新下载失败：${e?.message||e}`}
  finally{downloading.value=false}}
async function exportFailed(){
  try{
    const r=await window.api.exportFailed(JSON.parse(JSON.stringify(failed.value)))
    if(r?.canceled)return
    if(r&&typeof r==='object'){
      if(r.ok&&r.path)modal.value='失败地址已导出到：\n'+r.path
      else if(r.error)modal.value=r.error
    }else if(r)modal.value='失败地址已导出到：\n'+r // 兼容旧主进程返回路径字符串
  }catch(e){modal.value=`导出失败地址失败：${e?.message||e}`}
}
onUnmounted(()=>{loginSeq++;clearQrTimer();if(logging.value)cancelLoginSafe()})
onMounted(async()=>{
  window.api.on('login:trace',pushTrace) // 先挂监听再验 cookie，启动复用的登录信息也进框
  window.api.on('login:qr',v=>{if(qrOpen.value)qr.value=v})
  window.api.on('login:status',v=>{if(!qrOpen.value)return;qrHint.value=v;loginStatus.value=v;loginColor.value='orange'})
  window.api.on('login:phase',v=>{if(!qrOpen.value||!logging.value)return
    if(v.phase==='scanned'&&qrPhase.value==='waiting'){qrPhase.value='scanned'
      startQrTimer(loginSeq,v.confirmSec||60)} // 已扫码：确认时间单独给，不被扫码倒计时关掉
    else if(v.phase==='verifying'){qrPhase.value='verifying';clearQrTimer()
      qrHint.value='已确认，正在完成登录…'}}) // 已确认：停倒计时，验证成功才关窗
  window.api.on('download:progress',p=>{percent.value=p.total?Math.round(p.done/p.total*100):0
    progressText.value=`已处理 ${p.done}/${p.total}，累计失败 ${p.failed} 张`})
  window.api.on('download:album-done',a=>{const line=
    `「${a.album}」完成：新下载 ${a.ok} 张，本地已有跳过 ${a.skip} 张，「${a.album}」失败 ${a.fail} 张，累计失败 ${a.cumulativeFailed} 张`
    log.value.push(line);progressText.value=line})
  await loadAccounts()}) // 打开先展示已登录账号列表，点选免扫码直接进相册
</script>
<style>
*{box-sizing:border-box}body{margin:0;font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;background:#f0f0f0;color:#111}
.app{padding:12px}.tabs{display:flex;gap:2px}
.tabs button{border:1px solid #c8c8c8;border-bottom:0;background:#e4e4e4;padding:8px 18px;font-size:14px;cursor:pointer;border-radius:6px 6px 0 0;color:#111}
.tabs button.active{background:#f7f7f7;font-weight:600}
.panel{background:#f7f7f7;border:1px solid #c8c8c8;min-height:560px}
.pad{padding:16px}.pad-sm{padding:12px}.muted{color:gray}.hint{margin-top:20px}
.account-badge{margin-left:12px;padding:4px 10px;border:1px solid #8fbf87;background:#e7f4e4;border-radius:999px;font-weight:600}
.account-line{font-size:15px}.accounts{margin:14px 0;border:1px solid #c8c8c8;border-radius:8px;padding:10px 12px;background:#fff}
.accounts-title{margin:0 0 8px}.account-row{display:flex;align-items:center;gap:10px;padding:8px 6px;border-top:1px solid #e2e2e2}
.account-row.current{background:#eef7ec}.account-uin{font-weight:700;font-size:15px}.account-time{margin-left:auto;font-size:12px}
.account-tag{padding:2px 8px;border-radius:999px;background:#e7f4e4;border:1px solid #8fbf87;font-size:12px}
.account-tag.expired{background:#fff3e0;border-color:#e0a458}
.btn{border:1px solid #b5b5b5;background:linear-gradient(#fdfdfd,#e8e8e8);border-radius:6px;padding:7px 16px;cursor:pointer;font-size:14px;color:#111}
.btn:hover{background:linear-gradient(#fff,#dedede)}.btn:disabled{opacity:.45;cursor:not-allowed}
.btn.sm{padding:4px 12px;margin-right:8px}button:focus,input:focus{outline:none}
table{width:100%;border-collapse:collapse;background:#fff}
th,td{border:1px solid #bdbdbd;padding:8px;text-align:left;font-size:14px;height:36px}
th{background:#ececec;font-weight:600}.center{text-align:center}
.row{display:flex;gap:12px;align-items:center;flex-wrap:wrap}.pager{margin-top:12px}.all{margin-left:24px}
.conc{width:64px;border:1px solid #b5b5b5;border-radius:4px;padding:5px 8px}
.progress{height:18px;background:#e0e0e0;border:1px solid #c8c8c8;border-radius:4px;overflow:hidden;margin-top:10px}
.progress>div{height:100%;background:#3b82c4;transition:width .2s}
.log{background:#fff;border:1px solid #c8c8c8;padding:10px;height:200px;overflow:auto;white-space:pre-wrap;font-family:Menlo,monospace;font-size:12px;margin-top:8px}
.log.tall{height:380px}
.raw-box{margin-top:14px}.raw-box p{margin:6px 0;font-size:13px}
.raw-json{height:220px;margin:0;background:#fdfdfd}
.j-key{color:#6f42c1;font-weight:600}.j-str{color:#22863a}.j-num{color:#e36209}
.j-kw{color:#d73a49;font-weight:600}.j-punc{color:#999}
.c-num{color:#e36209;font-weight:700}.c-ok{color:#22863a;font-weight:600}
.c-bad{color:#d73a49;font-weight:700}.c-warn{color:#b08800}
.failed-item{margin-bottom:8px;line-height:1.5}
.c-idx{color:#999}.c-album{color:#0366d6;font-weight:600}.c-path{color:#111}
.c-label{color:#666}.c-reason{color:#d73a49}.c-url{color:#6f42c1;word-break:break-all}
.login-trace{margin-top:14px}.login-trace-title{margin:6px 0;font-size:13px}
.login-trace-box{height:300px;margin:0;background:#fdfdfd;line-height:1.6}
.trace-line{margin-bottom:4px;word-break:break-all}
.trace-time{color:#999;margin-right:8px}
.trace-label{font-weight:700;margin-right:8px}
.trace-text.trace-url{color:#6f42c1}.trace-label.trace-url{color:#6f42c1}
.trace-text.trace-cookie{color:#22863a}.trace-label.trace-cookie{color:#22863a}
.trace-text.trace-ok{color:#22863a;font-weight:600}.trace-label.trace-ok{color:#22863a}
.trace-text.trace-warn{color:#b08800}.trace-label.trace-warn{color:#b08800}
.trace-text.trace-error{color:#d73a49;font-weight:600}.trace-label.trace-error{color:#d73a49}
.trace-text.trace-info{color:#111}.trace-label.trace-info{color:#0366d6}
.modal-mask{position:fixed;inset:0;background:rgba(0,0,0,.3);display:flex;align-items:center;justify-content:center}
.modal,.qr-modal{background:#f7f7f7;border-radius:10px;padding:24px 32px;text-align:center;box-shadow:0 12px 40px rgba(0,0,0,.25);white-space:pre-wrap}
.qr-modal{width:340px}
/* 二维码是腾讯 ptqrshow 返回的 PNG 原图，原始尺寸较小；按原始尺寸显示不放大拉伸，pixelated 防插值模糊 */
.qr-img{width:auto;height:auto;image-rendering:pixelated}
</style>
