type SupportedPlatform = NodeJS.Platform | string

interface RelaunchWithElevateTaskOptions {
  platform: SupportedPlatform
  isDev: boolean
  isAdmin: boolean
  elevateTaskExists: boolean
}

type WindowsAutoRunOperation = 'enable' | 'disable'
type LegacyWindowsAutoRunTaskCleanupAction = 'none' | 'delete' | 'delete-with-elevation'

interface LegacyWindowsAutoRunTaskCleanupOptions {
  operation: WindowsAutoRunOperation
  isAdmin: boolean
  legacyTaskExists: boolean
}

const windowsAutoRunRegistryKey = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run'
const windowsAutoRunRegistryValueName = 'sparkle'

function quoteTaskValue(value: string): string {
  return `"${value}"`
}

function unquoteTaskValue(value: string): string {
  const trimmed = value.trim()

  if (trimmed.startsWith('"')) {
    const closingQuote = trimmed.indexOf('"', 1)
    if (closingQuote > 0) {
      return trimmed.slice(1, closingQuote)
    }
  }

  return trimmed
}

function normalizeWindowsPath(value: string): string {
  return unquoteTaskValue(value).replace(/\//g, '\\').toLowerCase()
}

export function shouldRelaunchWithElevateTask({
  platform,
  isDev,
  isAdmin,
  elevateTaskExists
}: RelaunchWithElevateTaskOptions): boolean {
  return platform === 'win32' && !isDev && !isAdmin && elevateTaskExists
}

export function getLegacyWindowsAutoRunTaskCleanupAction({
  operation,
  isAdmin,
  legacyTaskExists
}: LegacyWindowsAutoRunTaskCleanupOptions): LegacyWindowsAutoRunTaskCleanupAction {
  if (!legacyTaskExists) {
    return 'none'
  }
  if (isAdmin) {
    return 'delete'
  }
  return operation === 'disable' ? 'delete-with-elevation' : 'none'
}

export function createWindowsAutoRunRegistryAddArgs(appPath: string): string[] {
  return [
    'add',
    windowsAutoRunRegistryKey,
    '/v',
    windowsAutoRunRegistryValueName,
    '/t',
    'REG_SZ',
    '/d',
    quoteTaskValue(appPath),
    '/f'
  ]
}

export function createWindowsAutoRunRegistryDeleteArgs(): string[] {
  return ['delete', windowsAutoRunRegistryKey, '/v', windowsAutoRunRegistryValueName, '/f']
}

export function createWindowsAutoRunRegistryQueryArgs(): string[] {
  return ['query', windowsAutoRunRegistryKey, '/v', windowsAutoRunRegistryValueName]
}

export function isWindowsAutoRunRegistryOutputForApp(output: string, appPath: string): boolean {
  const registryValuePattern = new RegExp(
    `^\\s*${windowsAutoRunRegistryValueName}\\s+REG_\\w+\\s+(.+?)\\s*$`,
    'im'
  )
  const registryValue = output.match(registryValuePattern)?.[1]

  return registryValue ? normalizeWindowsPath(registryValue) === normalizeWindowsPath(appPath) : false
}

export function shouldExitAfterElevateTaskAttempt(started: boolean): boolean {
  return started
}
