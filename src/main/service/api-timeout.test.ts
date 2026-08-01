import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  coreStartupServiceApiTimeoutMs,
  defaultServiceApiTimeoutMs,
  serviceCoreStartupRequestConfig
} from './api-timeout'

describe('service API timeouts', () => {
  it('keeps normal service requests on the default timeout', () => {
    assert.equal(defaultServiceApiTimeoutMs, 15000)
  })

  it('waits longer than the service-side core startup deadline', () => {
    assert.ok(coreStartupServiceApiTimeoutMs > 30000)
    assert.deepEqual(serviceCoreStartupRequestConfig(), {
      timeout: coreStartupServiceApiTimeoutMs
    })
  })
})
