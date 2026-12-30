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

/** integration/ 是主游戏内嵌小游戏外壳，不作为独立站点被搜索引擎收录 */
function noindexHtml(dir) {
  let n = 0
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name)
    if (entry.isDirectory()) n += noindexHtml(p)
    else if (entry.name.endsWith('.html')) {
      const html = fs.readFileSync(p, 'utf8')
      if (!html.includes('name="robots"')) {
        fs.writeFileSync(p, html.replace(/<head[^>]*>/i, (m) => `${m}\n  <meta name="robots" content="noindex, nofollow" />`))
        n++
      }
    }
  }
  return n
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
      const marked = noindexHtml(dest)
      console.log(`[copy-integration] ${files} 个文件 → dist/integration（${marked} 个 HTML 标记 noindex）`)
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
