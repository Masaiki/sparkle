import type { ServiceCoreLaunchProfile } from '../service/api'
import { coreSignaturePathForCorePath } from './core-signature'

interface CreateServiceCoreLaunchProfileOptions {
  corePath: string
  args: string[]
  mode: ServiceCoreLaunchProfile['mode']
  safePaths: string[]
  cpuAffinity?: number[]
  skipHardening?: boolean
  env: Record<string, string | undefined>
  priority: ServiceCoreLaunchProfile['mihomo_cpu_priority']
  logPath: string
  saveLogs: boolean
  maxLogFileSizeMB: number
}

export function createServiceCoreLaunchProfile(
  options: CreateServiceCoreLaunchProfileOptions
): ServiceCoreLaunchProfile {
  return {
    core_path: options.corePath,
    core_sig_path: coreSignaturePathForCorePath(options.corePath),
    args: options.args,
    mode: options.mode,
    safe_paths: options.safePaths,
    ...(options.cpuAffinity !== undefined && { cpu_affinity: options.cpuAffinity }),
    ...(options.skipHardening !== undefined && { skip_hardening: options.skipHardening }),
    env: options.env,
    mihomo_cpu_priority: options.priority,
    log_path: options.logPath,
    save_logs: options.saveLogs,
    max_log_file_size_mb: options.maxLogFileSizeMB
  }
}
