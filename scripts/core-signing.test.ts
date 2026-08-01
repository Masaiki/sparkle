import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, verify } from 'node:crypto'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { signCoreBytes, writeCoreSignature } from './core-signing'

describe('core signing', () => {
  it('signs core bytes with a base64 PKCS#8 Ed25519 private key', () => {
    const { privateKey, publicKey } = generateKeyPairSync('ed25519')
    const privateKeyBase64 = privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64')
    const core = Buffer.from('official core')

    const signature = signCoreBytes(core, privateKeyBase64)

    assert.equal(verify(null, core, publicKey, signature), true)
  })

  it('writes a base64 signature next to the core file', () => {
    const { privateKey, publicKey } = generateKeyPairSync('ed25519')
    const privateKeyBase64 = privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64')
    const dir = mkdtempSync(path.join(tmpdir(), 'sparkle-core-signing-'))
    const corePath = path.join(dir, 'mihomo.exe')
    const core = Buffer.from('official core')
    writeFileSync(corePath, core)

    const sigPath = writeCoreSignature(corePath, privateKeyBase64)
    const signature = Buffer.from(readFileSync(sigPath, 'utf8'), 'base64')

    assert.equal(sigPath, `${corePath}.sig`)
    assert.equal(verify(null, core, publicKey, signature), true)
  })
})
