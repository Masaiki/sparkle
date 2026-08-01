import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { createSysproxyDisableArgs } from './sysproxy-commands'

describe('sysproxy command helpers', () => {
  it('builds disable command arguments through the sysproxy subcommand', () => {
    assert.deepEqual(createSysproxyDisableArgs(false, 'win32'), ['sysproxy', 'disable'])
    assert.deepEqual(createSysproxyDisableArgs(true, 'win32'), [
      'sysproxy',
      'disable',
      '--use-registry'
    ])
  })
})
