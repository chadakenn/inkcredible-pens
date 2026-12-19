import assert from 'node:assert/strict'
import { FLAT_SHIPPING_CENTS, FREE_SHIPPING_THRESHOLD_CENTS, shippingCentsForLines } from '../server/pricing.mjs'
const line = (amount, custom) => ({ unitAmountCents: amount, quantity: 1, catalogId: null, custom })
assert.equal(FREE_SHIPPING_THRESHOLD_CENTS, 10000)
assert.equal(shippingCentsForLines([line(9999, { type: 'logo' })]), FLAT_SHIPPING_CENTS)
assert.equal(shippingCentsForLines([line(10000, { type: 'logo' })]), 0)
assert.equal(shippingCentsForLines([line(12000, { type: 'photo-freshie' })]), FLAT_SHIPPING_CENTS)
assert.equal(shippingCentsForLines([line(10000, { type: 'logo' }), line(12000, { type: 'photo-freshie' })]), FLAT_SHIPPING_CENTS)
assert.equal(shippingCentsForLines([line(3500, { type: 'canvas', canvasSizeId: '12x16' })]), 1500)
assert.equal(shippingCentsForLines([line(6500, { type: 'canvas', canvasSizeId: '16x20' })]), 2000)
assert.equal(shippingCentsForLines([line(8500, { type: 'canvas', canvasSizeId: '20x32' })]), 3000)
assert.equal(shippingCentsForLines([line(8000, { type: 'banner' })]), 3000)
assert.equal(shippingCentsForLines([line(8000, { type: 'banner' }), line(1400, { type: 'photo-freshie' })]), 3800)
console.log('shipping boundary regression test passed')
