import type { Request } from 'express'

export function cookieValue(req: Request, name: string): string | undefined {
  const cookies = req.headers.cookie?.split(';') ?? []
  for (const cookie of cookies) {
    const [key, ...parts] = cookie.trim().split('=')
    if (key === name) {
      try {
        return decodeURIComponent(parts.join('='))
      } catch {
        return undefined
      }
    }
  }
  return undefined
}

export function parsePageNumber(value: unknown, defaultValue: number, max: number): number | null {
  if (value === undefined) return defaultValue
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed < 0) return null
  return Math.min(parsed, max)
}
