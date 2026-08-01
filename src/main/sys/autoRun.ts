import { exePath, homeDir } from '../utils/dirs'
import { execWithElevation, isRunningAsAdmin } from '../utils/elevation'
import {
  createWindowsAutoRunRegistryAddArgs,
  createWindowsAutoRunRegistryDeleteArgs,
  createWindowsAutoRunRegistryQueryArgs,
  getLegacyWindowsAutoRunTaskCleanupAction,
  isWindowsAutoRunRegistryOutputForApp,
} from './windows-startup-policy'
import { mkdir, readFile, rm, writeFile } from 'fs/promises'
import { execFile } from 'child_process'
import { existsSync } from 'fs'
import { promisify } from 'util'
import path from 'path'

const appName = 'sparkle'
const execFilePromise = promisify(execFile)

function commandOutput(error: unknown): string {
  const maybeOutput = error as { stdout?: unknown; stderr?: unknown; message?: unknown }
  return [maybeOutput.stdout, maybeOutput.stderr, maybeOutput.message]
    .filter(
      (value): value is string | Buffer => typeof value === 'string' || Buffer.isBuffer(value)
    )
    .map((value) => value.toString())
    .join('\n')
}

function taskNotFound(error: unknown): boolean {
  const normalized = commandOutput(error).toLowerCase()
  return (
    normalized.includes('cannot find the file specified') ||
    normalized.includes('the system cannot find the file specified') ||
    normalized.includes('does not exist') ||
    normalized.includes('找不到') ||
    normalized.includes('不存在')
  )
}

function registryValueNotFound(error: unknown): boolean {
  const normalized = commandOutput(error).toLowerCase()
  return (
    normalized.includes('unable to find the specified registry key or value') ||
    normalized.includes('the system was unable to find the specified registry key or value') ||
    normalized.includes('找不到指定的注册表项或值') ||
    normalized.includes('找不到')
  )
}

async function windowsAutoRunTaskExists(): Promise<boolean> {
  try {
    await execFilePromise('schtasks.exe', ['/query', '/tn', appName])
    return true
  } catch (error) {
    return !taskNotFound(error)
  }
}

async function deleteWindowsAutoRunTask(elevated = false): Promise<void> {
  const args = ['/delete', '/tn', appName, '/f']

  try {
    await execFilePromise('schtasks.exe', args)
  } catch (error) {
    if (taskNotFound(error)) return
    if (elevated) {
      await execWithElevation('schtasks.exe', args)
      return
    }

    throw error
  }
}

async function createPlainWindowsAutoRun(): Promise<void> {
  await execFilePromise('reg.exe', createWindowsAutoRunRegistryAddArgs(exePath()))
}

async function deletePlainWindowsAutoRun(): Promise<void> {
  try {
    await execFilePromise('reg.exe', createWindowsAutoRunRegistryDeleteArgs())
  } catch (error) {
    if (!registryValueNotFound(error)) {
      throw error
    }
  }
}

async function cleanupLegacyWindowsAutoRunTask(
  operation: 'enable' | 'disable'
): Promise<void> {
  const action = getLegacyWindowsAutoRunTaskCleanupAction({
    operation,
    isAdmin: await isRunningAsAdmin(),
    legacyTaskExists: await windowsAutoRunTaskExists()
  })

  if (action === 'delete') {
    await deleteWindowsAutoRunTask()
  }
  if (action === 'delete-with-elevation') {
    await deleteWindowsAutoRunTask(true)
  }
}

export async function checkAutoRun(): Promise<boolean> {
  if (process.platform === 'win32') {
    try {
      const { stdout } = await execFilePromise('reg.exe', createWindowsAutoRunRegistryQueryArgs())
      if (isWindowsAutoRunRegistryOutputForApp(stdout, exePath())) {
        return true
      }
    } catch {
      // Continue checking the legacy scheduled task.
    }

    try {
      return await windowsAutoRunTaskExists()
    } catch (e) {
      return false
    }
  }

  if (process.platform === 'darwin') {
    const { stdout } = await execFilePromise('osascript', [
      '-e',
      `tell application "System Events" to get the name of every login item`
    ])
    return stdout.includes(exePath().split('.app')[0].replace('/Applications/', ''))
  }

  if (process.platform === 'linux') {
    return existsSync(path.join(homeDir, '.config', 'autostart', `${appName}.desktop`))
  }
  return false
}

export async function enableAutoRun(): Promise<void> {
  if (process.platform === 'win32') {
    await cleanupLegacyWindowsAutoRunTask('enable')
    await createPlainWindowsAutoRun()
  }
  if (process.platform === 'darwin') {
    await execFilePromise('osascript', [
      '-e',
      `tell application "System Events" to make login item at end with properties {path:"${exePath().split('.app')[0]}.app", hidden:false}`
    ])
  }
  if (process.platform === 'linux') {
    let desktop = `
[Desktop Entry]
Name=Sparkle Least
Exec=${exePath()} %U
Terminal=false
Type=Application
Icon=sparkle
StartupWMClass=sparkle
Comment=Sparkle Least
Categories=Utility;
`

    if (existsSync(`/usr/share/applications/${appName}.desktop`)) {
      desktop = await readFile(`/usr/share/applications/${appName}.desktop`, 'utf8')
    }
    const autostartDir = path.join(homeDir, '.config', 'autostart')
    if (!existsSync(autostartDir)) {
      await mkdir(autostartDir, { recursive: true })
    }
    const desktopFilePath = path.join(autostartDir, `${appName}.desktop`)
    await writeFile(desktopFilePath, desktop)
  }
}

export async function disableAutoRun(): Promise<void> {
  if (process.platform === 'win32') {
    await deletePlainWindowsAutoRun()
    await cleanupLegacyWindowsAutoRunTask('disable')
  }
  if (process.platform === 'darwin') {
    await execFilePromise('osascript', [
      '-e',
      `tell application "System Events" to delete login item "${exePath().split('.app')[0].replace('/Applications/', '')}"`
    ])
  }
  if (process.platform === 'linux') {
    const desktopFilePath = path.join(homeDir, '.config', 'autostart', `${appName}.desktop`)
    await rm(desktopFilePath)
  }
}
