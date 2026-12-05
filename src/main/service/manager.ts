import { execWithElevation } from '../utils/elevation'
import { KeyManager, type KeyPair, computeKeyId } from './key'
import {
  clearServiceUnavailableIncident,
  initServiceAPI,
  getServiceAxios,
  getCoreStatus,
  restartCore as restartServiceCore,
  ping,
  test,
  ServiceAPIError,
  restartServiceApi,
  rotateServiceAuth
} from './api'
import { getAppConfig, patchAppConfig } from '../config/app'
import { createServiceRemovalPatch } from '../core/core-permission-policy'
import { execFile } from 'child_process'
import { promisify } from 'util'
import { loadServiceAuthSecret, saveServiceAuthSecret, type ServiceAuthSecret } from './auth-store'
import { getCurrentUserSid } from '@uruhalushia/sparkle-native'
import {
  parseServiceLog,
  parseWindowsServiceQueryStatus,
  serviceCommandErrorMessage,
  serviceCommandOutput,
  serviceCommandReportedNotInstalled,
  shouldProbeServiceApiAfterStatusCommandFailure,
  type ServiceStatusState
} from './status'
import {
  ensureServiceBinaryInstalled,
  removeInstalledServiceBinary,
  serviceControlPath,
  serviceInstallPath
} from './install-binary'
import { runWindowsServiceMaintenance } from './maintenance'

let keyManager: KeyManager | null = null
const execFilePromise = promisify(execFile)

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

function parseLegacyServiceAuth(value: string): ServiceAuthSecret | null {
  try {
    const [publicKey, privateKey] = value.split(':')
    if (!publicKey || !privateKey) {
      return null
    }

    return {
      keyId: computeKeyId(publicKey),
      publicKey,
      privateKey
    }
  } catch {
    return null
  }
}

async function clearLegacyServiceAuth(): Promise<void> {
  await patchAppConfig({
    serviceAuthKey: undefined
  })
}

async function loadServiceAuthFromLegacyConfig(): Promise<ServiceAuthSecret | null> {
  const config = await getAppConfig()
  if (!config.serviceAuthKey) {
    return null
  }

  const legacySecret = parseLegacyServiceAuth(config.serviceAuthKey)
  if (!legacySecret) {
    return null
  }

  await saveServiceAuthSecret(legacySecret)
  await clearLegacyServiceAuth()
  return legacySecret
}

async function loadAvailableServiceAuth(): Promise<ServiceAuthSecret | null> {
  try {
    const storedSecret = await loadServiceAuthSecret()
    if (storedSecret) {
      const config = await getAppConfig()
      if (config.serviceAuthKey) {
        await clearLegacyServiceAuth()
      }
      return storedSecret
    }
  } catch {
    // ignore invalid auth storage and try the legacy config field
  }

  return await loadServiceAuthFromLegacyConfig()
}

function applyServiceAuthSecret(target: KeyManager, secret: ServiceAuthSecret | null): void {
  target.clear()
  if (secret) {
    target.setKeyPair(secret.publicKey, secret.privateKey, secret.keyId)
  }
}

function currentServiceAuthSecret(target: KeyManager): ServiceAuthSecret {
  return {
    keyId: target.getKeyID(),
    publicKey: target.getPublicKey(),
    privateKey: target.getPrivateKey()
  }
}

async function ensurePersistedServiceAuth(target: KeyManager): Promise<ServiceAuthSecret> {
  if (target.isInitialized()) {
    return currentServiceAuthSecret(target)
  }

  const existingSecret = await loadAvailableServiceAuth()
  if (existingSecret) {
    applyServiceAuthSecret(target, existingSecret)
    return existingSecret
  }

  const generatedKeyPair: KeyPair = target.generateKeyPair()
  await saveServiceAuthSecret(generatedKeyPair)
  await clearLegacyServiceAuth()
  return generatedKeyPair
}

export async function initKeyManager(): Promise<KeyManager> {
  if (keyManager) {
    return keyManager
  }

  keyManager = new KeyManager()
  const existingSecret = await loadAvailableServiceAuth()
  applyServiceAuthSecret(keyManager, existingSecret)
  initServiceAPI(keyManager)
  return keyManager
}

export function getKeyManager(): KeyManager {
  if (!keyManager) {
    throw new Error('密钥管理器未初始化，请先调用 initKeyManager')
  }
  return keyManager
}

export function getPublicKey(): string {
  return getKeyManager().getPublicKey()
}

class UserCancelledError extends Error {
  constructor(message = '用户取消操作') {
    super(message)
    this.name = 'UserCancelledError'
  }
}

