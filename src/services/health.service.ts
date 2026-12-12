import * as healthRepository from '../repositories/health.repository.js'
import * as imageStorage from './image-storage.service.js'

export type ReadinessStatus = {
  isReady: boolean
  checks: {
    database: 'up' | 'down'
    storage: 'up' | 'down'
  }
}

async function isDatabaseReady(): Promise<boolean> {
  try {
    await healthRepository.checkReadiness()
    return true
  } catch {
    return false
  }
}

export async function getReadinessStatus(): Promise<ReadinessStatus> {
  const [isDbUp, isStorageUp] = await Promise.all([isDatabaseReady(), imageStorage.isStorageReady()])
  return {
    isReady: isDbUp && isStorageUp,
    checks: {
      database: isDbUp ? 'up' : 'down',
      storage: isStorageUp ? 'up' : 'down',
    },
  }
}

export async function isReady(): Promise<boolean> {
  const status = await getReadinessStatus()
  return status.isReady
}
