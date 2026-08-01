import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  createDeleteElevateTaskArgs,
  installServiceBinaryCommandArg,
  isInstallServiceBinaryCommand,
  isRemoveServiceBinaryCommand,
  removeServiceBinaryCommandArg,
  isSetupFirewallRulesCommand,
  setupFirewallRulesCommandArg
} from './elevated-commands'

describe('elevated command helpers', () => {
  it('detects the setup firewall helper command', () => {
    assert.equal(isSetupFirewallRulesCommand(['Sparkle.exe', setupFirewallRulesCommandArg]), true)
    assert.equal(isSetupFirewallRulesCommand(['Sparkle.exe', '--other-command']), false)
  })

  it('detects the install service binary helper command', () => {
    assert.equal(
      isInstallServiceBinaryCommand(['Sparkle.exe', installServiceBinaryCommandArg]),
      true
    )
    assert.equal(isInstallServiceBinaryCommand(['Sparkle.exe', '--other-command']), false)
  })

  it('detects the remove service binary helper command', () => {
    assert.equal(isRemoveServiceBinaryCommand(['Sparkle.exe', removeServiceBinaryCommandArg]), true)
    assert.equal(isRemoveServiceBinaryCommand(['Sparkle.exe', '--other-command']), false)
  })

  it('builds the elevated task deletion command arguments', () => {
    assert.deepEqual(createDeleteElevateTaskArgs(), ['/delete', '/tn', 'sparkle-run', '/f'])
  })

  it('does not expose the obsolete core permission restore helper', async () => {
    const helpers = await import('./elevated-commands')

    assert.equal('restoreCoreFilePermissionsCommandArg' in helpers, false)
    assert.equal('isRestoreCoreFilePermissionsCommand' in helpers, false)
    assert.equal('createRestoreCoreFilePermissionsHelperArgs' in helpers, false)
    assert.equal('createRestoreCoreFilePermissionsCommands' in helpers, false)
  })
})
