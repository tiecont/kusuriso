import { stdin } from 'node:process'
import { hashPassword } from '../helpers/password.js'

async function readStdin(): Promise<string> {
  if (stdin.isTTY) return ''
  const chunks: Buffer[] = []
  for await (const chunk of stdin) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk)
  }
  return Buffer.concat(chunks)
    .toString('utf8')
    .replace(/\r?\n$/, '')
}

const password = process.argv[2] ?? (await readStdin())

if (!password) {
  console.error('Usage: npm run auth:hash-password -- <password> (or pipe password via stdin)')
  process.exitCode = 1
} else {
  console.log(hashPassword(password))
}
