import test from 'node:test'
import assert from 'node:assert/strict'
import { createProfileCheckErrorMessage } from './profile-check-error'

test('includes stderr when mihomo profile check fails without stdout error lines', () => {
  const message = createProfileCheckErrorMessage({
    stdout: '',
    stderr: 'Access is denied.'
  })

  assert.equal(message, 'Profile Check Failed:\nAccess is denied.')
})

test('extracts mihomo level error lines from stdout and stderr', () => {
  const message = createProfileCheckErrorMessage({
    stdout: 'time=now level=info msg="ok"\ntime=now level=error msg="mixed-port bind failed"',
    stderr: 'time=now level=error msg="dns failed"'
  })

  assert.equal(message, 'Profile Check Failed:\nmsg="mixed-port bind failed"\nmsg="dns failed"')
})

test('falls back to process error message when output is empty', () => {
  const message = createProfileCheckErrorMessage({
    stdout: '',
    stderr: '',
    fallback: 'spawn EACCES'
  })

  assert.equal(message, 'Profile Check Failed:\nspawn EACCES')
})
