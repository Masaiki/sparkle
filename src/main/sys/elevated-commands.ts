export const setupFirewallRulesCommandArg = '--setup-firewall-rules'
export const installServiceBinaryCommandArg = '--install-service-binary'
export const removeServiceBinaryCommandArg = '--remove-service-binary'

export function isSetupFirewallRulesCommand(argv: string[]): boolean {
  return argv.includes(setupFirewallRulesCommandArg)
}

export function isInstallServiceBinaryCommand(argv: string[]): boolean {
  return argv.includes(installServiceBinaryCommandArg)
}

export function isRemoveServiceBinaryCommand(argv: string[]): boolean {
  return argv.includes(removeServiceBinaryCommandArg)
}

export function createDeleteElevateTaskArgs(): string[] {
  return ['/delete', '/tn', 'sparkle-run', '/f']
}
