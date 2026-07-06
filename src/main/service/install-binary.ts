import { copyFileSync, existsSync, mkdirSync, rmdirSync, rmSync } from 'fs'
import path from 'path'
import { execWithElevation } from '../utils/elevation'
import { exePath, servicePath } from '../utils/dirs'
import {
  installServiceBinaryCommandArg,
  removeServiceBinaryCommandArg
} from '../sys/elevated-commands'
import {
  resolveServiceControlPath,
  resolveServiceInstallPath,
  windowsServiceInstallPath
} from './install-path'

export function installedServicePath(): string {
  return windowsServiceInstallPath()
}

export function serviceInstallPath(): string {
  return resolveServiceInstallPath({
    platform: process.platform,
    bundledPath: servicePath(),
    installedPath: installedServicePath()
  })
}

export function serviceControlPath(): string {
  const installedPath = installedServicePath()
  return resolveServiceControlPath({
    platform: process.platform,
    bundledPath: servicePath(),
    installedPath,
    installedExists: existsSync(installedPath)
  })
}

export function installServiceBinaryForCurrentInstall(): void {
  if (process.platform !== 'win32') return

  const targetPath = installedServicePath()
  mkdirSync(path.dirname(targetPath), { recursive: true })
  copyFileSync(servicePath(), targetPath)
}

export function removeServiceBinaryForCurrentInstall(): void {
  if (process.platform !== 'win32') return

  const targetPath = installedServicePath()
  rmSync(targetPath, { force: true })
  try {
    rmdirSync(path.dirname(targetPath))
  } catch {
    // Keep the install directory if other files are present.
  }
}

export async function ensureServiceBinaryInstalled(): Promise<void> {
  if (process.platform !== 'win32') return

  await execWithElevation(exePath(), [installServiceBinaryCommandArg])
}

export async function removeInstalledServiceBinary(): Promise<void> {
  if (process.platform !== 'win32') return

  await execWithElevation(exePath(), [removeServiceBinaryCommandArg])
}