function isUserCancelledError(error: unknown): boolean {
  if (error instanceof UserCancelledError) {
    return true
  }
  const errorMsg = error instanceof Error ? error.message : String(error)
  return (
    errorMsg.includes('用户已取消') ||
    errorMsg.includes('User canceled') ||
    errorMsg.includes('(-128)') ||
    errorMsg.includes('user cancelled') ||
    errorMsg.includes('dismissed')
  )
}

async function getAuthorizedPrincipalArgs(): Promise<string[]> {
  if (process.platform === 'win32') {
    const sid = getCurrentUserSid()
    if (!sid.startsWith('S-')) {
      throw new Error('读取当前用户 SID 失败')
    }

    return ['--authorized-sid', sid]
  }

  const uid = process.getuid?.()
  if (uid == null) {
    throw new Error('读取当前用户 UID 失败')
  }

  return ['--authorized-uid', String(uid)]
}

export function exportPublicKey(): string {
  return getPublicKey()
}

export function getAxios() {
  return getServiceAxios()
}

async function waitForServiceReady(timeoutMs = 15000): Promise<void> {
  const startedAt = Date.now()
  let lastError: unknown = null

  while (Date.now() - startedAt < timeoutMs) {
    try {
      await ping()
      await test()
      return
    } catch (error) {
      lastError = error
    }

    await delay(500)
  }

  throw new Error(
    `等待服务就绪超时：${lastError instanceof Error ? lastError.message : String(lastError)}`
  )
}

export async function initService(): Promise<void> {
  const currentKeyManager = await initKeyManager()
  const secret = await ensurePersistedServiceAuth(currentKeyManager)
  const execPath = serviceControlPath()

  try {
    const principalArgs = await getAuthorizedPrincipalArgs()
    await execWithElevation(execPath, [
      'service',
      'init',
      '--public-key',
      secret.publicKey,
      ...principalArgs
    ])
  } catch (error) {
    if (isUserCancelledError(error)) {
      throw new UserCancelledError()
    }
    throw new Error(`服务初始化失败：${serviceCommandErrorMessage(error)}`)
  }

  await waitForServiceReady()
}

export async function resetServiceAuth(): Promise<void> {
  const currentKeyManager = await initKeyManager()
  const previousSecret = await ensurePersistedServiceAuth(currentKeyManager)
  const candidate = new KeyManager()
  const nextSecret = candidate.generateKeyPair()

  try {
    await rotateServiceAuth(nextSecret.publicKey)
  } catch {
    await initService()
    return
  }

  try {
    await saveServiceAuthSecret(nextSecret)
    applyServiceAuthSecret(currentKeyManager, nextSecret)
    clearServiceUnavailableIncident()
  } catch (error) {
    applyServiceAuthSecret(currentKeyManager, previousSecret)
    throw new Error(
      `服务端认证已轮换，但本地密钥保存失败，请执行认证修复：${serviceCommandErrorMessage(error)}`
    )
  }
}

export async function installService(): Promise<void> {
  try {
    if (process.platform === 'win32') {
      const currentKeyManager = await initKeyManager()
      const secret = await ensurePersistedServiceAuth(currentKeyManager)
      await runWindowsServiceMaintenance('install', { publicKey: secret.publicKey })
      await waitForServiceReady()
      clearServiceUnavailableIncident()
      return
    }

    await ensureServiceBinaryInstalled()
    const execPath = serviceInstallPath()
    await execWithElevation(execPath, ['service', 'install'])
  } catch (error) {
    if (isUserCancelledError(error)) throw new UserCancelledError()
    throw new Error(`服务安装失败：${serviceCommandErrorMessage(error)}`)
  }
}

export async function switchAwayFromServiceModes(): Promise<boolean> {
  const appConfig = await getAppConfig()
  const patch = createServiceRemovalPatch({
    corePermissionMode: appConfig.corePermissionMode,
    sysProxy: appConfig.sysProxy,
    autoSetDNSMode: appConfig.autoSetDNSMode
  }) as Partial<AppConfig>

  if (Object.keys(patch).length === 0) {
    clearServiceUnavailableIncident()
    return false
  }

  await patchAppConfig(patch)
  clearServiceUnavailableIncident()
  return true
}

interface UninstallServiceOptions {
  preserveServiceModes?: boolean
}

export async function uninstallService(options: UninstallServiceOptions = {}): Promise<void> {
  try {
    if (process.platform === 'win32') {
      await runWindowsServiceMaintenance('uninstall')
    } else {
      const execPath = serviceControlPath()
      await execWithElevation(execPath, ['service', 'uninstall'])
      await removeInstalledServiceBinary()
    }
  } catch (error) {
    if (isUserCancelledError(error)) throw new UserCancelledError()
    throw new Error(`服务卸载失败：${serviceCommandErrorMessage(error)}`)
  }

  if (!options.preserveServiceModes) {
    await switchAwayFromServiceModes()
  }
}

