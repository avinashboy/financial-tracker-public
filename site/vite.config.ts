import { execFileSync } from 'node:child_process'
import { createReadStream, existsSync, readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { cloudflare } from '@cloudflare/vite-plugin'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/** Fonts and picture decoders some PDFs need. The site serves them itself under /pdf/, so nothing is fetched from anywhere else. */
function pdfFiles(): Plugin {
  const from = fileURLToPath(new URL('node_modules/pdfjs-dist/', import.meta.url)), type = (n: string) => (n.endsWith('.js') ? 'text/javascript' : 'application/octet-stream')
  const files = ['cmaps', 'standard_fonts', 'wasm'].flatMap((d) => readdirSync(from + d).filter((n) => d !== 'wasm' || n.endsWith('_nowasm_fallback.js')).map((n) => `${d}/${n}`))
  return {
    name: 'pdf-files',
    configureServer(server) {
      server.middlewares.use('/pdf', (req, res, next) => {
        const name = files.find((f) => '/' + f === req.url?.split('?')[0])
        if (!name || !existsSync(from + name)) return next()
        res.setHeader('content-type', type(name))
        createReadStream(from + name).pipe(res)
      })
    },
    generateBundle() {
      if (this.environment.name === 'client') for (const f of files) this.emitFile({ type: 'asset', fileName: 'pdf/' + f, source: readFileSync(from + f) })
    },
  }
}

/** The version of the script that belongs to this website, so Settings can tell when a sheet has an older one. */
const script = Number(/^const VERSION = (\d+);/m.exec(readFileSync(new URL('../apps-script/Code.gs', import.meta.url), 'utf8'))?.[1])
if (!script) throw new Error('Code.gs has no VERSION')

/** The version of the website, such as 1.39. The second number is how many commits there are, so it goes up by itself. */
function appVersion() {
  try {
    return `1.${execFileSync('git', ['rev-list', '--count', 'HEAD'], { cwd: fileURLToPath(new URL('.', import.meta.url)), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()}`
  } catch {
    return '1' // not in a Git folder
  }
}

export default defineConfig({
  define: { __SCRIPT_VERSION__: script, __APP_VERSION__: JSON.stringify(appVersion()) },
  plugins: [pdfFiles(), cloudflare({ viteEnvironment: { name: 'ssr' } }), tanstackStart(), react()],
})
