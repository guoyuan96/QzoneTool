// QQ空间相册下载 Electron 主进程：复用 Python 版 login.py/qzone.py 逻辑
// 二维码直连 ptqrshow/ptqrlogin；相册 fcg_list_album_v3；照片 cgi_list_photo 分页30；
// 下载流式写盘+.part断点续传(Range)+重试3次+本地已有跳过+失败带原因。恒定内存：分页处理不囤全量。
const {app,BrowserWindow,ipcMain,dialog,net,session}=require('electron')
const path=require('path'),fs=require('fs'),https=require('https'),http=require('http'),os=require('os')
let win,cookies={},uin='',loginGen=0
// 退出登录写 .log 用：本次登录的相册/原数据/失败列表在主进程留一份，退出时与登录信息一起追加进日志
let lastAlbums=[],lastAlbumRaw=null,lastAlbumRawText='',lastFailed=[],currentLogFile='',tracedLogFile=''
const jar=new Map() // 同 Python http.cookiejar：按 域名|路径|名字 存，不按名字摊平覆盖
const UA='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36' // 与 login.py UA 逐字一致
// 界面热更新（照 proxy-app/ClashData）：优先加载桌面源码目录的 renderer-dist
// （~/Desktop/qzone-downloader/renderer-dist），改完界面只需把新构建的 renderer-dist
// 同步到桌面源码目录，App 监听到变化自动刷新，不用重新打包。
// 外部文件比打包内旧时不用（避免拿旧界面盖新包）；主进程 main.js 改动仍需重新打包/重启，界面改动不用。
// 路径可用环境变量 QZONE_RENDERER 覆盖（指向 index.html）。
const extDist=process.env.QZONE_RENDERER||path.join(os.homedir(),'Desktop','qzone-downloader','renderer-dist','index.html')
const distFile=path.join(__dirname,'renderer-dist','index.html')
const mtime=f=>{try{return fs.statSync(f).mtimeMs}catch{return 0}}
function startHotReload(){
 let hotSig=mtime(extDist)+':'+(()=>{try{return fs.statSync(extDist).size}catch{return 0}})(),hotTimer=null
 const checkHot=()=>{ // 同步工具常是整文件替换，fs.watch 易丢事件，2 秒轮询 mtime+size 兜底
  const sig=mtime(extDist)+':'+(()=>{try{return fs.statSync(extDist).size}catch{return 0}})()
  if(sig===hotSig||!fs.existsSync(extDist))return
  hotSig=sig;clearTimeout(hotTimer)
  hotTimer=setTimeout(()=>{if(win&&!win.isDestroyed())win.loadFile(extDist)},600)} // 等 assets 同步完再刷，避免刷到一半白屏
 try{fs.watch(path.dirname(extDist),checkHot)}catch{}
 setInterval(checkHot,2000).unref?.()}
let quitting=false
function createWindow(){if(win&&!win.isDestroyed()){if(win.isMinimized())win.restore();win.show();win.focus();return win}
 const w=new BrowserWindow({width:880,height:640,backgroundColor:'#f0f0f0',
 webPreferences:{preload:path.join(__dirname,'preload.js'),contextIsolation:true,nodeIntegration:false}})
 win=w;w.on('closed',()=>{if(win===w)win=null})
 const curDist=(fs.existsSync(extDist)&&mtime(extDist)>=mtime(distFile))?extDist:distFile
 w.loadFile(curDist);return w}
// QQ 号 cookie 是 o+十位补零（如 o0123456789），去掉 o 和前导零才是真实号码（九位就九位，不补零）
const normalizeUin=v=>String(v||'').trim().replace(/^o/i,'').replace(/^0+(?=\d)/,'')
const sessionFile=()=>path.join(app.getPath('userData'),'qzone-session.json')
function saveSession(){try{fs.mkdirSync(path.dirname(sessionFile()),{recursive:true})
 fs.writeFileSync(sessionFile(),JSON.stringify({uin,cookies}),{mode:0o600})}catch{}}
function loadSession(){try{const s=JSON.parse(fs.readFileSync(sessionFile(),'utf8'))
 if(s&&s.uin&&s.cookies&&(s.cookies.p_skey||s.cookies.skey)){uin=normalizeUin(s.uin);cookies=s.cookies
  jar.clear();for(const[k,v]of Object.entries(cookies))jar.set('qzone.qq.com|/|'+k,{name:k,value:v,domain:'qzone.qq.com',hostOnly:false,path:'/'})}}catch{}}
function clearSession(){cookies={};jar.clear();uin=''
 lastAlbums=[];lastAlbumRaw=null;lastAlbumRawText='';lastFailed=[];currentLogFile='';tracedLogFile=''
 try{fs.unlinkSync(sessionFile())}catch{}}
