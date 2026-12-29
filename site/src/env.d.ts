/// <reference types="vite/client" />
interface D1Result<T = unknown> { results: T[]; meta: { changes: number } }
interface D1Statement {
  bind(...v: unknown[]): D1Statement
  first<T>(): Promise<T | null>
  all<T>(): Promise<D1Result<T>>
  run(): Promise<D1Result>
}
interface Env {
  DB: { prepare(sql: string): D1Statement; batch<T = unknown>(s: D1Statement[]): Promise<D1Result<T>[]> }
  AUTH_LIMIT: { limit(o: { key: string }): Promise<{ success: boolean }> }
  SITE_ORIGIN?: string
  PASSKEY_SETUP_DONE?: string
  SETUP_CODE?: string
  /** Only for the practice sheet on this computer. A real sheet's secret is saved in Settings > Years. */
  API_SECRET?: string
  ENCRYPTION_KEY?: string
  OPENROUTER_MODEL?: string
}
declare module 'cloudflare:workers' {
  export const env: Env
}
/** VERSION in apps-script/Code.gs, put in by vite.config.ts. */
declare const __SCRIPT_VERSION__: number
/** The version of the website, from vite.config.ts. */
declare const __APP_VERSION__: string
