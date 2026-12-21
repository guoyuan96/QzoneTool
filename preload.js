const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('api',{
 login:(sec)=>ipcRenderer.invoke('qzone:login',sec),
 cancelLogin:()=>ipcRenderer.invoke('qzone:cancel-login'),
 albums:()=>ipcRenderer.invoke('qzone:albums'),
 session:()=>ipcRenderer.invoke('qzone:session'),
 accounts:()=>ipcRenderer.invoke('qzone:accounts'), // 已登录账号列表（只有 QQ 号，无 cookie）
 selectAccount:(uin)=>ipcRenderer.invoke('qzone:select-account',uin), // 点选账号免扫码验证进相册
 logout:(failed)=>ipcRenderer.invoke('qzone:logout',failed), // 带当前失败列表，退出时一并追加进 .log
 chooseDir:()=>ipcRenderer.invoke('qzone:choose-dir'),
 download:(a)=>ipcRenderer.invoke('qzone:download',a),
 redownload:(a)=>ipcRenderer.invoke('qzone:redownload',a),
 exportFailed:(a)=>ipcRenderer.invoke('qzone:export-failed',a),
 clientError:(a)=>ipcRenderer.invoke('qzone:client-error',a), // 全局致命错误写 userData/logs/client-error.log（主进程改动，需打包后生效）
 on:(ch,cb)=>ipcRenderer.on(ch,(_e,v)=>cb(v))
})
