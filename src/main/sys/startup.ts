import { is } from '@electron-toolkit/utils'
import { app } from 'electron'
import { spawn } from 'child_process'
import iconv from 'iconv-lite'
import { exePath } from '../utils/dirs'
import { checkElevateTaskSync, runElevateTaskSync, writeElevateTaskParamsSync } from './misc'
import { showNotification } from '../utils/notification'
import { isRunningAsAdminSync } from '../utils/elevation'
import {
  shouldExitAfterElevateTaskAttempt,
  shouldRelaunchWithElevateTask
} from './windows-startup-policy'

export function ensureWindowsElevatedStartup(exitApp: () => void): void {
  if (process.platform !== 'win32' || is.dev) {
    return
  }

  const shouldRelaunch = shouldRelaunchWithElevateTask({
    platform: process.platform,
    isDev: false,
    isAdmin: isRunningAsAdminSync(),
    elevateTaskExists: checkElevateTaskSync()
  })

  if (!shouldRelaunch) {
    return
  }

  let elevateTaskStarted = false
  try {
    writeElevateTaskParamsSync()
    runElevateTaskSync()
    elevateTaskStarted = true
  } catch (error) {
    let errorStr = `${error}`
    try {
      errorStr = iconv.decode((error as { stderr: Buffer }).stderr, 'gbk')
    } catch {
      // ignore
    }
    void showNotification({
      title: '提权启动失败',
      body: `已检测到启动提权配置，但无法通过 sparkle-run 启动\n${errorStr}`,
      variant: 'danger'
    })
  }

  if (shouldExitAfterElevateTaskAttempt(elevateTaskStarted)) {
    exitApp()
  }
}

export function useLinuxCustomRelaunch(): void {
  if (process.platform !== 'linux') return

  app.relaunch = (): void => {
    const script = `while kill -0 ${process.pid} 2>/dev/null; do
  sleep 0.1
done
${process.argv.join(' ')} & disown
exit
`
    spawn('sh', ['-c', `"${script}"`], {
      shell: true,
      detached: true,
      stdio: 'ignore'
    })
  }
}

export function applyWindowsGpuWorkaround(): void {
  const electronMajor = parseInt(process.versions.electron.split('.')[0], 10) || 0
  if (process.platform === 'win32' && !exePath().startsWith('C') && electronMajor < 38) {
    // https://github.com/electron/electron/issues/43278
    // https://github.com/electron/electron/issues/36698
    app.commandLine.appendSwitch('in-process-gpu')
  }
}
