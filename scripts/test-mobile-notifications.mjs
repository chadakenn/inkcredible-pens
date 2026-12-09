import assert from 'node:assert/strict'
import {eligibleOrders,pushPayload,validDevice} from '../server/mobile-notifications.mjs'
const order={id:'private-order-id',paid:true,createdAt:'2026-01-02T00:00:00Z',customer:{name:'Private',email:'private@example.com'},total:25}
assert.deepEqual(eligibleOrders([order],Date.parse('2026-01-01'),[]),[order])
assert.deepEqual(eligibleOrders([order],Date.parse('2026-01-03'),[]),[])
assert.deepEqual(eligibleOrders([order],0,[order.id]),[])
assert.deepEqual(eligibleOrders([{...order,paid:false}],0,[]),[])
assert.deepEqual(eligibleOrders([{...order,archivedAt:'2026-01-03'}],0,[]),[])
const payload=pushPayload('token',order.id)
assert.equal(payload.message.data.type,'new_paid_order')
assert.ok(!JSON.stringify(payload).includes(order.id))
assert.ok(!JSON.stringify(payload).includes('private@example.com'))
assert.ok(validDevice('12345678-1234-1234-1234-123456789abc','a'.repeat(100)))
assert.ok(!validDevice('bad','a'.repeat(100)))
console.log('Paid-order push eligibility, deduplication and minimal payload tests passed')