app.whenReady().then(()=>{loadSession();createWindow();startHotReload()})
// macOS 点 X 只关窗口不退出 App，点 Dock 图标 activate 重开窗口；真正退出走 Cmd+Q/右键退出
app.on('before-quit',()=>{quitting=true})
app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit()})
app.on('activate',()=>{if(!quitting)createWindow()})
const emit=(ch,v)=>win&&!win.isDestroyed()&&win.webContents.send(ch,v)
// 登录信息框：二维码/扫码请求/回调地址、cookie 名称、重要返回，带颜色分类发渲染层。
// cookie 值一律脱敏（只显示名称和长度），URL 里 sig/token/key/g_tk 等参数值打码，绝不把 p_skey 等真值发到界面。
let loginTrace=[]
const maskUrl=u=>{try{const url=new URL(u)
  for(const k of[...url.searchParams.keys()])
   if(/sig|token|key|secret|password|g_tk/i.test(k))url.searchParams.set(k,'***')
  return url.href}catch{return String(u).replace(/([?&][^=]*(?:sig|token|key|g_tk)[^=]*=)[^&]*/gi,'$1***')}}
const cookieNamesText=()=>Object.entries(cookies).map(([k,v])=>`${k}=****(${String(v).length}位)`).join('，')||'（无）'
function trace(label,text,kind='info'){const e={time:new Date().toLocaleTimeString('zh-CN',{hour12:false}),
 label,text:String(text),kind};loginTrace.push(e);emit('login:trace',e);return e}
// === .log 日志：文件名 QQ号_日期时间戳.log，退出登录时把登录/cookie/相册/JSON原数据/失败列表全部写入 ===
// 首次登录按当前时间戳定文件名并记进 qzone-log-index.json；同一 QQ 重复登录复用同一文件、
// 用 appendFileSync（追加 open 'a'）往后写，绝不覆盖。cookie 值脱敏，只记名称/域名/路径/长度。
const pad2=n=>String(n).padStart(2,'0')
const timestamp=(d=new Date())=>`${d.getFullYear()}${pad2(d.getMonth()+1)}${pad2(d.getDate())}${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}`
const logDir=()=>path.join(app.getPath('userData'),'logs')
const logIndexFile=()=>path.join(app.getPath('userData'),'qzone-log-index.json')
function ensureLogFile(){if(!uin)return''
 if(currentLogFile&&path.basename(currentLogFile).startsWith(uin+'_'))return currentLogFile
 let index={};try{index=JSON.parse(fs.readFileSync(logIndexFile(),'utf8'))||{}}catch{}
 let name=index[uin]
 if(!name||!/^[\w.-]+\.log$/.test(name)){name=`${uin}_${timestamp()}.log`;index[uin]=name
  try{fs.mkdirSync(path.dirname(logIndexFile()),{recursive:true})
   fs.writeFileSync(logIndexFile(),JSON.stringify(index,null,2),{mode:0o600})}catch{}}
 currentLogFile=path.join(logDir(),name)
 if(tracedLogFile!==currentLogFile){tracedLogFile=currentLogFile
  trace('日志文件',`${currentLogFile}（退出登录时追加写入，重复登录不覆盖）`,'info')}
 return currentLogFile}
function cookieInfoText(){const rows=[...jar.values()].map(c=>
  `${c.name}=****(${String(c.value).length}位) domain=${c.domain} path=${c.path}`)
 return rows.length?rows.join('\n'):cookieNamesText()}
function lanIpText(){const ips=[]
 for(const list of Object.values(os.networkInterfaces()))
  for(const n of list||[])if(n.family==='IPv4'&&!n.internal)ips.push(n.address)
 return ips.length?[...new Set(ips)].join(','):'未获取到'}
function fetchIpDirect(url){return new Promise(resolve=>{
 let req;try{req=https.get(url,{headers:{'User-Agent':'Mozilla/5.0'}},r=>{
  const chunks=[];r.on('data',c=>chunks.push(c));r.on('end',()=>{
   const ip=Buffer.concat(chunks).toString().trim()
   resolve(r.statusCode===200&&/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)?ip:'')})
  r.on('error',()=>resolve(''))})}catch{return resolve('')}
 req.setTimeout(4000,()=>req.destroy());req.on('error',()=>resolve(''))})}
async function publicIpText(){ // Node https 直连（不走系统代理），拿到的是本机公网出口 IP
 for(const url of['https://api.ipify.org','https://ipv4.icanhazip.com']){
  const ip=await fetchIpDirect(url);if(ip)return ip}
 return'未获取到'}
