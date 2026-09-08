import { execFile } from 'child_process'
import path from 'path'
import { promisify } from 'util'
import { getAppConfig, getProfileConfig } from '../config'
import { mihomoCorePath, mihomoTestDir, mihomoWorkConfigPath } from '../utils/dirs'
import { createProfileCheckErrorMessage } from './profile-check-error'

export async function checkProfile(): Promise<void> {
  const [appConfig, profileConfig] = await Promise.all([getAppConfig(), getProfileConfig()])
  const { core = 'mihomo', diffWorkDir = false, safePaths = [] } = appConfig
  const { current } = profileConfig
  const corePath = mihomoCorePath(core)
  const execFilePromise = promisify(execFile)
  const env = {
    ...process.env,
    SAFE_PATHS: safePaths.join(path.delimiter)
  }
  try {
    await execFilePromise(
      corePath,
      [
        '-t',
        '-f',
        diffWorkDir ? mihomoWorkConfigPath(current) : mihomoWorkConfigPath('work'),
        '-d',
        mihomoTestDir()
      ],
      { env }
    )
  } catch (error) {
    const output = error as { stdout?: unknown; stderr?: unknown }
    throw new Error(
      createProfileCheckErrorMessage({
        stdout: output.stdout == null ? '' : String(output.stdout),
        stderr: output.stderr == null ? '' : String(output.stderr),
        fallback: error instanceof Error ? error.message : String(error)
      })
    )
  }
}
