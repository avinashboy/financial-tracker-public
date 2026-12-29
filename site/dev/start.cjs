// Everything needed to try the site on this computer. Run: npm run dev
const fs = require('fs'), { execFileSync, spawn } = require('child_process'), site = __dirname + '/..'
const busy = (port) => new Promise((yes) => { const c = require('net').connect(port, 'localhost', () => { c.destroy(); yes(true) }).on('error', () => yes(false)) })

async function main() {
  if (await busy(3000)) return console.log('\nThe site is already running. Open http://localhost:3000\nTo restart it, stop the other one first.\n')
  const wrangler = (...a) => { try { execFileSync(process.execPath, [site + '/node_modules/wrangler/bin/wrangler.js', 'd1', ...a], { cwd: site, stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, CI: '1' } }) } catch (err) { console.error(String(err.stderr || err)); process.exit(1) } }
  // A fresh copy of the project has no settings of its own yet. The placeholders are enough on this computer.
  if (!fs.existsSync(site + '/wrangler.jsonc')) fs.copyFileSync(site + '/wrangler.example.jsonc', site + '/wrangler.jsonc')
  if (!fs.existsSync(site + '/.dev.vars')) execFileSync(process.execPath, [__dirname + '/vars.cjs', 'open'])
  // Settings from before saved keys were encrypted do not have this one yet.
  const vars = fs.readFileSync(site + '/.dev.vars', 'utf8')
  if (!/^ENCRYPTION_KEY=./m.test(vars)) fs.writeFileSync(site + '/.dev.vars', vars.trimEnd() + `\nENCRYPTION_KEY=${require('crypto').randomBytes(32).toString('hex')}\n`)
  wrangler('migrations', 'apply', 'financial-tracker', '--local')
  if (fs.existsSync(site + '/../data/start-lists.sql')) wrangler('execute', 'financial-tracker', '--local', '--file', '../data/start-lists.sql')
  const run = (...a) => { const p = spawn(process.execPath, a, { cwd: site, stdio: 'inherit' }); process.on('exit', () => p.kill()); return p }
  // A copy of the workbook in memory stands in for Google Sheets until you link your own under Settings > Years.
  if (require('./excel.cjs').newest() || fs.existsSync(__dirname + '/data/wb.json')) run(__dirname + '/sheet.cjs')
  run(site + '/node_modules/vite/bin/vite.js', 'dev', '--port', '3000', '--strictPort').on('exit', (c) => process.exit(c ?? 0))
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(0))
}
main()
