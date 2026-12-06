import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import fs from 'node:fs'
import path from 'node:path'

// 构建后把四阶段整合外壳（integration/）一并复制进 dist，
// 这样 dist/index.html 的「方所之外」入口与 ?stage=N 深链在生产包里都能打开。
// 注：本机 Node 的 fs.cpSync 在这棵目录树上会异常退出，故手写递归复制。
function copyTree(src, dest) {
  let files = 0
  fs.mkdirSync(dest, { recursive: true })
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const from = path.join(src, entry.name)
    const to = path.join(dest, entry.name)
    if (entry.isDirectory()) files += copyTree(from, to)
    else {
      fs.copyFileSync(from, to)
      files++
    }
  }
  return files
}

function copyIntegration() {
  return {
    name: 'copy-integration',
    apply: 'build',
    writeBundle() {
      const src = path.join(process.cwd(), 'integration')
      const dest = path.join(process.cwd(), 'dist', 'integration')
      if (!fs.existsSync(src)) {
        console.warn('[copy-integration] 未找到 integration/，跳过')
        return
      }
      fs.rmSync(dest, { recursive: true, force: true })
      const files = copyTree(src, dest)
      console.log(`[copy-integration] ${files} 个文件 → dist/integration`)
    }
  }
}

export default defineConfig({
  plugins: [vue(), copyIntegration()],
  base: './',
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js']
  }
})
