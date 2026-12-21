const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('api',{
 login:(sec)=>ipcRenderer.invoke('qzone:login',sec),
 cancelLogin:()=>ipcRenderer.invoke('qzone:cancel-login'),
 albums:()=>ipcRenderer.invoke('qzone:albums'),
 session:()=>ipcRenderer.invoke('qzone:session'),
 logout:(failed)=>ipcRenderer.invoke('qzone:logout',failed), // 带当前失败列表，退出时一并追加进 .log
 chooseDir:()=>ipcRenderer.invoke('qzone:choose-dir'),
 download:(a)=>ipcRenderer.invoke('qzone:download',a),
 redownload:(a)=>ipcRenderer.invoke('qzone:redownload',a),
 exportFailed:(a)=>ipcRenderer.invoke('qzone:export-failed',a),
 on:(ch,cb)=>ipcRenderer.on(ch,(_e,v)=>cb(v))
})
