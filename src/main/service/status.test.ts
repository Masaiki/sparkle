import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  parseWindowsServiceQueryStatus,
  serviceCommandReportedNotInstalled,
  shouldProbeServiceApiAfterStatusCommandFailure
} from './status'

describe('service status command handling', () => {
  it('continues with API probing when status command is denied for a normal user', () => {
    const errorOutput = `{
  "status": {
    "action": "status",
    "error": "Access is denied.",
    "success": false
  }
}`
    const error = Object.assign(new Error('status failed'), {
      stdout: '',
      stderr: errorOutput
    })

    assert.equal(serviceCommandReportedNotInstalled(error), false)
    assert.equal(shouldProbeServiceApiAfterStatusCommandFailure(error), true)
  })

  it('does not continue with API probing when service command reports not installed', () => {
    const errorOutput = `{
  "status": {
    "action": "status",
    "error": "the service is not installed",
    "state": "not-installed",
    "success": false
  }
}`
    const error = Object.assign(new Error('status failed'), {
      stdout: errorOutput,
      stderr: ''
    })

    assert.equal(serviceCommandReportedNotInstalled(error), true)
    assert.equal(shouldProbeServiceApiAfterStatusCommandFailure(error), false)
  })
})

describe('Windows SCM service status parsing', () => {
  it('parses running service state', () => {
    const output = `
SERVICE_NAME: SparkleService
        TYPE               : 10  WIN32_OWN_PROCESS
        STATE              : 4  RUNNING
                                (STOPPABLE, NOT_PAUSABLE, ACCEPTS_SHUTDOWN)
`

    assert.equal(parseWindowsServiceQueryStatus(output), 'running')
  })

  it('parses stopped service state', () => {
    const output = `
SERVICE_NAME: SparkleService
        TYPE               : 10  WIN32_OWN_PROCESS
        STATE              : 1  STOPPED
`

    assert.equal(parseWindowsServiceQueryStatus(output), 'stopped')
  })

  it('parses missing service state from sc error output', () => {
    const output = `
[SC] OpenService FAILED 1060:

The specified service does not exist as an installed service.
`

    assert.equal(parseWindowsServiceQueryStatus(output), 'not-installed')
  })
})
