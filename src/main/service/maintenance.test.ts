import test from 'node:test'
import assert from 'node:assert/strict'
import { runWindowsServiceMaintenance } from './maintenance'

// The orchestration accepts one injected elevation runner; all privileged stages are inside that helper.
test('one maintenance operation invokes the elevation runner once', async () => {
  if (process.platform !== 'win32') return
  let calls = 0
  await assert.rejects(
    runWindowsServiceMaintenance('uninstall', {
      runElevated: async () => {
        calls++
      }
    }),
    /未返回结果/
  )
  assert.equal(calls, 1)
})
