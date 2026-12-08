import fs from 'node:fs'
import path from 'node:path'
import { defineConfig, type Plugin } from 'vite'

function githubPagesPlugin(): Plugin {
  let outDir = 'dist'
  return {
    name: 'github-pages-essentials',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir)
    },
    closeBundle() {
      if (!fs.existsSync(outDir)) return
      // Disable Jekyll processing on GitHub Pages
      fs.writeFileSync(path.join(outDir, '.nojekyll'), '')
      // Provide SPA fallback for direct URL visits
      const indexPath = path.join(outDir, 'index.html')
      const fallbackPath = path.join(outDir, '404.html')
      if (fs.existsSync(indexPath)) {
        fs.copyFileSync(indexPath, fallbackPath)
      }
    },
  }
}

export default defineConfig({
  base: '/a-soul-blog/',
  publicDir: 'public',
  plugins: [githubPagesPlugin()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2020',
  },
  server: {
    port: 5173,
    open: false,
  },
})
