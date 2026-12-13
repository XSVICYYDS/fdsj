/**
 * 把 dist 里的主游戏打包成一个可直接双击打开的 HTML 文件。
 * 做法：读取 dist/index.html，把外链的 JS/CSS 内联成 <script>/<style>。
 * ESM 的 import 已在 vite 构建时被打包为单块，不含外部依赖，
 * 内联后 file:// 协议下无网络请求，可直接运行。
 *
 * 小游戏（四阶段）仍以 integration/ 目录随 dist 一起交付；
 * 单文件版本是「主游戏经营层」，通过相对路径复用同目录 integration/。
 */
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.join(__dirname, '..')
const dist = path.join(root, 'dist')
const htmlPath = path.join(dist, 'index.html')
let html = fs.readFileSync(htmlPath, 'utf8')

// 内联 CSS
html = html.replace(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g, (m, href) => {
  const p = path.join(dist, href.replace(/^\.\//, ''))
  if (!fs.existsSync(p)) return m
  return `<style>\n${fs.readFileSync(p, 'utf8')}\n</style>`
})

// 内联 JS（保留 type="module"，内联模块在 file:// 下不发网络请求）
html = html.replace(/<script[^>]*src="([^"]+)"[^>]*><\/script>/g, (m, src) => {
  const p = path.join(dist, src.replace(/^\.\//, ''))
  if (!fs.existsSync(p)) return m
  return `<script type="module">\n${fs.readFileSync(p, 'utf8')}\n</script>`
})

// ---- 图标：file:// 下相对路径请求会被拒绝，标签页会显示空白图标 ----
// SVG 体积不足 1KB，直接 base64 内嵌，不增加可感知体积。
const b64 = (p, mime) => `data:${mime};base64,${fs.readFileSync(p).toString('base64')}`

const svgPath = path.join(dist, 'favicon.svg')
const touchPath = path.join(dist, 'apple-touch-icon.png')

// 移除原有的全部图标 / manifest 声明，统一重建
html = html.replace(/[ \t]*<link rel="(icon|apple-touch-icon|manifest)"[^>]*>\s*\n?/g, '')

const iconTags = []
if (fs.existsSync(svgPath)) {
  iconTags.push(`<link rel="icon" type="image/svg+xml" href="${b64(svgPath, 'image/svg+xml')}">`)
}
if (fs.existsSync(touchPath)) {
  iconTags.push(`<link rel="apple-touch-icon" href="${b64(touchPath, 'image/png')}">`)
}
if (iconTags.length) {
  html = html.replace('</head>', `${iconTags.join('\n  ')}\n</head>`)
}

const outPath = path.join(root, '方的世界-单文件版.html')
fs.writeFileSync(outPath, html, 'utf8')
console.log(`[standalone] ${path.relative(root, outPath)} (${(fs.statSync(outPath).size / 1024).toFixed(1)} KB)`)
