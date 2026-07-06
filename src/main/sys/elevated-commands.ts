export const setupFirewallRulesCommandArg = '--setup-firewall-rules'

export function isSetupFirewallRulesCommand(argv: string[]): boolean {
  return argv.includes(setupFirewallRulesCommandArg)
}

export function createDeleteElevateTaskArgs(): string[] {
  return ['/delete', '/tn', 'sparkle-run', '/f']
}
