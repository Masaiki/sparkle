import { execFileSync } from 'child_process'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync
} from 'fs'
import path from 'path'
import { servicePath } from '../utils/dirs'
import { installedServicePath } from './install-binary'
import {
  isValidServiceMaintenanceOperationId,
  type WindowsServiceMaintenanceAction,
  type WindowsServiceMaintenanceRequest
} from './maintenance-command'

const serviceName = 'SparkleService'
const resultMaxAgeMs = 7 * 24 * 60 * 60 * 1000

type MaintenanceStage =
  | 'inspect'
  | 'stop'
  | 'stage-binary'
  | 'replace-binary'
  | 'register'
  | 'authenticate'
  | 'start'
  | 'uninstall'
  | 'remove-binary'
  | 'rollback'
  | 'complete'

export interface ServiceMaintenanceResult {
  action: WindowsServiceMaintenanceAction
  operationId: string
  success: boolean
  stage: MaintenanceStage
  error?: string
  rollbackError?: string
  completedAt: string
}

interface ServiceSnapshot {
  installed: boolean
  running: boolean
  registrationMatchesTarget: boolean
  registeredBinaryPath?: string
  binaryExists: boolean
}

function maintenanceRoot(programData = process.env.ProgramData): string {
  return path.win32.join(programData || 'C:\\ProgramData', 'Sparkle', 'maintenance-results')
}

export function serviceMaintenanceResultPath(operationId: string): string {
  if (!isValidServiceMaintenanceOperationId(operationId)) {
    throw new Error('服务维护 operation ID 无效')
  }
  return path.join(maintenanceRoot(), `${operationId}.json`)
}

function cleanupOldResults(): void {
  const root = maintenanceRoot()
  mkdirSync(root, { recursive: true })
  for (const name of readdirSync(root)) {
    if (!/^[a-f0-9]{32}\.json$/.test(name)) continue
    const filePath = path.join(root, name)
    try {
      if (Date.now() - statSync(filePath).mtimeMs > resultMaxAgeMs) {
        rmSync(filePath, { force: true })
      }
    } catch {
      // Ignore stale result cleanup failures.
    }
  }
}

function writeResult(result: ServiceMaintenanceResult): void {
  cleanupOldResults()
  const resultPath = serviceMaintenanceResultPath(result.operationId)
  const tempPath = `${resultPath}.tmp`
  writeFileSync(tempPath, JSON.stringify(result, null, 2), { encoding: 'utf8', mode: 0o644 })
  rmSync(resultPath, { force: true })
  renameSync(tempPath, resultPath)
}

export function readServiceMaintenanceResult(operationId: string): ServiceMaintenanceResult | null {
  try {
    return JSON.parse(readFileSync(serviceMaintenanceResultPath(operationId), 'utf8'))
  } catch {
    return null
  }
}

function commandOutput(command: string, args: string[]): string {
  return execFileSync(command, args, { encoding: 'utf8', windowsHide: true, timeout: 30000 })
}

function queryService(): { installed: boolean; running: boolean } {
  try {
    const output = commandOutput('sc.exe', ['query', serviceName])
    const state = Number(output.match(/STATE\s*:\s*(\d+)/i)?.[1] || 0)
    return { installed: true, running: state === 4 }
  } catch {
    return { installed: false, running: false }
  }
}

function registeredServiceBinaryPath(): string | undefined {
  try {
    const output = commandOutput('sc.exe', ['qc', serviceName])
    const raw = output.match(/BINARY_PATH_NAME\s*:\s*(.+)/i)?.[1]?.trim()
    if (!raw) return undefined
    if (raw.startsWith('"')) {
      const end = raw.indexOf('"', 1)
      return end > 1 ? raw.slice(1, end) : undefined
    }
    const executableEnd = raw.toLowerCase().indexOf('.exe')
    return executableEnd >= 0 ? raw.slice(0, executableEnd + 4).trim() : undefined
  } catch {
    return undefined
  }
}

function waitForServiceStopped(timeoutMs = 15000): void {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const status = queryService()
    if (!status.installed || !status.running) return
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250)
  }
  throw new Error('等待 SparkleService 停止超时')
}

function stopServiceIfRunning(): void {
  const status = queryService()
  if (!status.installed || !status.running) return
  try {
    commandOutput('sc.exe', ['stop', serviceName])
  } catch {
    // The service may already be transitioning to stopped; verify below.
  }
  waitForServiceStopped()
}

function runServiceCommand(binaryPath: string, args: string[]): void {
  commandOutput(binaryPath, ['service', ...args])
}

function captureSnapshot(targetPath: string): ServiceSnapshot {
  const status = queryService()
  const registeredBinaryPath = status.installed ? registeredServiceBinaryPath() : undefined
  return {
    ...status,
    registrationMatchesTarget:
      status.installed &&
      registeredBinaryPath != null &&
      path.win32.normalize(registeredBinaryPath).toLowerCase() ===
        path.win32.normalize(targetPath).toLowerCase(),
    registeredBinaryPath,
    binaryExists: existsSync(targetPath)
  }
}

