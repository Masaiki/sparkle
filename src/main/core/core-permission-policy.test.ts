import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  createServiceRemovalPatch,
  createServiceUnavailableFallbackPatch,
  resolveCoreApiMode,
  serviceUnavailableCoreAction,
  usesServiceModes
} from './core-permission-policy'

describe('core permission policy', () => {
  it('starts direct core in the current process when the app is already elevated', () => {
    assert.equal(
      serviceUnavailableCoreAction({
        isAdmin: true,
        elevateTaskExists: false
      }),
      'start-direct'
    )
  })

  it('relaunches through the elevate task when normal app can elevate', () => {
    assert.equal(
      serviceUnavailableCoreAction({
        isAdmin: false,
        elevateTaskExists: true
      }),
      'relaunch-elevated'
    )
  })

  it('keeps service mode when normal app cannot elevate', () => {
    assert.equal(
      serviceUnavailableCoreAction({
        isAdmin: false,
        elevateTaskExists: false
      }),
      'stay-service'
    )
  })

  it('uses a runtime direct API override without changing the configured service mode', () => {
    assert.equal(resolveCoreApiMode('service', null), 'service')
    assert.equal(resolveCoreApiMode('service', 'direct'), 'direct')
    assert.equal(resolveCoreApiMode('elevated', null), 'direct')
    assert.equal(resolveCoreApiMode(undefined, null), 'direct')
  })

  it('does not persistently downgrade core permission mode during service fallback', () => {
    const patch = createServiceUnavailableFallbackPatch({
      corePermissionMode: 'service',
      sysProxy: {
        settingMode: 'service',
        guard: true,
        guardNotify: true
      },
      autoSetDNSMode: 'service'
    })

    assert.deepEqual(patch, {
      sysProxy: {
        settingMode: 'exec',
        guard: false,
        guardNotify: false
      },
      autoSetDNSMode: 'exec'
    })
    assert.equal('corePermissionMode' in patch, false)
  })

  it('switches every service-dependent mode after an explicit service removal', () => {
    assert.deepEqual(
      createServiceRemovalPatch({
        corePermissionMode: 'service',
        sysProxy: {
          settingMode: 'service',
          guard: true,
          guardNotify: true
        },
        autoSetDNSMode: 'service'
      }),
      {
        corePermissionMode: 'elevated',
        sysProxy: {
          settingMode: 'exec',
          guard: false,
          guardNotify: false
        },
        autoSetDNSMode: 'exec'
      }
    )
  })

  it('leaves unrelated modes unchanged after service removal', () => {
    assert.deepEqual(
      createServiceRemovalPatch({
        corePermissionMode: 'elevated',
        sysProxy: {
          settingMode: 'exec',
          guard: true,
          guardNotify: true
        },
        autoSetDNSMode: 'none'
      }),
      {}
    )
  })

  it('detects whether any configured feature still depends on the service', () => {
    assert.equal(
      usesServiceModes({
        corePermissionMode: 'elevated',
        sysProxy: { settingMode: 'exec' },
        autoSetDNSMode: 'none'
      }),
      false
    )
    assert.equal(
      usesServiceModes({
        corePermissionMode: 'elevated',
        sysProxy: { settingMode: 'service' },
        autoSetDNSMode: 'none'
      }),
      true
    )
  })
})
