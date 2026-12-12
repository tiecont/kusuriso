import { initializeImageStorage } from '../services/image-storage.service.js'

try {
  await initializeImageStorage()
} catch (error) {
  console.error(error)
  process.exitCode = 1
}
