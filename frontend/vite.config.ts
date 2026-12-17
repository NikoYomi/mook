import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ command }) => ({
  // 构建产物使用相对路径，配合后端注入的 <base href> 标签，
  // 同一份产物既能部署在根路径，也能部署在统一网关的 /app/mook 子路径下。
  // 开发服务器仍使用根路径，保证原有代理与热更新行为不变。
  base: command === 'build' ? './' : '/',
  plugins: [react(), tailwindcss()],
  build: {
    // 构建产物输出到 web/dist，由 Go 后端通过 go:embed 内嵌为单二进制
    outDir: '../web/dist',
    emptyOutDir: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/xterm')) return 'xterm'
          if (
            id.includes('node_modules/react') ||
            id.includes('node_modules/scheduler') ||
            id.includes('node_modules/zustand')
          ) {
            return 'vendor'
          }
          return undefined
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': { target: 'http://localhost:5866', changeOrigin: true },
      '/ws': { target: 'ws://localhost:5866', ws: true },
    },
  },
}))
