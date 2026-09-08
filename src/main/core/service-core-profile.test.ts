import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { createServiceCoreLaunchProfile } from './service-core-profile'

describe('service core launch profile', () => {
  it('includes the core signature path for service-side verification', () => {
    assert.deepEqual(
      createServiceCoreLaunchProfile({
        corePath: 'D:\\Tools\\Sparkle\\resources\\sidecar\\mihomo.exe',
        args: ['-d', 'D:\\Tools\\Sparkle\\data\\work'],
        mode: 'sandbox',
        safePaths: ['D:\\Tools\\Sparkle\\data'],
        env: { SAFE_PATHS: 'D:\\Tools\\Sparkle\\data' },
        priority: 'PRIORITY_NORMAL',
        logPath: 'D:\\Tools\\Sparkle\\data\\logs\\core.log',
        saveLogs: true,
        maxLogFileSizeMB: 20
      }),
      {
        core_path: 'D:\\Tools\\Sparkle\\resources\\sidecar\\mihomo.exe',
        core_sig_path: 'D:\\Tools\\Sparkle\\resources\\sidecar\\mihomo.exe.sig',
        args: ['-d', 'D:\\Tools\\Sparkle\\data\\work'],
        mode: 'sandbox',
        safe_paths: ['D:\\Tools\\Sparkle\\data'],
        env: { SAFE_PATHS: 'D:\\Tools\\Sparkle\\data' },
        mihomo_cpu_priority: 'PRIORITY_NORMAL',
        log_path: 'D:\\Tools\\Sparkle\\data\\logs\\core.log',
        save_logs: true,
        max_log_file_size_mb: 20
      }
    )
  })
})