async function proxyIpText(){ // Electron net 走系统/会话代理，拿到的是代理出口 IP；无代理则明说
 try{
  const rule=session&&session.defaultSession?await session.defaultSession.resolveProxy('https://api.ipify.org'):'DIRECT'
  if(!rule||/^DIRECT/i.test(rule.trim()))return'无代理'
  return await new Promise(resolve=>{
   let req;try{req=net.request('https://api.ipify.org')}catch{return resolve('未获取到')}
   const chunks=[];const timer=setTimeout(()=>{try{req.abort()}catch{};resolve('未获取到')},4000)
   req.on('response',r=>{r.on('data',c=>chunks.push(c));r.on('end',()=>{
     clearTimeout(timer);const ip=Buffer.concat(chunks).toString().trim()
     resolve(/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)?ip:'未获取到')})
    r.on('error',()=>{clearTimeout(timer);resolve('未获取到')})})
   req.on('error',()=>{clearTimeout(timer);resolve('未获取到')});req.end()})
 }catch{return'未获取到'}}
async function writeLogoutLog(failedFromRenderer){if(!uin)return''
 const file=ensureLogFile();if(!file)return''
 const failed=Array.isArray(failedFromRenderer)?failedFromRenderer:lastFailed
 const [publicIp,proxyIp]=await Promise.all([publicIpText(),proxyIpText()])
 let isAppend=false;try{isAppend=fs.existsSync(file)&&fs.statSync(file).size>0}catch{}
 const lines=[]
 if(isAppend)lines.push('- '.repeat(35).trim()) // 追加才加虚线分割线，第一次写入不加
 // 每段第一行：QQ号 + 公网IP + 局域网IP + 代理IP（第一次写入即文件第一行，追加时在分割线后同样写）
 lines.push(`QQ号：${uin} 公网IP：${publicIp} 局域网IP：${lanIpText()} 代理IP：${proxyIp}`,
  `[${new Date().toLocaleString('zh-CN',{hour12:false})}] 退出登录`,
  '','--- 登录信息 ---')
 if(loginTrace.length)for(const e of loginTrace)lines.push(`${e.time} [${e.label}] ${e.text}`)
 else lines.push('（无）')
 lines.push('','--- Cookie 信息（值已脱敏，只记名称/域名/路径/长度）---',cookieInfoText())
 lines.push('','--- 相册列表 ---')
 if(lastAlbums.length)lastAlbums.forEach((a,i)=>lines.push(`${i+1}. ${a.name}（${a.total} 张） id=${a.id}`))
 else lines.push('（无）')
 lines.push('','--- 相册接口 JSON 原数据 ---',
  lastAlbumRaw?JSON.stringify(lastAlbumRaw,null,2):(lastAlbumRawText||'（无）'))
 lines.push('','--- 失败列表 ---',`共 ${failed.length} 张`)
 failed.forEach((f,i)=>{lines.push(`${i+1}. [${f.album}] ${f.path}`,`   原因：${f.reason}`)
  if(f.url)lines.push(`   地址：${f.url}`)})
 lines.push('')
 try{fs.mkdirSync(path.dirname(file),{recursive:true})
  fs.appendFileSync(file,lines.join('\n'),'utf8') // 追加写入：重复登录往同一文件后加，不覆盖旧日志
  return file}catch{return ''}}
const hash33=s=>{let e=0;for(const c of s)e+=(e<<5)+c.charCodeAt(0);return 2147483647&e}
const gtk=()=>{const s=cookies.p_skey||cookies.skey||'';let h=5381;for(const c of s)h+=(h<<5)+c.charCodeAt(0);return h&0x7fffffff}
// === cookie jar（同 Python login.py 的 CookieJar + qzone.py 的摊平发送）===
// 登录阶段（xlogin/ptqrshow/ptqrlogin/check_sig）：同 cookiejar，只发域名匹配的 cookie。
// 登录完成后 Python _cookie_dict() 把 jar 全部 cookie 摊平成 dict，qzone.py
// cookie_dict_to_header() 不分域名全部发送。旧 Electron 版相册接口也按域名过滤，
// check_sig 跳转里若 p_skey 是窄域名/无 Domain（host-only），到 user.qzone.qq.com
// 就被过滤掉，接口返回 code -3000 未登录——这就是扫码成功却拿不到相册的原因。
function syncFlat(){cookies={};for(const c of jar.values())cookies[c.name]=c.value}
function storeCookies(url,setCookie){
 let host='';try{host=new URL(url).hostname.toLowerCase()}catch{}
 for(const sc of setCookie||[]){
  const m=sc.match(/^\s*([^=;]+)=([^;]*)/);if(!m)continue
  const name=m[1].trim(),value=m[2]
  const dm=sc.match(/;\s*domain=\.?([^;]+)/i)
  const domain=dm?dm[1].trim().toLowerCase():host,hostOnly=!dm
  const pm=sc.match(/;\s*path=([^;]+)/i),path=pm?pm[1].trim():'/'
  const key=domain+'|'+path+'|'+name
  const em=sc.match(/;\s*expires=([^;]+)/i),mm=sc.match(/;\s*max-age=(-?\d+)/i)
  const expired=(mm&&Number(mm[1])<=0)||(em&&Date.parse(em[1])<=Date.now())
  if(expired)jar.delete(key) // 同 cookiejar：过期/删除 cookie 只删该域名那一条，不覆盖其它域名的同名 cookie
  else jar.set(key,{name,value,domain,hostOnly,path})}
 syncFlat()}
