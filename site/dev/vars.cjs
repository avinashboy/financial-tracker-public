// Writes .dev.vars with random test secrets for this computer. Run: node dev/vars.cjs open|done
const fs = require('fs'), c = require('crypto'), f = __dirname + '/../.dev.vars'
const old = fs.existsSync(f) ? Object.fromEntries(fs.readFileSync(f, 'utf8').trim().split(/\r?\n/).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])) : {}
const v = { ...old, ENCRYPTION_KEY: old.ENCRYPTION_KEY || c.randomBytes(32).toString('hex'), SITE_ORIGIN: 'http://localhost:3000', API_SECRET: old.API_SECRET || c.randomBytes(32).toString('hex'), SETUP_CODE: old.SETUP_CODE || c.randomBytes(12).toString('hex') }
v.PASSKEY_SETUP_DONE = process.argv[2] === 'open' ? 'false' : 'true'
fs.writeFileSync(f, Object.entries(v).map(([k, x]) => `${k}=${x}`).join('\n') + '\n')
