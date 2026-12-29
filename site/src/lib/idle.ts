/* Signing out by itself after some minutes without activity. The page counts the minutes, and the server refuses a session that is older, whatever the page does. */

export const MIN_IDLE = 1, MAX_IDLE = 1440
export const goodIdle = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= MIN_IDLE && (n as number) <= MAX_IDLE
/** The page tells the server about activity at most this often, in milliseconds. */
export const beat = (minutes: number) => Math.min(60_000, minutes * 3_000)
