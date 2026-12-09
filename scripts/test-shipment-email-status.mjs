import assert from 'node:assert/strict'
import { shipmentEmailStatus } from '../server/shipment-email-status.mjs'
const order = { id: 'test', status: 'shipped', trackingNumber: '123456789', paid: true, stripeSessionId: 'cs_test' }
const state = shipment => ({ orders: { test: { shipment } } })
assert.deepEqual(shipmentEmailStatus(order, state({ sentAt: '2026-12-09T00:00:00Z', emailId: 'private', lastError: 'private' }), true), { status: 'sent', sentAt: '2026-12-09T00:00:00Z' })
assert.deepEqual(shipmentEmailStatus(order, state({ skippedAt: 'date', reason: 'private' }), true), { status: 'skipped' })
assert.deepEqual(shipmentEmailStatus(order, state({ nextAttemptAt: 'date', lastError: 'private' }), true), { status: 'retrying' })
assert.deepEqual(shipmentEmailStatus(order, null, true), { status: 'pending' })
assert.deepEqual(shipmentEmailStatus(order, undefined, true), { status: 'unavailable' })
assert.deepEqual(shipmentEmailStatus(order, null, false), { status: 'disabled' })
assert.deepEqual(shipmentEmailStatus({ ...order, paid: false }, null, true), { status: 'not_eligible' })
assert.deepEqual(shipmentEmailStatus({ ...order, status: 'new' }, null, true), { status: 'not_eligible' })
assert.deepEqual(shipmentEmailStatus({ ...order, trackingNumber: '' }, null, true), { status: 'not_eligible' })
assert.deepEqual(shipmentEmailStatus({ ...order, id: 'constructor' }, { orders: {} }, true), { status: 'pending' })
console.log('Shipment email status tests passed (no messages sent)')
