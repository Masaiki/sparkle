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

interface ServiceRemovalPatch extends ServiceUnavailableFallbackPatch {
  corePermissionMode?: 'elevated'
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

export function createServiceRemovalPatch(
  options: ServiceUnavailableFallbackPatchOptions
): ServiceRemovalPatch {
  return {
    ...createServiceUnavailableFallbackPatch(options),
    ...(options.corePermissionMode === 'service' ? { corePermissionMode: 'elevated' as const } : {})
  }
}

export function usesServiceModes(options: ServiceUnavailableFallbackPatchOptions): boolean {
  return (
    options.corePermissionMode === 'service' ||
    options.sysProxy?.settingMode === 'service' ||
    options.autoSetDNSMode === 'service'
  )
}
