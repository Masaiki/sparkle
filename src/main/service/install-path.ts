import path from 'path'

const windowsServiceInstallFolder = 'Sparkle'
const windowsServiceExecutableName = 'sparkle-service.exe'

interface ServicePathOptions {
  platform: NodeJS.Platform | string
  bundledPath: string
  installedPath: string
}

interface ServiceControlPathOptions extends ServicePathOptions {
  installedExists: boolean
}

export function windowsServiceInstallPath(programFiles = process.env.ProgramFiles): string {
  return path.win32.join(
    programFiles || 'C:\\Program Files',
    windowsServiceInstallFolder,
    windowsServiceExecutableName
  )
}

export function resolveServiceInstallPath({
  platform,
  bundledPath,
  installedPath
}: ServicePathOptions): string {
  return platform === 'win32' ? installedPath : bundledPath
}

export function resolveServiceControlPath({
  platform,
  bundledPath,
  installedPath,
  installedExists
}: ServiceControlPathOptions): string {
  if (platform === 'win32' && installedExists) {
    return installedPath
  }
  return bundledPath
}
