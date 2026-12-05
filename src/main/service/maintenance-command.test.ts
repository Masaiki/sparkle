import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createServiceMaintenanceArgs,
  parseServiceMaintenanceRequest,
  serviceMaintenanceCommandArg
} from './maintenance-command'

const operationId = '0123456789abcdef0123456789abcdef'
const publicKey = 'MCowBQYDK2VwAyEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA='

test('round trips an install maintenance request without private data', () => {
  const args = createServiceMaintenanceArgs({
    action: 'install',
    operationId,
    authorizedSid: 'S-1-5-21-1-2-3-1001',
    publicKey
  })
  assert.deepEqual(parseServiceMaintenanceRequest(['Sparkle.exe', ...args]), {
    action: 'install',
    operationId,
    authorizedSid: 'S-1-5-21-1-2-3-1001',
    publicKey
  })
  assert.equal(
    args.some((value) => value.includes('PRIVATE KEY')),
    false
  )
})

test('accepts uninstall without auth parameters', () => {
  const args = createServiceMaintenanceArgs({ action: 'uninstall', operationId })
  assert.deepEqual(parseServiceMaintenanceRequest(args), { action: 'uninstall', operationId })
})

test('rejects unknown actions, invalid ids, sids, public keys and extra parameters', () => {
  const valid = [
    serviceMaintenanceCommandArg,
    operationId,
    '--service-maintenance-operation',
    'install',
    '--service-maintenance-sid',
    'S-1-5-21-1-2-3-1001',
    '--service-maintenance-public-key',
    publicKey
  ]
  for (const args of [
    valid.with(3, 'shell'),
    valid.with(1, '../result'),
    valid.with(5, 'administrator'),
    valid.with(7, 'not-a-key'),
    [...valid, '--command', 'cmd.exe']
  ]) {
    assert.throws(() => parseServiceMaintenanceRequest(args))
  }
})
