type SupportedPlatform = NodeJS.Platform | string

export function createSysproxyRegistryArgs(
  useRegistry: boolean,
  platform: SupportedPlatform = process.platform
): string[] {
  return platform === 'win32' && useRegistry ? ['--use-registry'] : []
}

export function createSysproxyDisableArgs(
  useRegistry: boolean,
  platform: SupportedPlatform = process.platform
): string[] {
  return ['sysproxy', 'disable', ...createSysproxyRegistryArgs(useRegistry, platform)]
}
