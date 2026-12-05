import crypto from 'crypto'
import { execWithElevation } from '../utils/elevation'
import { exePath } from '../utils/dirs'
import { getCurrentUserSid } from '@uruhalushia/sparkle-native'
import {
  createServiceMaintenanceArgs,
  type WindowsServiceMaintenanceAction
} from './maintenance-command'
import { readServiceMaintenanceResult, serviceMaintenanceResultPath } from './maintenance-runner'
import { rm } from 'fs/promises'

export interface RunWindowsServiceMaintenanceOptions {
  publicKey?: string
  runElevated?: typeof execWithElevation
}

export async function runWindowsServiceMaintenance(
  action: WindowsServiceMaintenanceAction,
  options: RunWindowsServiceMaintenanceOptions = {}
): Promise<void> {
  if (process.platform !== 'win32') {
    throw new Error('Windows 服务维护只能在 Windows 上运行')
  }

  const operationId = crypto.randomBytes(16).toString('hex')
  const request = {
    action,
    operationId,
    ...(action === 'uninstall'
      ? {}
      : {
          authorizedSid: getCurrentUserSid(),
          publicKey: options.publicKey
        })
  }
  const resultPath = serviceMaintenanceResultPath(operationId)

  try {
    await (options.runElevated || execWithElevation)(
      exePath(),
      createServiceMaintenanceArgs(request)
    )
    const result = readServiceMaintenanceResult(operationId)
    if (!result) {
      throw new Error('服务维护 helper 未返回结果')
    }
    if (!result.success) {
      const rollback = result.rollbackError ? `；回滚失败：${result.rollbackError}` : ''
      throw new Error(
        `服务维护在 ${result.stage} 阶段失败：${result.error || '未知错误'}${rollback}`
      )
    }
  } finally {
    await rm(resultPath, { force: true }).catch(() => {})
  }
}
