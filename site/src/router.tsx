import { QueryClient } from '@tanstack/react-query'
import { createRouter } from '@tanstack/react-router'
import { createIsomorphicFn } from '@tanstack/react-start'
import { getRequestHeader } from '@tanstack/react-start/server'
import { routeTree } from './routeTree.gen'

const nonce = createIsomorphicFn().server(() => getRequestHeader('x-nonce')).client(() => undefined)

export const getRouter = () =>
  createRouter({
    routeTree,
    context: { qc: new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: Infinity } } }) },
    scrollRestoration: true,
    ssr: { nonce: nonce() },
  })

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
