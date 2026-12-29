// Reads an .xlsx file: [[tab name, { A1: [value, formula] }], ...]. It only reads; the file is never changed.
const fs = require('fs'), path = require('path'), zlib = require('zlib')
const DATA = path.join(__dirname, '../../data')
/** The newest workbook in data/, or undefined. Excel's own lock files (~$...) are skipped. */
const newest = () => !fs.existsSync(DATA) ? undefined : fs.readdirSync(DATA).filter((f) => /\.xlsx$/i.test(f) && !f.startsWith('~$')).map((f) => path.join(DATA, f)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0]

function unzip(file) {
  const b = fs.readFileSync(file), end = b.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1')), out = new Map()
  if (end < 0) throw new Error('This is not an .xlsx file: ' + file)
  for (let i = b.readUInt16LE(end + 10), p = b.readUInt32LE(end + 16); i > 0; i--) {
    const how = b.readUInt16LE(p + 10), size = b.readUInt32LE(p + 20), n = b.readUInt16LE(p + 28), at = b.readUInt32LE(p + 42)
    const from = at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28), raw = b.subarray(from, from + size)
    out.set(b.toString('utf8', p + 46, p + 46 + n), () => (how ? zlib.inflateRawSync(raw) : raw).toString('utf8'))
    p += 46 + n + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32)
  }
  return (name) => out.get(name)?.() ?? ''
}
const plain = (s) => s.replace(/&(?:#x([\da-f]+)|#(\d+)|(lt|gt|amp|quot|apos));/gi, (_, h, d, n) => (n ? { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }[n] : String.fromCodePoint(h ? parseInt(h, 16) : +d)))
const attr = (s, k) => plain(new RegExp(`\\s${k}="([^"]*)"`).exec(s)?.[1] ?? '')
const text = (s) => [...s.replace(/<rPh[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => plain(m[1])).join('')

function read(file) {
  const get = unzip(file), shared = [...get('xl/sharedStrings.xml').matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g)].map((m) => text(m[1]))
  const to = new Map([...get('xl/_rels/workbook.xml.rels').matchAll(/<Relationship\s[^>]*>/g)].map(([r]) => [attr(r, 'Id'), attr(r, 'Target')]))
  return [...get('xl/workbook.xml').matchAll(/<sheet\s[^>]*>/g)].map(([s]) => {
    const target = to.get(attr(s, 'r:id')), xml = get(target.startsWith('/') ? target.slice(1) : 'xl/' + target), cells = {}
    for (const [, a, body = ''] of xml.matchAll(/<c(\s[^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const v = /<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec(body)?.[1], f = /<f(?:\s[^>]*)?>([\s\S]*?)<\/f>/.exec(body)?.[1], t = attr(a, 't')
      const value = t === 's' ? shared[+v] : t === 'inlineStr' ? text(body) : v === undefined ? null : plain(v)
      if (value !== null || f) cells[attr(a, 'r')] = [value, f ? plain(f) : null]
    }
    return [attr(s, 'name'), cells]
  })
}
module.exports = { newest, read }
