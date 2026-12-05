import { ipcMain } from 'electron'
import { getAppConfig, patchAppConfig } from '../config'
import { mainWindow } from '..'
import { floatingWindow } from '../resolve/floatingWindow'
import {
  getAxios,
  setCoreApiModeOverride,
  startMihomoConnections,
  startMihomoLogs,
  startMihomoMemory,
  startMihomoTraffic,
  stopMihomoConnections,
  stopMihomoLogs,
  stopMihomoMemory,
  stopMihomoTraffic
} from './mihomoApi'
import {
  getCoreStatus,
  isServiceConnectionError,
  isServiceUnavailableIncidentCurrent,
  setServiceUnavailableFallbackHandler,
  startServiceCoreEventStream,
  stopServiceCoreEventStream,
  stopServiceSysproxyEventStream,
  subscribeServiceCoreEvents,
  subscribeServiceCoreEventStream,
  type ServiceCoreEvent
} from '../service/api'
import { shouldSkipServiceUnavailableFallback } from '../service/fallback'
import { appendAppLog, setMihomoLogSource } from '../utils/log'
import { dismissNotification, showNotification } from '../utils/notification'
import {
  createServiceUnavailableFallbackPatch,
  type ServiceUnavailableCoreAction
} from './core-permission-policy'
import { emitWebhook, notifyCoreStarted, notifyCoreStopped } from '../resolve/webhook'

interface ServiceCoreRuntimeOptions {
  notifyCoreLog: (source: ServiceCoreEvent) => void
  resetDirectCoreRetry: () => void
  startCore: (detached?: boolean) => Promise<Promise<void>[]>
  startDirectCore: (detached?: boolean) => Promise<Promise<void>[]>
  getServiceUnavailableCoreAction: () => ServiceUnavailableCoreAction
  relaunchWithElevateTask: () => void
}

const serviceUnavailableNotificationId = 'service-unavailable'