function jarCookieHeader(url){ // 登录阶段：同 cookiejar 域名匹配（host-only 只发本机名，Domain 后缀匹配）
 let host='';try{host=new URL(url).hostname.toLowerCase()}catch{}
 const seen=new Map()
 for(const c of jar.values())
  if(c.hostOnly?host===c.domain:(host===c.domain||host.endsWith('.'+c.domain)))seen.set(c.name,c.value)
 return[...seen].map(([k,v])=>`${k}=${v}`).join('; ')}
const flatCookieHeader=()=>Object.entries(cookies).map(([k,v])=>`${k}=${v}`).join('; ') // API 阶段：同 qzone.py 全部发送
// mode='jar' 登录阶段按域名发；mode='flat' 相册/照片接口全部发（同 Python）
// 照片原图地址常是 http://（接口就这么返回），原 Python aiohttp 同时支持 http/https 并跟随重定向。
// 旧 Electron 只 require https 且 https.get('http://...') 同步抛 ERR_INVALID_PROTOCOL，
// 异常穿透 Promise.all 把整批下载打死。按协议选模块，http/https/协议相对地址都支持。
const normalizeUrl=u=>{u=String(u||'').trim();return u.startsWith('//')?'https:'+u:u}
const transport=u=>new URL(u).protocol==='http:'?http:https
function get(url,headers={},redirects=10,mode='jar'){return new Promise((res,rej)=>{
 url=normalizeUrl(url)
 const cookie=mode==='flat'?flatCookieHeader():jarCookieHeader(url)
 let req;try{req=transport(url).get(url,{headers:{'User-Agent':UA,Referer:'https://qzone.qq.com/',...(cookie?{Cookie:cookie}:{}),...headers}},r=>{
  const chunks=[];r.on('data',c=>chunks.push(c));r.on('end',()=>{
   storeCookies(url,r.headers['set-cookie']) // 每一跳都收：check_sig 302 的 Set-Cookie 里有 p_skey/uin
   if(redirects>0&&[301,302,303,307,308].includes(r.statusCode)&&r.headers.location)
    return get(new URL(r.headers.location,url).href,headers,redirects-1,mode).then(res,rej)
   res({status:r.statusCode,body:Buffer.concat(chunks),headers:r.headers})})
  r.on('error',rej)})}catch(e){return rej(e)}
 req.setTimeout(30000,()=>req.destroy(new Error('请求超时（30秒）')));req.on('error',rej)})}
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
async function login(_e,timeoutSec){
 loginTrace=[];trace('开始登录','先检查已保存 cookie，有效则不扫码')
 const existing=await checkSession() // cookie 有效期内直接复用，不重复扫码
 if(existing.ok){trace('登录成功',`复用已保存 cookie，QQ号 ${uin}，相册 ${existing.albums.length} 个`,'ok')
  return{ok:true,uin,reused:true,albums:existing.albums,raw:existing.raw,rawText:existing.rawText,trace:[...loginTrace]}}
 const gen=++loginGen;clearSession()
 // 与渲染层倒计时同一秒数（默认10，钳制5-180）：主进程 deadline 兜底停轮询，不只靠渲染层定时器
 const sec=Math.min(180,Math.max(5,Math.round(Number(timeoutSec))||10))
 // deadline 只管「等待扫码」阶段。已扫码待确认时延长，确认后进入验证阶段不再受它限制，
 // 否则用户刚在手机点确认、窗口就被倒计时关掉并 cancel，cookie 还没拿到就结束了
 let deadline=Date.now()+sec*1000,confirmExtended=false
 const xlogin='https://xui.ptlogin2.qq.com/cgi-bin/xlogin?proxy_url=https://qzs.qq.com/qzone/v6/portal/proxy.html&daid=5&hide_title_bar=1&low_login=0&qlogin_auto_login=1&no_verifyimg=1&link_target=blank&appid=549000912&style=22&target=self&s_url=https://qzs.qq.com/qzone/v5/loginsucc.html?para=izone&pt_qr_app=%E6%89%8B%E6%9C%BAQQ%E7%A9%BA%E9%97%B4&pt_qr_link=https://z.qzone.com/download.html&self_regurl=https://qzs.qq.com/qzone/v6/reg/index.html&pt_qr_help_link=https://z.qzone.com/download.html&pt_no_auth=0'
 trace('登录页地址',maskUrl(xlogin),'url')
 await get(xlogin);const loginSig=cookies.pt_login_sig||''
 trace('cookie',cookieNamesText(),'cookie')
 while(Date.now()<deadline&&gen===loginGen){
  const qrUrl=`https://ssl.ptlogin2.qq.com/ptqrshow?appid=549000912&e=2&l=M&s=3&d=72&v=4&t=${Math.random()}&daid=5&pt_3rd_aid=0`
  trace('二维码地址',maskUrl(qrUrl),'url')
  const qr=await get(qrUrl)
  trace('cookie',cookieNamesText(),'cookie')
  if(!cookies.qrsig||qr.body.subarray(0,4).toString('hex')!=='89504e47'){ // 同 Python _fetch_qr 校验
    trace('二维码返回','未拿到 qrsig 或图片不是 PNG，获取失败','error')
    return{ok:false,closeReason:'verify-failed',reason:'获取登录二维码失败，请检查网络后重试',trace:[...loginTrace]}}
  if(gen!==loginGen||Date.now()>=deadline)break
  emit('login:qr','data:image/png;base64,'+qr.body.toString('base64'))
  const token=hash33(cookies.qrsig||'')
  let pollTraced=false,lastCode=''
  while(Date.now()<deadline&&gen===loginGen){
   const u=`https://ssl.ptlogin2.qq.com/ptqrlogin?u1=https%3A%2F%2Fqzs.qq.com%2Fqzone%2Fv5%2Floginsucc.html%3Fpara%3Dizone&ptqrtoken=${token}&ptredirect=0&h=1&t=1&g=1&from_ui=1&ptlang=2052&action=0-0-${Date.now()}&js_ver=20032614&js_type=1&login_sig=${encodeURIComponent(loginSig)}&pt_uistyle=40&aid=549000912&daid=5`
   if(!pollTraced){pollTraced=true;trace('扫码请求地址',maskUrl(u),'url')} // 只记第一次，轮询每2秒一条会刷屏
   let r;try{r=await get(u)}catch{await sleep(2000);continue} // 同 Python _poll：单次轮询失败等2秒继续，不整场失败
   if(gen!==loginGen)break // 已取消/超时：旧轮询结果不发状态、不算登录成功
   const text=r.body.toString()
   const m=text.match(/ptuiCB\('(\d+)'/);const code=m?m[1]:''
   if(code&&code!==lastCode){lastCode=code
     trace('扫码返回',`code=${code} ${{'66':'等待扫码','67':'已扫码，待手机确认','65':'二维码过期，自动刷新','0':'手机已确认'}[code]||'未知状态'}`,
       code==='0'?'ok':code==='65'?'warn':'info')}
   if(code==='66')emit('login:status','等待扫码…')
   else if(code==='67'){emit('login:status','已扫码，请在手机上确认')
     if(!confirmExtended){confirmExtended=true;deadline=Date.now()+60000
       emit('login:phase',{phase:'scanned',confirmSec:60})}} // 已扫码：给 60 秒确认，不再按扫码倒计时关窗
   else if(code==='65'){emit('login:status','二维码过期，自动刷新');break}
   else if(code==='0'){
     // 手机已确认：先通知渲染层停倒计时、窗口保持打开进入验证阶段，
     // 等拿到 cookie 并验证成功后才由渲染层关窗。确认≠登录成功，不能此时关窗/cancel
     emit('login:phase',{phase:'verifying'})
     emit('login:status','已确认，正在获取 cookie 并验证登录…')
     // code 0 只代表手机确认了，不等于拿到 cookie。必须走 check_sig 拿 p_skey/uin，
     // 再用相册接口验证 code===0，三步都过才算登录成功，否则是假成功
     const sig=text.match(/ptuiCB\('0','0','([^']+)'/)
     let sigUin=''
     if(sig){trace('回调地址',maskUrl(sig[1]),'url') // check_sig 地址，sig 参数已打码
       try{sigUin=new URL(sig[1]).searchParams.get('uin')||''}catch{}
       try{await get(sig[1])}catch(e){
         const reason='扫码已确认，但获取 cookie 失败（'+(e&&e.message||e)+'），登录失败，请重新扫码'
         trace('回调返回',reason,'error')
         clearSession();return{ok:false,closeReason:'verify-failed',reason,trace:[...loginTrace]}}}
     else trace('回调地址','扫码返回里没有 check_sig 回调地址','error')
     trace('cookie',cookieNamesText(),'cookie')
     uin=normalizeUin(cookies.uin||cookies.pt2gguin||sigUin)
     if(uin)trace('登录账号',`QQ号 ${uin}`,'ok')
     if(!uin||!(cookies.p_skey||cookies.skey)){
       const reason='扫码已确认，但未拿到登录 cookie（uin/p_skey 缺失），登录失败，请重新扫码'
       trace('登录失败',reason,'error')
       clearSession();return{ok:false,closeReason:'verify-failed',reason,trace:[...loginTrace]}}
     // 不访问 user.qzone 首页：Python 版没这一步，多余请求可能改写/清掉刚拿到的 cookie
     let verify
     try{verify=await fetchAlbums()}catch(e){verify={ok:false,code:null,raw:null,rawText:String(e&&e.message||e)}}
     if(!verify.ok){await sleep(1000)
       try{verify=await fetchAlbums()}catch{}}
     if(!verify.ok){
       const reason=`扫码已确认，但相册接口验证未登录（code=${verify.code}，已拿到cookie：${Object.keys(cookies).join(',')}），登录失败，请重新扫码`
       const raw=verify.raw,rawText=verify.rawText
       trace('登录失败',reason,'error');clearSession()
       return{ok:false,closeReason:'verify-failed',reason,code:verify.code,albums:[],raw,rawText,trace:[...loginTrace]}}
     saveSession();ensureLogFile()
     trace('登录成功',`QQ号 ${uin}，相册 ${verify.albums.length} 个，cookie 已保存`,'ok')
     return{ok:true,closeReason:'success',uin,albums:verify.albums,raw:verify.raw,rawText:verify.rawText,trace:[...loginTrace]}}
   await sleep(Math.max(0,Math.min(2000,deadline-Date.now())))}} // 不睡过 deadline，超时立即停轮询
 // 三种关闭分清：manual=用户手动关窗 cancel；timeout=等待扫码/确认超时；success/verify-failed 见上
 trace(gen!==loginGen?'手动关闭':'扫码超时',
   gen!==loginGen?'已手动关闭登录窗口':'扫码超时，本次已失效，请重新点击登录','warn')
 return gen!==loginGen?{ok:false,closeReason:'manual',reason:'已手动关闭登录窗口',trace:[...loginTrace]}
   :{ok:false,closeReason:'timeout',reason:'扫码超时，本次已失效，请重新点击登录',trace:[...loginTrace]}}
function parseJson(t){t=t.trim();const m=t.match(/^[A-Za-z_][\w.]*\s*\((.*)\)\s*;?\s*$/s);if(m)t=m[1]
 t=cleanControlChars(t) // 同 qzone.py parse_qzone_json：desc 等字段含裸控制字符时先转义再解析
 try{return JSON.parse(t)}catch{return null}}
function cleanControlChars(t){let out='',inStr=false,esc=false
 for(const ch of t){const code=ch.charCodeAt(0)
  if(inStr){if(esc){out+=ch;esc=false;continue}
   if(ch==='\\'){out+=ch;esc=true;continue}
   if(ch==='"'){inStr=false;out+=ch;continue}
   if(code<32){out+=code===9?'\\t':code===10?'\\n':code===13?'\\r':'\\u'+code.toString(16).padStart(4,'0');continue}
   out+=ch}
  else{if(ch==='"')inStr=true;out+=ch}}
 return out}
function extractAlbums(data){
 const d=(data&&data.data)||{};const seen=new Set(),albums=[]
 const push=list=>{for(const a of list||[]){
  const id=a.id||a.albumId||a.topicId||''
  const name=a.name||a.albumName||a.title||'未命名相册'
  const total=Number(a.total??a.picNum??a.photoNum??a.count??0)||0
  const key=id?String(id):`${name}|${total}`
  if(seen.has(key))continue;seen.add(key);albums.push({id:id||key,name,total})}}
 // 三处来源合并去重：只取分类列表会漏掉仅出现在排序/普通列表里的相册（如隐私相册）
 for(const cls of d.albumListModeClass||[])push(cls.albumList)
 push(d.albumListModeSort);push(d.albumList)
 return albums}
async function fetchAlbums(){
 const url=`https://user.qzone.qq.com/proxy/domain/photo.qzone.qq.com/fcgi-bin/fcg_list_album_v3?hostUin=${uin}&uin=${uin}&appid=4&pageStart=0&pageNum=100&inCharset=utf-8&outCharset=utf-8&mode=3&needUserInfo=1&sortOrder=1&g_tk=${gtk()}&t=${Math.floor(Date.now()/1000)}&format=json`
 trace('相册接口请求',maskUrl(url),'url')
 const rawText=(await get(url,{'User-Agent':'Mozilla/5.0',Referer:'https://user.qzone.qq.com/'},10,'flat')).body.toString() // 同 qzone.py list_albums 头与全量 cookie
 const data=parseJson(rawText)
 const ok=!!data&&data.code===0
 const albums=ok?extractAlbums(data):[]
 lastAlbumRaw=data;lastAlbumRawText=rawText;if(ok)lastAlbums=albums // 留存供退出登录写 .log
 trace('相册接口返回',`code=${data?data.code:'解析失败'}${ok?`，相册 ${albums.length} 个`:data&&data.message?`，${data.message}`:''}`,ok?'ok':'error')
 // raw 为接口返回的 JSON 原数据（未过滤），albums 由同一份原数据提取，表格与原数据必然一致
 return{ok,code:data?data.code:null,albums,raw:data,rawText}}
async function listAlbums(){const r=await fetchAlbums();if(r.ok)saveSession();return r}
async function checkSession(){
 if(!uin||!(cookies.p_skey||cookies.skey)){trace('已保存 cookie','无有效已保存 cookie，需要扫码登录','warn')
  return{ok:false,trace:[...loginTrace]}}
 trace('已保存 cookie',cookieNamesText(),'cookie')
 try{const r=await fetchAlbums()
  if(r.ok){saveSession();ensureLogFile();return{ok:true,uin,albums:r.albums,raw:r.raw,rawText:r.rawText,trace:[...loginTrace]}}
 }catch(e){trace('验证失败',String(e&&e.message||e),'error')}
 trace('已保存 cookie','已失效，需要重新扫码','warn')
 return{ok:false,trace:[...loginTrace]}} // cookie 已失效：调用方走扫码；不主动删，扫码登录开始时才清
async function logout(_e,failed){loginGen++
 const logFile=await writeLogoutLog(failed) // 先把本次登录全部信息追加进 .log，再清会话
 clearSession();loginTrace=[];return{ok:true,logFile}}
const sanitize=s=>String(s??'').replace(/[\\/:*?"<>|]/g,'_').trim() // 同 Python sanitize
function downloadOne(url,file){return new Promise(resolve=>{
 // 同 Python qzone.py download_one：http/https 都下、跟随重定向、超时120秒、
 // 重试3次退避1秒/3秒、.part+Range断点续传、<100字节算空文件。
 // 任何单张失败只 resolve fail 带原因，绝不 reject 打死整批。
 try{if(fs.existsSync(file)&&fs.statSync(file).size>100)return resolve({status:'skip'})}catch{}
 const tmp=file+'.part';let attempt=0
 const retryOrFail=reason=>{if(++attempt<3)setTimeout(tryOnce,attempt===1?1000:3000)
   else resolve({status:'fail',reason:String(reason&&reason.message||reason)})}
 const tryOnce=()=>{
  let offset=0;try{offset=fs.existsSync(tmp)?fs.statSync(tmp).size:0}catch{}
  const headers={'User-Agent':'Mozilla/5.0',Referer:'https://user.qzone.qq.com/'}
  if(offset)headers.Range=`bytes=${offset}-`
  const go=(u,redirects)=>{
   let req;try{req=transport(u).get(u,{headers},r=>{
    if([301,302,303,307,308].includes(r.statusCode)&&r.headers.location&&redirects>0){
      r.resume();return go(new URL(r.headers.location,u).href,redirects-1)}
    if(![200,206].includes(r.statusCode)){r.resume();return retryOrFail('HTTP '+r.statusCode)}
    const ws=fs.createWriteStream(tmp,{flags:offset&&r.statusCode===206?'a':'w'})
    let settled=false
    const fail=e=>{if(settled)return;settled=true;try{ws.destroy()}catch{};retryOrFail(e)}
    r.on('error',fail);ws.on('error',fail)
    r.pipe(ws);ws.on('finish',()=>{if(settled)return;settled=true;ws.close(()=>{
      try{if(!fs.existsSync(tmp)||fs.statSync(tmp).size<100){
          try{fs.unlinkSync(tmp)}catch{}
          return resolve({status:'fail',reason:'服务器返回空文件'})}
        fs.renameSync(tmp,file);resolve({status:'ok'})}
      catch(e){resolve({status:'fail',reason:e.message})}})})
   })}catch(e){return retryOrFail(e)}
   req.setTimeout(120000,()=>req.destroy(new Error('下载超时（120秒）')))
   req.on('error',retryOrFail)}
  go(normalizeUrl(url),10)}
 tryOnce()})}
async function downloadAlbums({albums,saveDir,concurrency}){
 concurrency=Math.min(32,Math.max(1,Math.round(Number(concurrency))||12))
 const failed=[];let doneAll=0,totalAll=albums.reduce((s,a)=>s+a.total,0)
 for(const album of albums){
  const dir=path.join(saveDir,`QQ空间_${uin}`,sanitize(album.name)||'未命名');fs.mkdirSync(dir,{recursive:true})
  let ok=0,skip=0,fail=0,seq=0
  for(let start=0;start<album.total;start+=30){
   const url=`https://h5.qzone.qq.com/proxy/domain/photo.qzone.qq.com/fcgi-bin/cgi_list_photo?g_tk=${gtk()}&t=${Date.now()}&mode=0&idcNum=4&hostUin=${uin}&topicId=${album.id}&noTopic=0&uin=${uin}&pageStart=${start}&pageNum=30&skipCmtCount=0&singleurl=1&batchId=&inCharset=utf-8&outCharset=utf-8&format=json`
   const data=parseJson((await get(url,{'User-Agent':'Mozilla/5.0',Referer:'https://user.qzone.qq.com/'},10,'flat')).body.toString())
   const list=data?.data?.photoList||[];if(!list.length)break
   // 有界并发：分批 concurrency 个，恒定内存
   for(let i=0;i<list.length;i+=concurrency){
    await Promise.all(list.slice(i,i+concurrency).map(async p=>{
     seq++;const mySeq=seq
     const cands=[p.raw,p.url,p.pre].filter(Boolean)
     const u=cands.find(x=>x.includes('/b&bo='))||cands.find(x=>x.startsWith('http'))||''
     // 文件名与原 Python download_album_streaming 逐字一致（序号4位补零、ext 只 png/gif/jpg、
     // shoottime 清理非法字符、为空不加下划线），否则本地已有照片对不上号、会重复下载
     const ext=u.toLowerCase().includes('png')?'.png':u.toLowerCase().includes('gif')?'.gif':'.jpg'
     const shoot=sanitize(p.shoottime||p.uploadtime||'')
     const file=path.join(dir,shoot?`${String(mySeq).padStart(4,'0')}_${shoot}${ext}`:`${String(mySeq).padStart(4,'0')}${ext}`)
     if(fs.existsSync(file)&&fs.statSync(file).size>0){skip++}
     else if(!u){fail++;failed.push({album:album.name,path:file,url:'',reason:'接口未返回原图地址（可能已删除/视频/权限受限）'})}
     else{const r=await downloadOne(u,file)
       if(r.status==='ok')ok++;else if(r.status==='skip')skip++
       else{fail++;failed.push({album:album.name,path:file,url:u,reason:r.reason})}}
     doneAll++;emit('download:progress',{done:doneAll,total:totalAll,failed:failed.length})}))}
   if(list.length<30)break}
  emit('download:album-done',{album:album.name,ok,skip,fail,cumulativeFailed:failed.length})}
 lastFailed=failed;return{failed}}
ipcMain.handle('qzone:login',login)
ipcMain.handle('qzone:cancel-login',()=>{loginGen++}) // 代次失效：旧轮询下一次检查即退出，重新登录不受旧循环干扰
ipcMain.handle('qzone:albums',listAlbums)
ipcMain.handle('qzone:session',checkSession)
ipcMain.handle('qzone:logout',logout)
ipcMain.handle('qzone:choose-dir',async()=>{const r=await dialog.showOpenDialog(win,{properties:['openDirectory']});return r.canceled?'':r.filePaths[0]})
ipcMain.handle('qzone:download',(_e,a)=>downloadAlbums(a))
ipcMain.handle('qzone:redownload',async(_e,{failed,concurrency})=>{
 concurrency=Math.min(32,Math.max(1,Math.round(Number(concurrency))||12))
 const still=[];let ok=0,skip=0
 for(let i=0;i<failed.length;i+=concurrency)
  await Promise.all(failed.slice(i,i+concurrency).map(async f=>{
   if(fs.existsSync(f.path)&&fs.statSync(f.path).size>0){skip++;return}
   if(!f.url||!f.url.includes('/b&bo=')){still.push(f);return} // 无原图不拿预览图冒充成功
   fs.mkdirSync(path.dirname(f.path),{recursive:true})
   const r=await downloadOne(f.url,f.path)
   if(r.status==='ok')ok++;else if(r.status==='skip')skip++;else still.push({...f,reason:r.reason})}))
 lastFailed=still;return{ok,skip,failed:still}})
ipcMain.handle('qzone:export-failed',async(_e,failed)=>{
 const r=await dialog.showSaveDialog(win,{defaultPath:'失败图片地址.txt'});if(r.canceled)return''
 fs.writeFileSync(r.filePath,failed.map(f=>`相册：${f.album}\n路径：${f.path}\n原因：${f.reason}\n地址：${f.url}\n`).join('\n'));return r.filePath})
