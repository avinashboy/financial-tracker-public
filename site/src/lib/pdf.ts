import type { PDFDocumentProxy } from 'pdfjs-dist'

/* Opens a PDF, finds private details, and makes a new one without them. All of it happens in the browser: this file never sends anything. */

/** Part of a page, from 0 to 1 of its width and height. */
export interface Box { x: number; y: number; w: number; h: number }
/** One line of text, with where each piece of it is. */
interface Line { text: string; parts: { at: number; end: number; box: Box; money: boolean }[] }
/** image is the whole page as a picture. width and height are its size on paper. */
export interface Page { /** The name of the PDF it is from. */ file?: string; image: string; width: number; height: number; lines: Line[] }

/** The most pages a PDF can have, and the most that can be sent to the AI. */
export const PAGES = 60, SEND = 15
/** The longest side of a page picture. Small print stays readable. */
const SIDE = 2200

export class Locked extends Error { constructor(readonly wrong: boolean) { super('locked') } }
export class TooLong extends Error {}

const library = async () => {
  const [pdf, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')])
  pdf.GlobalWorkerOptions.workerSrc = worker.default
  return pdf
}
/** Gets everything ready, so a file can be opened with the internet switched off. */
export async function prepare() {
  if (import.meta.env.SSR) return null!
  const pdf = await library()
  return { pdf, worker: await running(pdf) }
}
let worker: Promise<InstanceType<Awaited<ReturnType<typeof library>>['PDFWorker']>> | undefined
const running = (pdf: Awaited<ReturnType<typeof library>>) => (worker ??= (async () => { const w = new pdf.PDFWorker(); await w.promise; return w })().catch((err) => { worker = undefined; throw err }))

export async function openPdf(file: Uint8Array, password: string): Promise<Page[]> {
  const { pdf, worker } = await prepare()
  let doc: PDFDocumentProxy | undefined
  const task = pdf.getDocument({ data: file.slice(), password, worker, disableWorkerRendering: true, useWasm: false, useSystemFonts: true, wasmUrl: '/pdf/wasm/', standardFontDataUrl: '/pdf/standard_fonts/', cMapUrl: '/pdf/cmaps/', cMapPacked: true, verbosity: 0 })
  try {
    doc = await task.promise
    if (doc.numPages > PAGES) throw new TooLong()
    const pages: Page[] = []
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i), paper = page.getViewport({ scale: 1 }), view = page.getViewport({ scale: SIDE / Math.max(paper.width, paper.height) })
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(view.width)
      canvas.height = Math.round(view.height)
      await page.render({ canvas, viewport: view, background: '#fff' }).promise
      const { items } = await page.getTextContent()
      const pieces = items.flatMap((t) => {
        if (!('str' in t) || !t.str.trim()) return []
        const [a, b, c, d, x, y] = pdf.Util.transform(view.transform, t.transform) as number[], high = Math.hypot(c, d) || t.height * view.scale, wide = t.width * view.scale
        // The four corners of the text, which may be turned.
        const ux = a / (Math.hypot(a, b) || 1), uy = b / (Math.hypot(a, b) || 1), xs = [0, ux * wide], ys = [0, uy * wide], up = [uy * high, -ux * high], down = [-uy * high * 0.3, ux * high * 0.3]
        const px = xs.flatMap((q) => [x + q + up[0], x + q + down[0]]), py = ys.flatMap((q) => [y + q + up[1], y + q + down[1]])
        const l = Math.min(...px), r = Math.max(...px), top = Math.min(...py), end = Math.max(...py)
        return [{ str: t.str, y, high, box: { x: l / view.width, y: top / view.height, w: (r - l) / view.width, h: (end - top) / view.height } }]
      })
      pages.push({ image: canvas.toDataURL('image/png'), width: paper.width, height: paper.height, lines: intoLines(pieces) })
      canvas.width = canvas.height = 0 // gives the memory back now, which matters for a long PDF
      page.cleanup()
    }
    return pages
  } catch (err) {
    if (err instanceof Error && err.name === 'PasswordException') throw new Locked(!!password)
    throw err
  } finally {
    await task.destroy()
  }
}

/** Pieces beside each other become one line, because a PDF often splits a name or a number. */
function intoLines(pieces: { str: string; y: number; high: number; box: Box }[]): Line[] {
  const rows: (typeof pieces)[] = []
  for (const p of [...pieces].sort((a, b) => a.y - b.y)) {
    const row = rows.at(-1)
    if (row && Math.abs(row[0].y - p.y) < Math.min(row[0].high, p.high) * 0.5) row.push(p)
    else rows.push([p])
  }
  return rows.map((row) => {
    let text = '', last = 0
    const parts = row.sort((a, b) => a.box.x - b.box.x).map((p) => {
      if (text && p.box.x - last > p.box.h * 0.12) text += ' '
      const at = text.length
      text += p.str
      last = p.box.x + p.box.w
      return { at, end: text.length, box: p.box, money: /\d\.\d{2}\b/.test(p.str) }
    })
    return { text, parts }
  })
}

