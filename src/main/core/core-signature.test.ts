import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { coreSignaturePathForCorePath } from './core-signature'

describe('core signature paths', () => {
  it('uses a sidecar .sig file next to the core executable', () => {
    assert.equal(
      coreSignaturePathForCorePath('D:\\Tools\\Sparkle\\resources\\sidecar\\mihomo.exe'),
      'D:\\Tools\\Sparkle\\resources\\sidecar\\mihomo.exe.sig'
    )
  })
})
