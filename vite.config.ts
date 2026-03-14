import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, loadEnv} from 'vite';

// Vite 配置
export default defineConfig(({mode}) => {
  // 加载环境变量
  const env = loadEnv(mode, '.', '');
  return {
    base: './',
    plugins: [react(), tailwindcss()],
    define: {
      // 将 Gemini API Key 注入到 process.env 中
      'process.env.GEMINI_API_KEY': JSON.stringify(env.GEMINI_API_KEY),
    },
    resolve: {
      alias: {
        // 设置路径别名 @ 指向根目录
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // 在 AI Studio 中 HMR 是禁用的，通过 DISABLE_HMR 环境变量控制
      // 请勿修改：文件监听已禁用，以防止在代理编辑期间出现闪烁
      hmr: process.env.DISABLE_HMR !== 'true',
    },
  };
});
