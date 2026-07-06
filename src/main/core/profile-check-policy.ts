export type CorePermissionMode = 'elevated' | 'service' | undefined

export function shouldCheckProfileInApp(
  corePermissionMode: CorePermissionMode,
  detached: boolean
): boolean {
  return corePermissionMode !== 'service' || detached
}
