import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  createWindowsAutoRunRegistryAddArgs,
  createWindowsAutoRunRegistryDeleteArgs,
  createWindowsAutoRunRegistryQueryArgs,
  getLegacyWindowsAutoRunTaskCleanupAction,
  isWindowsAutoRunRegistryOutputForApp,
  shouldExitAfterElevateTaskAttempt,
  shouldRelaunchWithElevateTask
} from './windows-startup-policy'

describe('Windows startup permission policy', () => {
  it('relaunches through the elevate task only for normal Windows processes with a task', () => {
    assert.equal(
      shouldRelaunchWithElevateTask({
        platform: 'win32',
        isDev: false,
        isAdmin: false,
        elevateTaskExists: true
      }),
      true
    )

    assert.equal(
      shouldRelaunchWithElevateTask({
        platform: 'win32',
        isDev: false,
        isAdmin: true,
        elevateTaskExists: true
      }),
      false
    )

    assert.equal(
      shouldRelaunchWithElevateTask({
        platform: 'win32',
        isDev: false,
        isAdmin: false,
        elevateTaskExists: false
      }),
      false
    )
  })

  it('chooses how to clean up the legacy autorun task without unnecessary elevation', () => {
    assert.equal(
      getLegacyWindowsAutoRunTaskCleanupAction({
        operation: 'enable',
        isAdmin: false,
        legacyTaskExists: false
      }),
      'none'
    )
    assert.equal(
      getLegacyWindowsAutoRunTaskCleanupAction({
        operation: 'enable',
        isAdmin: false,
        legacyTaskExists: true
      }),
      'none'
    )
    assert.equal(
      getLegacyWindowsAutoRunTaskCleanupAction({
        operation: 'enable',
        isAdmin: true,
        legacyTaskExists: true
      }),
      'delete'
    )
    assert.equal(
      getLegacyWindowsAutoRunTaskCleanupAction({
        operation: 'disable',
        isAdmin: false,
        legacyTaskExists: true
      }),
      'delete-with-elevation'
    )
    assert.equal(
      getLegacyWindowsAutoRunTaskCleanupAction({
        operation: 'disable',
        isAdmin: true,
        legacyTaskExists: true
      }),
      'delete'
    )
  })

  it('continues normal startup when the elevate task failed to run', () => {
    assert.equal(shouldExitAfterElevateTaskAttempt(true), true)
    assert.equal(shouldExitAfterElevateTaskAttempt(false), false)
  })

  it('creates plain autorun through HKCU Run without sparkle-run for normal users', () => {
    assert.deepEqual(createWindowsAutoRunRegistryAddArgs('D:\\Tools\\Sparkle\\Sparkle.exe'), [
      'add',
      'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run',
      '/v',
      'sparkle',
      '/t',
      'REG_SZ',
      '/d',
      '"D:\\Tools\\Sparkle\\Sparkle.exe"',
      '/f'
    ])

    assert.deepEqual(createWindowsAutoRunRegistryDeleteArgs(), [
      'delete',
      'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run',
      '/v',
      'sparkle',
      '/f'
    ])

    assert.deepEqual(createWindowsAutoRunRegistryQueryArgs(), [
      'query',
      'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run',
      '/v',
      'sparkle'
    ])
  })

  it('recognizes the HKCU autorun value only when it points at the current app', () => {
    const output = `
HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Run
    sparkle    REG_SZ    "D:\\Tools\\Sparkle\\Sparkle.exe"
`

    assert.equal(
      isWindowsAutoRunRegistryOutputForApp(output, 'D:\\Tools\\Sparkle\\Sparkle.exe'),
      true
    )
    assert.equal(
      isWindowsAutoRunRegistryOutputForApp(output, 'D:\\Other\\Sparkle\\Sparkle.exe'),
      false
    )
  })
})
