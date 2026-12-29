/*
 * Lets the website be installed as an app, and shows a page of its own when there is no connection.
 * It keeps nothing on the device: no pages, no records, no cache. The installed app keeps its records itself, see src/lib/local.ts. Every page still comes from the website, after its sign-in check.
 */
// Asks every 3 seconds whether the website answers, then opens the page. The browser's own "online" event comes too early.
const OFFLINE = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>No connection - Financial Tracker</title><meta name="color-scheme" content="light dark"><meta name="theme-color" content="#f2f2f7">
<style>:root{color-scheme:light;--bg:#f2f2f7;--ink:#1d1d1f;--muted:#66666b}:root[data-theme=dark]{color-scheme:dark;--bg:#000;--ink:#f5f5f7;--muted:#a1a1a6}
*{box-sizing:border-box}body{margin:0;min-height:100dvh;display:grid;place-items:center;padding:24px;background:var(--bg);color:var(--ink);text-align:center;font:1.0625rem/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;-webkit-font-smoothing:antialiased}
main{max-width:340px}svg{width:96px}.r{fill:#ff5b45}.g{fill:#0fa391}.o{fill:#0b6f68}.c{fill:#fff}h1{margin:24px 0 8px;font-size:1.75rem;line-height:1.15;letter-spacing:-.02em}p{margin:0;color:var(--muted)}
button{min-height:50px;margin-top:24px;padding:0 28px;border:0;border-radius:999px;background:#0071e3;color:#fff;font:inherit;font-weight:600;cursor:pointer;touch-action:manipulation}:focus-visible{outline:2px solid #0071e3;outline-offset:3px}</style>
<script>const t=localStorage.getItem('theme')||(matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light');document.documentElement.dataset.theme=t;if(t==='dark')document.querySelector('meta[name=theme-color]').content='#000000'</script></head>
<body><main><svg viewBox="11 13 42 38" aria-hidden="true"><rect class="r" x="23" y="13" width="30" height="24" rx="7"/><rect class="g" x="11" y="24" width="34" height="27" rx="8"/><path class="o" d="M23 24h14a8 8 0 0 1 8 8v5H30a7 7 0 0 1-7-7z"/><circle class="c" cx="28" cy="37.500" r="5.500"/></svg><h1>No connection</h1><p>Opening your records needs the internet, because your sign-in is checked first. Changes you already made are safe.</p><button type="button">Try again</button></main>
<script>document.querySelector('button').onclick=()=>location.reload();setInterval(()=>{if(!document.hidden)fetch('/site.webmanifest',{method:'HEAD',cache:'no-store'}).then(()=>location.reload(),()=>{})},3000)</script></body></html>`

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  await self.registration.navigationPreload?.enable() // so a page is asked for without waiting for this file to start
  await self.clients.claim()
})()))

// Only opening a page passes here. Everything else goes straight to the website, as if this file did not exist.
self.addEventListener('fetch', (e) => {
  if (e.request.mode !== 'navigate' || e.request.method !== 'GET') return
  e.respondWith((async () => {
    try {
      return (await e.preloadResponse) || (await fetch(e.request))
    } catch {
      return new Response(OFFLINE, { status: 503, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } })
    }
  })())
})
