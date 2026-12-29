import handler from '@tanstack/react-start/server-entry'
import { readSession, register, registerOptions, registrationOn, readIdle, saveIdle, signIn, signInOptions, signOut, waysIn } from './server/auth.server'
import { goodIdle } from './lib/idle'
import { mcp } from './server/agents.server'
import { random } from './server/crypto.server'
import { setupPage, signInPage } from './server/pages.server'

/** Every request passes here first. Without a session, only the sign-in page and its two endpoints answer, and /mcp for agents holding a token. */
async function route(request: Request, env: Env, nonce: string): Promise<Response> {
  const url = new URL(request.url)
  const path = url.pathname
  if (!env.SITE_ORIGIN) return new Response('SITE_ORIGIN is not set.', { status: 503 })
  if (url.origin !== env.SITE_ORIGIN) return new Response('Not found', { status: 404 })

  const page = (body: string) => new Response(body, { headers: { 'content-type': 'text/html; charset=utf-8' } })
  const reads = request.method === 'GET' || request.method === 'HEAD'
  const on = registrationOn()

  if (path.startsWith('/auth/') && request.method === 'POST') {
    if (request.headers.get('origin') !== env.SITE_ORIGIN) return new Response('Not allowed', { status: 403 })
    const { success } = await env.AUTH_LIMIT.limit({ key: request.headers.get('cf-connecting-ip') ?? 'local' })
    if (!success) return new Response('Too many requests', { status: 429 })
    if (path === '/auth/options') return signInOptions(request)
    if (path === '/auth/verify') return signIn(request)
    if (path === '/auth/signout') return signOut(request)
    if (on && path === '/auth/register/options') return registerOptions(request)
    if (on && path === '/auth/register') return register(request)
    return new Response('Not found', { status: 404 })
  }

  if (path === '/mcp') return mcp(request)
  if (path.startsWith('/.well-known/')) return new Response('Not found', { status: 404 })

  const session = await readSession(request)
  if (reads && path === '/login') return session ? redirect('/') : page(signInPage(nonce, on, await waysIn()))
  if (reads && on && path === '/setup') return page(setupPage(nonce, !!session))
  if (!session) return reads && !path.startsWith('/_serverFn') ? redirect('/login') : Response.json({ error: 'signed_out' }, { status: 401 })

  // The page says here that it is being used, which reading the session has just noted. It can also change the time.
  if (path === '/session' && request.method === 'POST') {
    if (request.headers.get('origin') !== env.SITE_ORIGIN) return new Response('Not allowed', { status: 403 })
    const { minutes } = (await request.json().catch(() => ({}))) as { minutes?: unknown }
    if (minutes !== undefined) {
      if (!goodIdle(minutes)) return Response.json({ error: 'bad_time' }, { status: 400 })
      await saveIdle(minutes)
    }
    return Response.json({ minutes: minutes ?? (await readIdle()) })
  }

  const headers = new Headers(request.headers)
  headers.set('x-nonce', nonce)
  return handler.fetch(new Request(request, { headers }))
}

const redirect = (to: string) => new Response(null, { status: 302, headers: { location: to } })

export default {
  async fetch(request: Request, env: Env) {
    const nonce = random(16)
    const answer = await route(request, env, nonce)
    const response = new Response(answer.body, answer)
    const h = response.headers
    h.set('x-content-type-options', 'nosniff')
    h.set('x-frame-options', 'DENY')
    h.set('referrer-policy', 'same-origin')
    h.set('strict-transport-security', 'max-age=31536000')
    h.set('cross-origin-opener-policy', 'same-origin')
    h.set('permissions-policy', 'camera=(), microphone=(), geolocation=(), payment=(), publickey-credentials-get=(self), publickey-credentials-create=(self)')
    h.set('x-robots-tag', 'noindex')
    h.set('cache-control', 'no-store')
    // The development server adds its own inline scripts, so the policy applies to the built site only.
    if (!import.meta.env.DEV) {
      h.set('content-security-policy', `default-src 'none'; script-src 'self' 'nonce-${nonce}'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; font-src 'self'; base-uri 'none'; manifest-src 'self'; form-action 'self'; frame-ancestors 'none'`)
    }
    return response
  },
}
