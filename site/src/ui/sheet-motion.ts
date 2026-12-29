import { calm, onPhone, project, rubber, Spring } from '../lib/spring'

/** Spring motion for the dialog: a draggable sheet on phones, a window that grows from the pressed button elsewhere. */
export function sheetMotion(dlg: HTMLDialogElement, scrim: HTMLElement) {
  let from: { x: number; y: number } | null = null
  const ac = new AbortController()
  const on = (t: EventTarget, type: string, f: (e: any) => void, o: AddEventListenerOptions = {}) => t.addEventListener(type, f, { signal: ac.signal, ...o })

  // 0 is closed, 1 is open
  const sheet = new Spring(0, (p) => {
    const o = Math.max(0, Math.min(p, 1)), s = dlg.style
    scrim.style.opacity = String(o)
    if (calm()) { s.opacity = String(o); s.transform = s.filter = ''; return }
    if (onPhone()) { s.opacity = s.filter = ''; s.transform = p === 1 ? '' : `translateY(${(1 - p) * dlg.offsetHeight}px)` }
    else { s.opacity = String(o); s.transform = p === 1 ? '' : `scale(${0.9 + 0.1 * p})`; s.filter = o === 1 ? '' : `blur(${(1 - o) * 8}px)` }
  })
  const open = () => {
    if (dlg.open) return
    const closing = dlg.classList.contains('closing')
    dlg.classList.remove('closing')
    dlg.showModal()
    if (!closing) sheet.set(0)
    if (from && !onPhone()) dlg.style.transformOrigin = `${from.x - (innerWidth - dlg.offsetWidth) / 2}px ${from.y - (innerHeight - dlg.offsetHeight) / 2}px`
    sheet.to(1, { response: onPhone() ? 0.42 : 0.34 })
  }
  // Closes for real at once, so the page underneath is never blocked. Only the picture animates away.
  const close = (v = sheet.v) => {
    if (!dlg.open) return
    dlg.close()
    dlg.classList.add('closing')
    sheet.to(0, { v, response: 0.3, done: () => { dlg.classList.remove('closing'); dlg.style.cssText = '' } })
  }
  on(dlg, 'cancel', (e) => { e.preventDefault(); close() })
  on(dlg, 'click', (e) => { if (e.target === dlg) close() })
  on(document, 'pointerdown', (e) => { if (!dlg.open) from = { x: e.clientX, y: e.clientY } }, { capture: true })
  on(document, 'keydown', (e) => {
    if (dlg.open || (e.key !== 'Enter' && e.key !== ' ')) return
    const r = document.activeElement!.getBoundingClientRect()
    from = { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  }, { capture: true })

  let drag: { id: number; H: number; grab: number; log: [number, number][] } | null = null
  on(dlg, 'pointerdown', (e: PointerEvent) => {
    const t = e.target as HTMLElement, h = t.closest('.dh')
    if (!onPhone() || !h || t.closest('button') || e.button) return
    const H = dlg.offsetHeight
    sheet.hold()
    drag = { id: e.pointerId, H, grab: e.clientY - (1 - sheet.x) * H, log: [[e.timeStamp, e.clientY]] }
    h.setPointerCapture(e.pointerId)
  })
  on(dlg, 'pointermove', (e: PointerEvent) => {
    if (drag?.id !== e.pointerId) return
    let y = e.clientY - drag.grab
    if (y < 0) y = rubber(y, drag.H)
    drag.log = [...drag.log, [e.timeStamp, e.clientY] as [number, number]].filter((l) => e.timeStamp - l[0] < 100)
    sheet.set(1 - y / drag.H)
  })
  const drop = (e: PointerEvent) => {
    if (drag?.id !== e.pointerId) return
    const { H, log } = drag, a = log[0], b = log[log.length - 1]
    drag = null
    const v = e.timeStamp - b[0] > 80 || b[0] === a[0] ? 0 : ((b[1] - a[1]) / (b[0] - a[0])) * 1000
    if (e.type === 'pointerup' && (1 - sheet.x) * H + project(v) > H / 2) close(-v / H)
    else sheet.to(1, { v: -v / H, damping: Math.abs(v) > 200 ? 0.8 : 1, response: 0.3 })
  }
  on(dlg, 'pointerup', drop)
  on(dlg, 'pointercancel', drop)
  return { open, close: () => close(), stop: () => { ac.abort(); sheet.hold() } }
}
