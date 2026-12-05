import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

// The orchestration accepts one injected elevation runner; all privileged stages are inside that helper.
test(
  'one maintenance operation invokes the elevation runner once',
  {
    skip: process.platform !== 'win32'
  },
  async () => {
    const require = createRequire(import.meta.url)
    const electronPath = require.resolve('electron')
    require('electron')
    const electronModule = require.cache[electronPath]!
    const previousExports: unknown = electronModule.exports
    const buildConstants = {
      __SPARKLE_SYSTEM_CORE_PATH__: '',
      __SPARKLE_SYSTEM_SERVICE_PATH__: ''
    }
    electronModule.exports = {
      app: { isPackaged: false, getPath: () => process.execPath }
    }
    Object.assign(globalThis, buildConstants)
    try {
      const { runWindowsServiceMaintenance } = await import('./maintenance')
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
    } finally {
      electronModule.exports = previousExports
      for (const name of Object.keys(buildConstants)) {
        Reflect.deleteProperty(globalThis, name)
      }
    }
  }
)
