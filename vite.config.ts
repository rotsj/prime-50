import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'offline-snapshot',
      apply: 'build',
      closeBundle() {
        const files = readdirSync('dist', { recursive: true, withFileTypes: true })
          .filter((f) => f.isFile() && !['_headers', 'sw.js'].includes(f.name))
          .map((f) => (f.parentPath + '/' + f.name).replace(/^dist/, ''))
          .sort()
        const hash = createHash('sha256')
        const worker = readFileSync('src/service-worker.js', 'utf8')
        hash.update(worker)
        for (const path of files) {
          const data = readFileSync('dist' + path)
          if (data.length >= 25 * 1024 * 1024) throw Error(path + ' exceeds Cloudflare Pages limit')
          hash.update(path).update(data)
        }
        writeFileSync(
          'dist/sw.js',
          worker
            .replace('__VERSION__', hash.digest('hex').slice(0, 16))
            .replace('__FILES__', JSON.stringify(files)),
        )
      },
    },
  ],
  build: { chunkSizeWarningLimit: 1500 },
  resolve: { alias: [{ find: /^three$/, replacement: 'three/webgpu' }] },
})