/** Card numbers with or without hidden digits, email addresses, phone numbers and PANs. */
const PRIVATE = [/(?:[\dXx*•#]{4}[ -]?){3}[\dXx*•#]{1,7}/g, /[Xx*•#]{2,}[ -]?\d{2,6}/g, /[\w.+*-]+@[\w*-]+(?:\.[\w*-]+)+/g, /(?:\+?91[ -]?)?\b[6-9]\d{4}[ -]?\d{5}\b/g, /\b[A-Z]{5}\d{4}[A-Z]\b/g]
export const findPrivate = (page: Page) => page.lines.flatMap((l) => PRIVATE.flatMap((r) => [...l.text.matchAll(r)].flatMap((m) => cover(l, m.index, m.index + m[0].length))))
/** Every place where these words are on a page. Spaces and capitals do not matter. */
export function findWords(page: Page, words: string) {
  const letters = [...words.replace(/\s+/g, '')].map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  if (letters.length < 2) return []
  const r = new RegExp(letters.join('\\s*'), 'gi')
  return page.lines.flatMap((l) => [...l.text.matchAll(r)].flatMap((m) => cover(l, m.index, m.index + m[0].length)))
}
/** The boxes over part of a line. A whole piece is covered, unless it also has an amount: then only that part is, and a little beside it. */
function cover(l: Line, from: number, to: number): Box[] {
  return l.parts.filter((p) => p.at < to && p.end > from).map(({ at, end, box, money }) => {
    const one = box.w / (end - at), x = money ? Math.max(box.x, box.x + (from - at - 1) * one) : box.x, r = money ? Math.min(box.x + box.w, box.x + (to - at + 1) * one) : box.x + box.w
    return { x: x - box.h * 0.1, y: box.y, w: r - x + box.h * 0.2, h: box.h }
  })
}

/** The pages as pictures with the boxes painted in. What was under a box is no longer there, and neither is any hidden text of the PDF. */
export async function flatten(pages: { page: Page; boxes: Box[] }[]) {
  const made = []
  for (const { page, boxes } of pages) {
    const c = document.createElement('canvas'), image = new Image()
    image.src = page.image
    await image.decode()
    const { naturalWidth: w, naturalHeight: h } = image
    c.width = w
    c.height = h
    const g = c.getContext('2d')!
    g.drawImage(image, 0, 0)
    g.fillStyle = '#000'
    for (const b of boxes) { const x = Math.floor(b.x * w), y = Math.floor(b.y * h); g.fillRect(x, y, Math.ceil((b.x + b.w) * w) - x, Math.ceil((b.y + b.h) * h) - y) }
    made.push({ url: c.toDataURL('image/jpeg', 0.88), w, h, width: page.width, height: page.height })
    c.width = c.height = 0
  }
  return made
}

/** A new PDF that holds nothing but those pictures. */
export function makePdf(pages: Awaited<ReturnType<typeof flatten>>): Blob {
  const parts: (Uint8Array<ArrayBuffer> | string)[] = [], at: number[] = []
  let size = 0
  const put = (p: Uint8Array<ArrayBuffer> | string) => { parts.push(p); size += p.length }
  const object = (n: number, body: () => void) => { at[n] = size; put(`${n} 0 obj\n`); body(); put('\nendobj\n') }
  put('%PDF-1.4\n')
  object(1, () => put('<</Type/Catalog/Pages 2 0 R>>'))
  object(2, () => put(`<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}]>>`))
  pages.forEach((p, i) => {
    const n = 3 + i * 3, jpg = Uint8Array.from(atob(p.url.slice(p.url.indexOf(',') + 1)), (c) => c.charCodeAt(0)), draw = `q ${p.width.toFixed(2)} 0 0 ${p.height.toFixed(2)} 0 0 cm /P Do Q`
    object(n, () => put(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${p.width.toFixed(2)} ${p.height.toFixed(2)}]/Resources<</XObject<</P ${n + 1} 0 R>>>>/Contents ${n + 2} 0 R>>`))
    object(n + 1, () => { put(`<</Type/XObject/Subtype/Image/Width ${p.w}/Height ${p.h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpg.length}>>\nstream\n`); put(jpg); put('\nendstream') })
    object(n + 2, () => put(`<</Length ${draw.length}>>\nstream\n${draw}\nendstream`))
  })
  const start = size, all = 3 + pages.length * 3
  put(`xref\n0 ${all}\n0000000000 65535 f \n${Array.from({ length: all - 1 }, (_, i) => `${String(at[i + 1]).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size ${all}/Root 1 0 R>>\nstartxref\n${start}\n%%EOF`)
  return new Blob(parts, { type: 'application/pdf' })
}
