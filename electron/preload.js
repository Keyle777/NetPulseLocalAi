const { contextBridge, ipcRenderer } = require('electron');

// 暴露受保护的 API 到渲染进程
contextBridge.exposeInMainWorld('electron', {
  platform: process.platform,
  // 可以在这里添加更多原生功能，如执行本地 ping 命令
});
