export type ServiceUnavailableCoreAction = 'start-direct' | 'relaunch-elevated' | 'stay-service'
export type CoreApiMode = 'direct' | 'service'
export type CoreApiModeOverride = 'direct' | null
export type CorePermissionMode = 'elevated' | 'service' | undefined

interface ServiceProxyFallbackConfig {
  settingMode?: string
  guard?: boolean
  guardNotify?: boolean
}

interface ServiceUnavailableFallbackPatchOptions {
  corePermissionMode?: CorePermissionMode
  sysProxy?: ServiceProxyFallbackConfig
  autoSetDNSMode?: string
}

interface ServiceUnavailableFallbackPatch {
  sysProxy?: ServiceProxyFallbackConfig
  autoSetDNSMode?: 'exec'
}

interface ServiceUnavailableCoreActionOptions {
  isAdmin: boolean
  elevateTaskExists: boolean
}

export function serviceUnavailableCoreAction({
  isAdmin,
  elevateTaskExists
}: ServiceUnavailableCoreActionOptions): ServiceUnavailableCoreAction {
  if (isAdmin) {
    return 'start-direct'
  }
  if (elevateTaskExists) {
    return 'relaunch-elevated'
  }
  return 'stay-service'
}

export function resolveCoreApiMode(
  corePermissionMode: CorePermissionMode,
  runtimeOverride: CoreApiModeOverride
): CoreApiMode {
  if (runtimeOverride) {
    return runtimeOverride
  }
  return corePermissionMode === 'service' ? 'service' : 'direct'
}

export function createServiceUnavailableFallbackPatch({
  sysProxy,
  autoSetDNSMode
}: ServiceUnavailableFallbackPatchOptions): ServiceUnavailableFallbackPatch {
  return {
    ...(sysProxy?.settingMode === 'service'
      ? {
          sysProxy: {
            ...sysProxy,
            settingMode: 'exec',
            guard: false,
            guardNotify: false
          }
        }
      : {}),
    ...(autoSetDNSMode === 'service' ? { autoSetDNSMode: 'exec' as const } : {})
  }
}
