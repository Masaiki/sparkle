export const serviceMaintenanceCommandArg = '--service-maintenance'
export const serviceMaintenanceOperationArg = '--service-maintenance-operation'
export const serviceMaintenanceSidArg = '--service-maintenance-sid'
export const serviceMaintenancePublicKeyArg = '--service-maintenance-public-key'

export type WindowsServiceMaintenanceAction = 'install' | 'update' | 'uninstall'

export interface WindowsServiceMaintenanceRequest {
  action: WindowsServiceMaintenanceAction
  operationId: string
  authorizedSid?: string
  publicKey?: string
}

const operationIdPattern = /^[a-f0-9]{32}$/
const sidPattern = /^S-\d(?:-\d+)+$/i

function singleArgValue(argv: string[], name: string): string | undefined {
  const indexes = argv.flatMap((value, index) => (value === name ? [index] : []))
  if (indexes.length === 0) return undefined
  if (indexes.length !== 1 || indexes[0] + 1 >= argv.length) {
    throw new Error(`${name} 参数无效`)
  }
  return argv[indexes[0] + 1]
}

export function isServiceMaintenanceCommand(argv: string[]): boolean {
  return argv.includes(serviceMaintenanceCommandArg)
}

export function parseServiceMaintenanceRequest(
  argv: string[]
): WindowsServiceMaintenanceRequest | null {
  if (!isServiceMaintenanceCommand(argv)) return null

  const markerIndex = argv.indexOf(serviceMaintenanceCommandArg)
  const operationId = argv[markerIndex + 1]
  const values = argv.slice(markerIndex + 2)
  if (!operationId || values.length === 0 || values.length % 2 !== 0) {
    throw new Error('服务维护参数无效')
  }

  const allowed = new Set([
    serviceMaintenanceOperationArg,
    serviceMaintenanceSidArg,
    serviceMaintenancePublicKeyArg
  ])
  for (let index = 0; index < values.length; index += 2) {
    if (!allowed.has(values[index])) {
      throw new Error(`不支持的服务维护参数：${values[index]}`)
    }
  }

  const action = singleArgValue(values, serviceMaintenanceOperationArg)
  if (!['install', 'update', 'uninstall'].includes(action || '')) {
    throw new Error('不支持的服务维护操作')
  }
  if (!operationIdPattern.test(operationId)) {
    throw new Error('服务维护 operation ID 无效')
  }

  const authorizedSid = singleArgValue(values, serviceMaintenanceSidArg)
  const publicKey = singleArgValue(values, serviceMaintenancePublicKeyArg)
  if (action === 'uninstall') {
    if (authorizedSid !== undefined || publicKey !== undefined) {
      throw new Error('卸载操作不接受认证参数')
    }
    return { action, operationId }
  } else {
    if (!authorizedSid || !sidPattern.test(authorizedSid)) {
      throw new Error('服务维护 SID 无效')
    }
    if (!publicKey || !isEd25519SpkiPublicKey(publicKey)) {
      throw new Error('服务维护公钥无效')
    }
  }

  return {
    action: action as WindowsServiceMaintenanceAction,
    operationId,
    authorizedSid,
    publicKey
  }
}

function isEd25519SpkiPublicKey(value: string): boolean {
  try {
    const der = Buffer.from(value, 'base64')
    return der.length === 44 && der.subarray(0, 12).toString('hex') === '302a300506032b6570032100'
  } catch {
    return false
  }
}

export function createServiceMaintenanceArgs(request: WindowsServiceMaintenanceRequest): string[] {
  const args = [
    serviceMaintenanceCommandArg,
    request.operationId,
    serviceMaintenanceOperationArg,
    request.action
  ]
  if (request.action !== 'uninstall') {
    args.push(
      serviceMaintenanceSidArg,
      request.authorizedSid || '',
      serviceMaintenancePublicKeyArg,
      request.publicKey || ''
    )
  }
  return args
}

export function isValidServiceMaintenanceOperationId(value: string): boolean {
  return operationIdPattern.test(value)
}
