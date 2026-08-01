import test from 'node:test'
import assert from 'node:assert/strict'
import { shouldCheckProfileInApp } from './profile-check-policy'

test('skips local profile check when service mode owns core startup', () => {
  assert.equal(shouldCheckProfileInApp('service', false), false)
})

test('keeps local profile check for direct detached startup', () => {
  assert.equal(shouldCheckProfileInApp('service', true), true)
})

test('keeps local profile check for elevated mode', () => {
  assert.equal(shouldCheckProfileInApp('elevated', false), true)
})
