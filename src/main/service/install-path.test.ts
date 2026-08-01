import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import {
  resolveServiceControlPath,
  resolveServiceInstallPath,
  windowsServiceInstallPath
} from './install-path'

describe('service install paths', () => {
  it('places the Windows service binary under Program Files', () => {
    assert.equal(
      windowsServiceInstallPath('C:\\Program Files'),
      path.win32.join('C:\\Program Files', 'Sparkle', 'sparkle-service.exe')
    )
  })

  it('uses the installed Program Files binary for Windows service install', () => {
    assert.equal(
      resolveServiceInstallPath({
        platform: 'win32',
        bundledPath: 'D:\\Tools\\sparkle\\resources\\files\\sparkle-service.exe',
        installedPath: 'C:\\Program Files\\Sparkle\\sparkle-service.exe'
      }),
      'C:\\Program Files\\Sparkle\\sparkle-service.exe'
    )
  })

  it('keeps non-Windows service install on the bundled binary', () => {
    assert.equal(
      resolveServiceInstallPath({
        platform: 'linux',
        bundledPath: '/opt/sparkle/resources/files/sparkle-service',
        installedPath: '/ignored/sparkle-service'
      }),
      '/opt/sparkle/resources/files/sparkle-service'
    )
  })

  it('uses the installed service binary for Windows control commands only when it exists', () => {
    const options = {
      platform: 'win32',
      bundledPath: 'D:\\Tools\\sparkle\\resources\\files\\sparkle-service.exe',
      installedPath: 'C:\\Program Files\\Sparkle\\sparkle-service.exe'
    }

    assert.equal(
      resolveServiceControlPath({
        ...options,
        installedExists: true
      }),
      options.installedPath
    )
    assert.equal(
      resolveServiceControlPath({
        ...options,
        installedExists: false
      }),
      options.bundledPath
    )
  })
})
