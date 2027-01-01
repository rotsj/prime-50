import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { offlineSnapshot } from './src/offline-snapshot.ts'

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'offline-snapshot',
      apply: 'build',
      closeBundle() {
        const assets = readdirSync('dist', { recursive: true, withFileTypes: true })
          .filter((entry) => entry.isFile())
          .map((entry) => {
            const file = join(entry.parentPath, entry.name)
            return {
              path: '/' + relative('dist', file).split(sep).join('/'),
              size: statSync(file).size,
              read: () => readFileSync(file),
            }
          })
        const worker = offlineSnapshot(readFileSync('src/service-worker.js', 'utf8'), assets)
        writeFileSync('dist/sw.js', worker)
      },
    },
  ],
  build: { chunkSizeWarningLimit: 1500 },
  resolve: { alias: [{ find: /^three$/, replacement: 'three/webgpu' }] },
})
