import type { AxiosRequestConfig } from 'axios'

export const defaultServiceApiTimeoutMs = 15000
export const coreStartupServiceApiTimeoutMs = 45000

export function serviceCoreStartupRequestConfig(): AxiosRequestConfig {
  return {
    timeout: coreStartupServiceApiTimeoutMs
  }
}
