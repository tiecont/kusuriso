import type { Request, Response } from 'express'
import { isReady } from '../services/health.service.js'

export function health(_req: Request, res: Response) {
  res.json({ status: 'ok' })
}

export async function readiness(_req: Request, res: Response) {
  const ready = await isReady()
  res.status(ready ? 200 : 503).json({ status: ready ? 'ready' : 'unavailable' })
}