function stageBinary(sourcePath: string, tempPath: string): void {
  mkdirSync(path.dirname(tempPath), { recursive: true })
  rmSync(tempPath, { force: true })
  copyFileSync(sourcePath, tempPath)
}

function replaceBinary(targetPath: string, tempPath: string, backupPath: string): void {
  rmSync(backupPath, { force: true })
  if (existsSync(targetPath)) renameSync(targetPath, backupPath)
  renameSync(tempPath, targetPath)
}

function initializeAuthentication(
  targetPath: string,
  publicKey: string | undefined,
  authorizedSid: string | undefined
): void {
  if (!publicKey || !authorizedSid) throw new Error('缺少服务认证参数')
  runServiceCommand(targetPath, [
    'init',
    '--public-key',
    publicKey,
    '--authorized-sid',
    authorizedSid
  ])
}

function restoreBinary(targetPath: string, backupPath: string): void {
  rmSync(targetPath, { force: true })
  if (existsSync(backupPath)) renameSync(backupPath, targetPath)
}

function rollbackUpdate(
  snapshot: ServiceSnapshot,
  targetPath: string,
  backupPath: string,
  registrationChanged: boolean
): void {
  try {
    stopServiceIfRunning()
  } catch {
    // Continue restoring the on-disk state.
  }

  if (registrationChanged && queryService().installed) {
    runServiceCommand(targetPath, ['uninstall'])
  }
  restoreBinary(targetPath, backupPath)

  if (snapshot.installed && registrationChanged) {
    const originalBinary = snapshot.registeredBinaryPath
    if (!originalBinary || !existsSync(originalBinary)) {
      throw new Error('原服务二进制不存在，无法恢复注册')
    }
    runServiceCommand(originalBinary, ['install'])
    if (!snapshot.running) stopServiceIfRunning()
  } else if (snapshot.running && snapshot.installed) {
    runServiceCommand(targetPath, ['start'])
  }
}

function installOrUpdate(request: WindowsServiceMaintenanceRequest): void {
  const sourcePath = servicePath()
  const targetPath = installedServicePath()
  const tempPath = `${targetPath}.new-${request.operationId}`
  const backupPath = `${targetPath}.bak-${request.operationId}`
  const snapshot = captureSnapshot(targetPath)
  let registrationChanged = false
  let stage: MaintenanceStage = 'inspect'

  try {
    if (snapshot.installed) {
      stage = 'stop'
      stopServiceIfRunning()
    }

    stage = 'stage-binary'
    stageBinary(sourcePath, tempPath)
    stage = 'replace-binary'
    replaceBinary(targetPath, tempPath, backupPath)

    if (!snapshot.installed || !snapshot.registrationMatchesTarget) {
      stage = 'register'
      if (snapshot.installed) runServiceCommand(targetPath, ['uninstall'])
      runServiceCommand(targetPath, ['install'])
      registrationChanged = true
    }

    stage = 'authenticate'
    initializeAuthentication(targetPath, request.publicKey, request.authorizedSid)

    if (!queryService().running) {
      stage = 'start'
      runServiceCommand(targetPath, ['start'])
    }

    rmSync(backupPath, { force: true })
    writeResult({
      action: request.action,
      operationId: request.operationId,
      success: true,
      stage: 'complete',
      completedAt: new Date().toISOString()
    })
  } catch (error) {
    let rollbackError: string | undefined
    try {
      rollbackUpdate(snapshot, targetPath, backupPath, registrationChanged)
    } catch (rollbackFailure) {
      rollbackError = String(rollbackFailure)
    }
    rmSync(tempPath, { force: true })
    writeResult({
      action: request.action,
      operationId: request.operationId,
      success: false,
      stage,
      error: String(error),
      rollbackError,
      completedAt: new Date().toISOString()
    })
    throw error
  }
}

function uninstall(request: WindowsServiceMaintenanceRequest): void {
  const targetPath = installedServicePath()
  let stage: MaintenanceStage = 'inspect'
  try {
    if (queryService().installed) {
      stage = 'stop'
      stopServiceIfRunning()
      stage = 'uninstall'
      runServiceCommand(targetPath, ['uninstall'])
    }
    stage = 'remove-binary'
    rmSync(targetPath, { force: true })
    try {
      rmSync(path.dirname(targetPath), { recursive: false })
    } catch {
      // Keep a non-empty install directory.
    }
    writeResult({
      action: request.action,
      operationId: request.operationId,
      success: true,
      stage: 'complete',
      completedAt: new Date().toISOString()
    })
  } catch (error) {
    writeResult({
      action: request.action,
      operationId: request.operationId,
      success: false,
      stage,
      error: String(error),
      completedAt: new Date().toISOString()
    })
    throw error
  }
}

export function runWindowsServiceMaintenance(request: WindowsServiceMaintenanceRequest): void {
  if (process.platform !== 'win32') throw new Error('服务维护 helper 仅支持 Windows')
  if (request.action === 'uninstall') {
    uninstall(request)
    return
  }
  installOrUpdate(request)
}
