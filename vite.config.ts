import fs from 'node:fs'
import path from 'node:path'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, type Plugin } from 'vite'

/**
 * Stamps a unique build hash/timestamp into `dist/sw.js` on every production
 * build so mobile/tablet PWAs automatically detect new Vercel deployments
 * and purge stale caches without manual version bumps.
 */
function stampServiceWorkerVersion(): Plugin {
  return {
    name: 'stamp-sw-version',
    apply: 'build',
    writeBundle(options) {
      const outDir = options.dir ?? path.resolve(process.cwd(), 'dist')
      const swPath = path.join(outDir, 'sw.js')
      if (!fs.existsSync(swPath)) return

      const buildVersion = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
      const contents = fs.readFileSync(swPath, 'utf8')
      const stamped = contents.replaceAll('__BUILD_VERSION__', buildVersion)
      fs.writeFileSync(swPath, stamped, 'utf8')
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), stampServiceWorkerVersion()],
})
