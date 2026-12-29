import { createCsrfMiddleware, createMiddleware, createStart } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'
import { readSession } from './server/auth.server'

/** server.ts already refuses visitors without a session. This repeats the check right beside the data. */
const signedIn = createMiddleware({ type: 'function' }).server(async ({ next }) => {
  const session = await readSession(getRequest())
  if (!session) throw new Error('signed_out')
  return next({ context: { keyId: session.keyId } })
})

export const startInstance = createStart(() => ({
  defaultSsr: false,
  requestMiddleware: [createCsrfMiddleware({ filter: (ctx) => ctx.handlerType === 'serverFn' })],
  functionMiddleware: [signedIn],
}))
