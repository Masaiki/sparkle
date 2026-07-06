import { createPrivateKey, sign, type KeyObject } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'

const coreSigningPrivateKeyEnv = 'SPARKLE_CORE_SIGNING_PRIVATE_KEY'
const requireCoreSignatureEnv = 'SPARKLE_REQUIRE_CORE_SIGNATURE'

function createCoreSigningPrivateKey(privateKey: string): KeyObject {
  const value = privateKey.trim()
  if (!value) {
    throw new Error(`${coreSigningPrivateKeyEnv} is empty`)
  }

  if (value.startsWith('-----BEGIN')) {
    return createPrivateKey(value.replaceAll('\\n', '\n'))
  }

  return createPrivateKey({
    key: Buffer.from(value, 'base64'),
    format: 'der',
    type: 'pkcs8'
  })
}

export function signCoreBytes(core: Buffer | Uint8Array, privateKey: string): Buffer {
  return sign(null, core, createCoreSigningPrivateKey(privateKey))
}

export function writeCoreSignature(corePath: string, privateKey: string): string {
  const signature = signCoreBytes(readFileSync(corePath), privateKey)
  const sigPath = `${corePath}.sig`
  writeFileSync(sigPath, signature.toString('base64'))
  return sigPath
}

export function writeCoreSignatureFromEnv(corePath: string): string | undefined {
  const privateKey = process.env[coreSigningPrivateKeyEnv]
  if (!privateKey) {
    const message = `${coreSigningPrivateKeyEnv} is not set; skip signing ${corePath}`
    if (process.env[requireCoreSignatureEnv] === '1') {
      throw new Error(message)
    }
    console.warn(`[WARN]: ${message}`)
    return undefined
  }

  return writeCoreSignature(corePath, privateKey)
}
