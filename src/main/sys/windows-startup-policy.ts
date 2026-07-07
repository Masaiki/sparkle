type SupportedPlatform = NodeJS.Platform | string

interface RelaunchWithElevateTaskOptions {
  platform: SupportedPlatform
  isDev: boolean
  isAdmin: boolean
  elevateTaskExists: boolean
}

interface WindowsAutoRunTaskXmlOptions {
  appPath: string
  taskRunnerPath: string
  elevated: boolean
}

const windowsAutoRunRegistryKey = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run'
const windowsAutoRunRegistryValueName = 'sparkle'

function escapeXmlText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function quoteTaskValue(value: string): string {
  return `"${value}"`
}

export function shouldRelaunchWithElevateTask({
  platform,
  isDev,
  isAdmin,
  elevateTaskExists
}: RelaunchWithElevateTaskOptions): boolean {
  return platform === 'win32' && !isDev && !isAdmin && elevateTaskExists
}

export function shouldCreateElevatedAutoRun(isAdmin: boolean): boolean {
  return isAdmin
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

export function shouldExitAfterElevateTaskAttempt(started: boolean): boolean {
  return started
}

export function createWindowsAutoRunTaskXml({
  appPath,
  taskRunnerPath,
  elevated
}: WindowsAutoRunTaskXmlOptions): string {
  const command = elevated ? taskRunnerPath : appPath
  const argumentsXml = elevated
    ? `
      <Arguments>${escapeXmlText(quoteTaskValue(appPath))}</Arguments>`
    : ''
  const runLevel = elevated ? 'HighestAvailable' : 'LeastPrivilege'

  return `<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <Triggers>
    <LogonTrigger>
      <Enabled>true</Enabled>
      <Delay>PT3S</Delay>
    </LogonTrigger>
  </Triggers>
  <Principals>
    <Principal id="Author">
      <LogonType>InteractiveToken</LogonType>
      <RunLevel>${runLevel}</RunLevel>
    </Principal>
  </Principals>
  <Settings>
    <MultipleInstancesPolicy>Parallel</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <AllowHardTerminate>false</AllowHardTerminate>
    <StartWhenAvailable>false</StartWhenAvailable>
    <RunOnlyIfNetworkAvailable>false</RunOnlyIfNetworkAvailable>
    <IdleSettings>
      <StopOnIdleEnd>false</StopOnIdleEnd>
      <RestartOnIdle>false</RestartOnIdle>
    </IdleSettings>
    <AllowStartOnDemand>true</AllowStartOnDemand>
    <Enabled>true</Enabled>
    <Hidden>false</Hidden>
    <RunOnlyIfIdle>false</RunOnlyIfIdle>
    <WakeToRun>false</WakeToRun>
    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>
    <Priority>3</Priority>
  </Settings>
  <Actions Context="Author">
    <Exec>
      <Command>${escapeXmlText(quoteTaskValue(command))}</Command>${argumentsXml}
    </Exec>
  </Actions>
</Task>
`
}
