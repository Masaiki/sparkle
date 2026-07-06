export type ServiceStatusState =
  | 'running'
  | 'stopped'
  | 'not-installed'
  | 'paused'
  | 'unknown'
  | 'need-init'

interface ServiceLogEntry {
  msg?: string
  message?: string
  error?: string
  status?: {
    state?: string
    error?: string
  }
}

export function parseServiceLog(output: string): ServiceLogEntry | null {
  let last: ServiceLogEntry | null = null
  let lines: string[] = []
  let depth = 0

  for (const line of output.split(/\r?\n/)) {
    if (line.trim() === '{') {
      lines = [line]
      depth = 1
      continue
    }
    if (lines.length === 0) continue

    lines.push(line)
    depth += countJsonBraces(line)
    if (depth > 0) continue

    try {
      last = JSON.parse(lines.join('\n')) as ServiceLogEntry
    } catch {
      // ignore non-service JSON fragments from command wrappers
    }
    lines = []
    depth = 0
  }

  return last
}

function countJsonBraces(line: string): number {
  let depth = 0
  let inString = false
  let escaped = false

  for (const char of line) {
    if (escaped) {
      escaped = false
      continue
    }
    if (char === '\\') {
      escaped = true
      continue
    }
    if (char === '"') {
      inString = !inString
      continue
    }
    if (inString) continue

    if (char === '{') depth++
    if (char === '}') depth--
  }

  return depth
}

export function serviceCommandOutput(value: unknown): string {
  if (typeof value === 'object' && value) {
    const output = value as { stdout?: unknown; stderr?: unknown }
    if (output.stdout != null || output.stderr != null) {
      return [String(output.stdout ?? ''), String(output.stderr ?? '')].join('\n')
    }
  }
  return value instanceof Error ? value.message : String(value)
}

export function serviceCommandErrorMessage(error: unknown): string {
  const entry = parseServiceLog(serviceCommandOutput(error))
  const message = entry?.msg ?? entry?.message
  const detail = entry?.status?.error ?? entry?.error
  if (message && detail && message !== detail) {
    return `${message}：${detail}`
  }
  return detail || message || (error instanceof Error ? error.message : String(error))
}

export function serviceCommandReportedNotInstalled(error: unknown): boolean {
  return parseServiceLog(serviceCommandOutput(error))?.status?.state === 'not-installed'
}

export function shouldProbeServiceApiAfterStatusCommandFailure(error: unknown): boolean {
  return !serviceCommandReportedNotInstalled(error)
}

export function parseWindowsServiceQueryStatus(output: string): ServiceStatusState {
  const normalized = output.toLowerCase()
  if (
    normalized.includes('failed 1060') ||
    normalized.includes('does not exist as an installed service') ||
    normalized.includes('the specified service does not exist')
  ) {
    return 'not-installed'
  }

  const stateMatch = output.match(/STATE\s*:\s*\d+\s+([A-Z_]+)/i)
  const state = stateMatch?.[1]?.toUpperCase()

  switch (state) {
    case 'RUNNING':
      return 'running'
    case 'STOPPED':
    case 'STOP_PENDING':
      return 'stopped'
    case 'PAUSED':
    case 'PAUSE_PENDING':
      return 'paused'
    default:
      return 'unknown'
  }
}
