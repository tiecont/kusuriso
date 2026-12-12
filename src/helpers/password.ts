import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'

const SCRYPT_PREFIX = 'scrypt'
const SCRYPT_SALT_BYTES = 16
const SCRYPT_KEY_BYTES = 64
const SCRYPT_OPTIONS = { N: 16384, r: 8, p: 1 } as const
const SALT_HEX_PATTERN = /^[0-9a-f]{32,}$/i
const HASH_HEX_PATTERN = /^[0-9a-f]{64,}$/i

/** Compares two strings in constant time when their byte lengths match. */
export function secureEquals(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left)
  const rightBuffer = Buffer.from(right)
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer)
}

/** Checks whether a stored password hash matches `scrypt$<saltHex>$<hashHex>`. */
export function isValidPasswordHash(value: string): boolean {
  const parts = value.split('$')
  if (parts.length !== 3) return false
  const [algorithm, saltHex, hashHex] = parts
  return (
    algorithm === SCRYPT_PREFIX &&
    Boolean(saltHex && SALT_HEX_PATTERN.test(saltHex) && saltHex.length % 2 === 0) &&
    Boolean(hashHex && HASH_HEX_PATTERN.test(hashHex) && hashHex.length % 2 === 0)
  )
}

/** Hashes a password with Node scrypt using a random 16-byte salt. */
export function hashPassword(password: string): string {
  if (!password) throw new Error('Password must not be empty')
  const saltHex = randomBytes(SCRYPT_SALT_BYTES).toString('hex')
  const hashHex = scryptSync(password, saltHex, SCRYPT_KEY_BYTES, SCRYPT_OPTIONS).toString('hex')
  return `${SCRYPT_PREFIX}$${saltHex}$${hashHex}`
}

/** Verifies a plaintext password against a stored `scrypt$<saltHex>$<hashHex>` hash. */
export function verifyPasswordHash(password: string, storedHash: string): boolean {
  if (!password || !isValidPasswordHash(storedHash)) return false
  const [, saltHex, hashHex] = storedHash.split('$')
  if (!saltHex || !hashHex) return false
  try {
    const expectedBuffer = Buffer.from(hashHex, 'hex')
    const actualBuffer = scryptSync(password, saltHex, expectedBuffer.length, SCRYPT_OPTIONS)
    return actualBuffer.length === expectedBuffer.length && timingSafeEqual(actualBuffer, expectedBuffer)
  } catch {
    return false
  }
}
