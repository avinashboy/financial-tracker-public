export const calm = () => matchMedia('(prefers-reduced-motion:reduce)').matches
export const onPhone = () => matchMedia('(max-width:760px)').matches

interface Options { v?: number; damping?: number; response?: number; eps?: number; done?: () => void }

/** damping 1 settles without bounce. response is how quickly it gets there, in seconds. Can be redirected at any moment. */
export class Spring {
  v = 0
  private target: number; private raf = 0; private last = 0; private w = 0; private z = 1; private eps = 0.001; private done?: () => void
  constructor(public x: number, private paint: (x: number) => void) { this.target = x }
  hold() { cancelAnimationFrame(this.raf); this.raf = 0 }
  set(x: number) { this.hold(); this.x = this.target = x; this.v = 0; this.paint(x) }
  to(t: number, { v = this.v, damping = 1, response = 0.35, eps = 0.001, done }: Options = {}) {
    Object.assign(this, { target: t, v, w: (2 * Math.PI) / response, z: damping, eps, done })
    if (document.hidden) { this.set(t); done?.(); return }
    if (!this.raf) { this.last = 0; this.raf = requestAnimationFrame(this.step) }
  }
  private step = (now: number) => {
    let dt = this.last ? Math.min((now - this.last) / 1000, 0.12) : 0.008
    this.last = now // real time, even when frames are slow
    for (; dt > 0; dt -= 0.002) {
      const h = Math.min(dt, 0.002)
      this.v += (this.w * this.w * (this.target - this.x) - 2 * this.z * this.w * this.v) * h
      this.x += this.v * h
    }
    if (Math.abs(this.target - this.x) < this.eps && Math.abs(this.v) < this.eps * 20) { this.set(this.target); this.done?.(); return }
    this.paint(this.x)
    this.raf = requestAnimationFrame(this.step)
  }
}
/** Where a flick would come to rest. */
export const project = (v: number, d = 0.998) => ((v / 1000) * d) / (1 - d)
/** How far something gives when pulled past its edge. */
export const rubber = (over: number, size: number, c = 0.55) => (over * size * c) / (size + c * Math.abs(over))
