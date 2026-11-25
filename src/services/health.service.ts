import { checkReadiness } from '../repositories/health.repository.js'

export async function isReady(): Promise<boolean> {
  try {
    await checkReadiness()
    return true
  } catch {
    return false
  }
}