export async function reinstallService(): Promise<void> {
  if (process.platform === 'win32') {
    const currentKeyManager = await initKeyManager()
    const secret = await ensurePersistedServiceAuth(currentKeyManager)
    await runWindowsServiceMaintenance('update', { publicKey: secret.publicKey })
    await waitForServiceReady()
    clearServiceUnavailableIncident()
    return
  }

  if ((await serviceStatus()) !== 'not-installed') {
    await uninstallService({ preserveServiceModes: true })
  }
  await installService()
  await initService()
  clearServiceUnavailableIncident()
}

export async function startService(): Promise<void> {
  const execPath = serviceControlPath()

  try {
    await execWithElevation(execPath, ['service', 'start'])
  } catch (error) {
    if (isUserCancelledError(error)) {
      throw new UserCancelledError()
    }
    throw new Error(`服务启动失败：${serviceCommandErrorMessage(error)}`)
  }
}

export async function stopService(): Promise<void> {
  const execPath = serviceControlPath()

  try {
    await execWithElevation(execPath, ['service', 'stop'])
  } catch (error) {
    if (isUserCancelledError(error)) {
      throw new UserCancelledError()
    }
    throw new Error(`服务停止失败：${serviceCommandErrorMessage(error)}`)
  }
}

export async function restartService(): Promise<void> {
  const execPath = serviceControlPath()
  const { corePermissionMode } = await getAppConfig()
  const restartManagedCore =
    corePermissionMode === 'service' &&
    (await getCoreStatus().then(
      () => true,
      () => false
    ))

  try {
    if (process.platform === 'win32') {
      const status = await serviceStatus()
      let restartedViaApi = false
      if (status === 'running') {
        try {
          await restartServiceApi()
          await waitForServiceReady()
          restartedViaApi = true
        } catch {
          // Fall back to one elevated CLI operation below.
        }
      }
      if (!restartedViaApi) {
        await execWithElevation(execPath, ['service', status === 'stopped' ? 'start' : 'restart'])
        await waitForServiceReady()
      }
      // The Windows service API accepts restart asynchronously. Core recovery
      // runs when the service event stream reconnects.
      return
    }

    await execWithElevation(execPath, ['service', 'restart'])
    if (restartManagedCore) {
      await waitForServiceReady()
      await restartServiceCore()
    }
  } catch (error) {
    if (isUserCancelledError(error)) throw new UserCancelledError()
    throw new Error(`服务重启失败：${serviceCommandErrorMessage(error)}`)
  }
}

async function queryWindowsServiceStatus(): Promise<ServiceStatusState> {
  if (process.platform !== 'win32') {
    return 'unknown'
  }

  try {
    const { stdout, stderr } = await execFilePromise('sc.exe', ['query', 'SparkleService'])
    return parseWindowsServiceQueryStatus(`${stdout}\n${stderr}`)
  } catch (error) {
    return parseWindowsServiceQueryStatus(serviceCommandOutput(error))
  }
}

function isServiceApiAuthError(error: unknown): boolean {
  return (
    error instanceof ServiceAPIError &&
    error.status !== undefined &&
    [401, 403, 409, 503].includes(error.status)
  )
}

function isServiceAccessDeniedError(error: unknown): boolean {
  const errorMsg = error instanceof Error ? error.message : String(error)
  return (
    errorMsg.includes('EACCES') ||
    errorMsg.includes('permission denied') ||
    errorMsg.includes('access is denied')
  )
}

async function probeServiceApiStatus(): Promise<ServiceStatusState> {
  try {
    await ping()
    try {
      await test()
      return 'running'
    } catch (error) {
      if (isServiceApiAuthError(error)) {
        return 'need-init'
      }
      return 'unknown'
    }
  } catch (error) {
    if (isServiceAccessDeniedError(error)) {
      return 'need-init'
    }
    return 'stopped'
  }
}

export async function serviceStatus(): Promise<ServiceStatusState> {
  const execPath = serviceControlPath()

  try {
    const { stdout, stderr } = await execFilePromise(execPath, ['service', 'status'])
    if (parseServiceLog(`${stdout}\n${stderr}`)?.status?.state === 'not-installed') {
      return 'not-installed'
    }
    return await probeServiceApiStatus()
  } catch (error) {
    if (serviceCommandReportedNotInstalled(error)) {
      return 'not-installed'
    }
    if (!shouldProbeServiceApiAfterStatusCommandFailure(error)) {
      return 'unknown'
    }

    const scmStatus = await queryWindowsServiceStatus()
    if (scmStatus !== 'running' && scmStatus !== 'unknown') {
      return scmStatus
    }
    if (scmStatus === 'running') {
      return await probeServiceApiStatus()
    }

    return 'unknown'
  }
}

export async function testServiceConnection(): Promise<boolean> {
  try {
    await test()
    return true
  } catch {
    return false
  }
}