export function createServiceCoreRuntime(options: ServiceCoreRuntimeOptions) {
  const serviceCoreState = {
    streamsRestartTimer: null as NodeJS.Timeout | null,
    unsubscribeEvents: null as (() => void) | null,
    unsubscribeEventStream: null as (() => void) | null,
    streamsActive: false,
    streamsStarting: null as Promise<void> | null,
    lastEventKey: '',
    startupActive: false,
    managed: false,
    autoResumePaused: false,
    reconnectResumePromise: null as Promise<void> | null
  }

  const serviceFallbackState = {
    unavailableModePromise: null as Promise<void> | null,
    notificationShown: false,
    notificationGeneration: 0
  }

  setServiceUnavailableFallbackHandler(
    async (reason, incidentGeneration) => {
      if (shouldSkipServiceUnavailableFallback()) {
        await appendAppLog(
          `[Manager]: skip service unavailable fallback during maintenance, ${reason}\n`
        )
        return
      }

      if (!isServiceUnavailableIncidentCurrent(incidentGeneration)) {
        return
      }

      if (!serviceFallbackState.unavailableModePromise) {
        serviceFallbackState.unavailableModePromise = fallbackUnavailableServiceModes(
          reason,
          incidentGeneration
        ).finally(() => {
          serviceFallbackState.unavailableModePromise = null
        })
      }

      return serviceFallbackState.unavailableModePromise
    },
    () => clearServiceUnavailableNotification()
  )

  function showServiceUnavailableNotification(
    payload: Parameters<typeof showNotification>[0]
  ): void {
    if (serviceFallbackState.notificationShown) return

    serviceFallbackState.notificationShown = true
    const notificationGeneration = ++serviceFallbackState.notificationGeneration
    void showNotification({
      ...payload,
      id: serviceUnavailableNotificationId
    }).then(() => {
      if (
        !serviceFallbackState.notificationShown ||
        notificationGeneration !== serviceFallbackState.notificationGeneration
      ) {
        dismissNotification(serviceUnavailableNotificationId)
      }
    })
  }

  function clearServiceUnavailableNotification(): void {
    if (!serviceFallbackState.notificationShown) return

    serviceFallbackState.notificationShown = false
    serviceFallbackState.notificationGeneration++
    dismissNotification(serviceUnavailableNotificationId)
  }

  function pauseAutoResume(): void {
    serviceCoreState.autoResumePaused = true
  }

  function resumeAutoResume(): void {
    serviceCoreState.autoResumePaused = false
  }

  function beginStartup(): void {
    serviceCoreState.startupActive = true
  }

  function endStartup(): void {
    serviceCoreState.startupActive = false
  }

  function setManaged(managed: boolean): void {
    serviceCoreState.managed = managed
  }

  function isManaged(): boolean {
    return serviceCoreState.managed
  }

  async function startEventStream(): Promise<void> {
    await startServiceCoreEventStream()
  }

  function ensureEventHandler(): void {
    if (!serviceCoreState.unsubscribeEvents) {
      serviceCoreState.unsubscribeEvents = subscribeServiceCoreEvents((event) =>
        handleServiceCoreEvent(event)
      )
    }
    if (!serviceCoreState.unsubscribeEventStream) {
      serviceCoreState.unsubscribeEventStream = subscribeServiceCoreEventStream((state) =>
        handleServiceCoreEventStreamState(state)
      )
    }
  }

  function stopEventHandlers(): void {
    stopServiceCoreEventStream()
    releaseEventHandler()
  }

  function clearStreams(): void {
    stopMihomoTraffic()
    stopMihomoConnections()
    stopMihomoLogs()
    stopMihomoMemory()
    serviceCoreState.streamsActive = false
    clearStreamsRestartTimer()
  }

  async function fallbackToElevatedCore(
    detached: boolean,
    reason: unknown
  ): Promise<Promise<void>[]> {
    const action = options.getServiceUnavailableCoreAction()
    await appendAppLog(
      `[Manager]: Service unavailable, core fallback action: ${action}, ${reason}\n`
    )
    stopEventHandlers()

    switch (action) {
      case 'start-direct':
        setCoreApiModeOverride('direct')
        showServiceUnavailableNotification({ title: '服务不可用，已临时切换到非服务内核' })
        return options.startDirectCore(detached)
      case 'relaunch-elevated':
        try {
          options.relaunchWithElevateTask()
          return new Promise<Promise<void>[]>(() => {})
        } catch (error) {
          showServiceUnavailableNotification({
            title: '提权启动失败',
            body: `服务不可用，且无法通过 sparkle-run 启动\n${error}`,
            variant: 'danger'
          })
          throw error
        }
      case 'stay-service': {
        const message = '系统服务不可用，已保持服务模式。请启动或重新安装系统服务。'
        showServiceUnavailableNotification({
          title: '系统服务不可用',
          body: message,
          variant: 'danger'
        })
        throw new Error(message)
      }
    }
  }

  async function fallbackUnavailableServiceModes(
    reason: unknown,
    incidentGeneration: number
  ): Promise<void> {
    if (!isServiceUnavailableIncidentCurrent(incidentGeneration)) return

    const appConfig = await getAppConfig()
    const { sysProxy, corePermissionMode = 'elevated', autoSetDNSMode = 'none' } = appConfig
    const useServiceCore = corePermissionMode === 'service'
    const useServiceSysProxy = sysProxy?.settingMode === 'service'
    const useServiceDNS = autoSetDNSMode === 'service'

    if (!useServiceCore && !useServiceSysProxy && !useServiceDNS) {
      return
    }

    if (!isServiceUnavailableIncidentCurrent(incidentGeneration)) return

    await appendAppLog(`[Manager]: Service unavailable, fallback service modes, ${reason}\n`)

    if (useServiceCore) {
      clearStreams()
      stopEventHandlers()
      setMihomoLogSource('out')
    }

    if (useServiceSysProxy) {
      stopServiceSysproxyEventStream()
    }

    const configPatch = createServiceUnavailableFallbackPatch({
      corePermissionMode,
      sysProxy,
      autoSetDNSMode
    }) as Partial<AppConfig>
    const shouldPatchConfig = Object.keys(configPatch).length > 0

    if (shouldPatchConfig) {
      await patchAppConfig(configPatch)
      mainWindow?.webContents.send('appConfigUpdated')
      floatingWindow?.webContents.send('appConfigUpdated')
    }

    if (!isServiceUnavailableIncidentCurrent(incidentGeneration)) return

    try {
      if (useServiceCore) {
        const promises = await fallbackToElevatedCore(false, reason)
        await Promise.all(promises)
        mainWindow?.webContents.send('core-started')
      }
      if (!useServiceCore && shouldPatchConfig) {
        void showNotification({ title: '服务不可用，已切换到非服务模式' })
      }
    } finally {
      if (shouldPatchConfig) {
        mainWindow?.webContents.reload()
        floatingWindow?.webContents.reload()
      }
    }
  }

  return {
    pauseAutoResume,
    resumeAutoResume,
    beginStartup,
    endStartup,
    setManaged,
    isManaged,
    startEventStream,
    ensureEventHandler,
    stopEventHandlers,
    clearStreams,
    ensureStreamsStarted,
    fallbackToElevatedCore
  }

  function releaseEventHandler(): void {
    if (serviceCoreState.unsubscribeEvents) {
      serviceCoreState.unsubscribeEvents()
      serviceCoreState.unsubscribeEvents = null
    }
    if (serviceCoreState.unsubscribeEventStream) {
      serviceCoreState.unsubscribeEventStream()
      serviceCoreState.unsubscribeEventStream = null
    }
  }

  async function handleServiceCoreEvent(event: ServiceCoreEvent): Promise<void> {
    if (event.type === 'log') {
      options.notifyCoreLog(event)
      return
    }

    if (isDuplicateServiceCoreEvent(event)) {
      return
    }

    await appendAppLog(
      `[Manager]: Service core event: ${event.type}${event.pid ? `, pid: ${event.pid}` : ''}${event.error ? `, error: ${event.error}` : ''}\n`
    )

    mainWindow?.webContents.send('core-status-changed', event)

    switch (event.type) {
      case 'started':
        if (event.running) notifyCoreStarted('service', event.pid)
        serviceCoreState.autoResumePaused = false
        serviceCoreState.managed = true
        await getAxios(true).catch(() => {})
        mainWindow?.webContents.send('core-started', event)
        mainWindow?.webContents.send('groupsUpdated')
        mainWindow?.webContents.send('rulesUpdated')
        ipcMain.emit('updateTrayMenu')
        void ensureStreamsStarted().catch((error) => {
          appendAppLog(`[Manager]: start service core streams failed, ${error}\n`).catch(() => {})
        })
        break
      case 'takeover':
      case 'ready':
        if (event.running) notifyCoreStarted('service', event.pid)
        serviceCoreState.autoResumePaused = false
        serviceCoreState.managed = true
        await getAxios(true).catch(() => {})
        mainWindow?.webContents.send('core-started', event)
        mainWindow?.webContents.send('groupsUpdated')
        mainWindow?.webContents.send('rulesUpdated')
        ipcMain.emit('updateTrayMenu')
        scheduleStreamsRestart()
        break
      case 'exited':
      case 'failed':
      case 'restart_failed':
        if (event.type === 'exited') {
          notifyCoreStopped('service', event.old_pid ?? event.pid, 'exited')
        } else {
          emitWebhook(
            'lifecycle',
            'core.failed',
            { mode: 'service', reason: event.type },
            'failure'
          )
        }
        clearStreams()
        setMihomoLogSource('out')
        mainWindow?.webContents.send('core-stopped', event)
        if (event.type === 'failed' || event.type === 'restart_failed') {
          serviceCoreState.managed = false
        }
        if (event.type === 'restart_failed') {
          mainWindow?.webContents.reload()
        }
        break
      case 'stopped':
        notifyCoreStopped('service', event.old_pid ?? event.pid)
        serviceCoreState.autoResumePaused = true
        serviceCoreState.managed = false
        serviceCoreState.streamsActive = false
        mainWindow?.webContents.send('core-stopped', event)
        break
    }
  }

  async function handleServiceCoreEventStreamState(
    state: 'connected' | 'disconnected'
  ): Promise<void> {
    await appendAppLog(`[Manager]: Service core event stream ${state}\n`)
    if (state !== 'connected') {
      return
    }
    if (
      serviceCoreState.startupActive ||
      serviceCoreState.autoResumePaused ||
      serviceCoreState.reconnectResumePromise
    ) {
      return
    }

    serviceCoreState.reconnectResumePromise = resumeServiceCoreAfterReconnect()
    try {
      await serviceCoreState.reconnectResumePromise
    } finally {
      serviceCoreState.reconnectResumePromise = null
    }
  }

  async function resumeServiceCoreAfterReconnect(): Promise<void> {
    await delay(500)
    if (serviceCoreState.startupActive || serviceCoreState.autoResumePaused) {
      return
    }

    const { corePermissionMode = 'elevated' } = await getAppConfig()
    if (corePermissionMode !== 'service') {
      return
    }

    try {
      await getCoreStatus()
      return
    } catch (error) {
      if (isServiceConnectionError(error)) {
        return
      }
    }

    if (serviceCoreState.autoResumePaused) {
      return
    }

    await appendAppLog(`[Manager]: Service reconnected without running core, starting core\n`)
    const promises = await options.startCore()
    await Promise.all(promises)
    mainWindow?.webContents.send('core-started')
  }

  function isDuplicateServiceCoreEvent(event: ServiceCoreEvent): boolean {
    const key =
      event.seq !== undefined
        ? `seq:${event.seq}`
        : [event.type, event.time, event.pid ?? '', event.old_pid ?? '', event.error ?? ''].join(
            '|'
          )
    if (key === serviceCoreState.lastEventKey) {
      return true
    }
    serviceCoreState.lastEventKey = key
    return false
  }

  function scheduleStreamsRestart(): void {
    if (serviceCoreState.streamsRestartTimer) {
      clearTimeout(serviceCoreState.streamsRestartTimer)
    }

    serviceCoreState.streamsRestartTimer = setTimeout(() => {
      serviceCoreState.streamsRestartTimer = null
      restartStreams().catch((error) => {
        appendAppLog(`[Manager]: restart service core streams failed, ${error}\n`).catch(() => {})
      })
    }, 300)
  }

  async function restartStreams(): Promise<void> {
    clearStreams()
    await ensureStreamsStarted()
  }

  async function ensureStreamsStarted(): Promise<void> {
    clearStreamsRestartTimer()
    if (serviceCoreState.streamsActive) {
      return
    }
    if (serviceCoreState.streamsStarting) {
      return serviceCoreState.streamsStarting
    }

    serviceCoreState.streamsStarting = (async () => {
      await getAxios(true).catch(() => {})
      await startMihomoTraffic()
      await startMihomoConnections()
      await startMihomoLogs()
      await startMihomoMemory()
      setMihomoLogSource('ws')
      options.resetDirectCoreRetry()
      serviceCoreState.streamsActive = true
    })()

    try {
      await serviceCoreState.streamsStarting
    } finally {
      serviceCoreState.streamsStarting = null
    }
  }

  function clearStreamsRestartTimer(): void {
    if (serviceCoreState.streamsRestartTimer) {
      clearTimeout(serviceCoreState.streamsRestartTimer)
      serviceCoreState.streamsRestartTimer = null
    }
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}
