import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { ServiceAvailabilityIncident } from './availability-incident'

describe('service availability incident', () => {
  it('coalesces repeated failures until the service recovers', () => {
    const incident = new ServiceAvailabilityIncident()
    const generation = incident.begin()

    assert.equal(typeof generation, 'number')
    assert.equal(incident.begin(), null)
    assert.equal(incident.isActive(), true)
    assert.equal(incident.isCurrent(generation!), true)

    assert.equal(incident.clear(), true)
    assert.equal(incident.isActive(), false)
    assert.equal(incident.isCurrent(generation!), false)
    assert.equal(typeof incident.begin(), 'number')
  })

  it('invalidates stale asynchronous work even without an active incident', () => {
    const incident = new ServiceAvailabilityIncident()
    const generation = incident.begin()!
    incident.clear()

    assert.equal(incident.clear(), false)
    assert.equal(incident.isCurrent(generation), false)
  })
})
