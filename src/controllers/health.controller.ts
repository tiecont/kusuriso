import type { Request, Response } from 'express'
import { getReadinessStatus } from '../services/health.service.js'

export function health(_req: Request, res: Response) {
  res.status(200).json({ status: 'ok' })
}

export async function readiness(_req: Request, res: Response) {
  const status = await getReadinessStatus()
  res.status(status.isReady ? 200 : 503).json({
    status: status.isReady ? 'ready' : 'unavailable',
    checks: status.checks,
  })
}
