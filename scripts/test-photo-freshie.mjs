import assert from 'node:assert/strict'
import { priceCartLine } from '../server/pricing.mjs'

const line = priceCartLine({
  productId: 'custom-photo-freshie-test',
  quantity: 2,
  config: { type: 'photo-freshie', freshieScent: 'Black Ice', artworkId: 'test.png' },
})
assert.equal(line.unitAmountCents, 1400)
assert.equal(line.custom.selectedOptions['Photo style'], 'Original photo')
for (const style of ['Vice City inspired', 'Classic black & white', 'Cartoon Me', 'Watercolor', 'Comic book', 'Memorial tribute']) {
  const edited = priceCartLine({ productId: 'custom-photo-freshie-test', quantity: 2, config: { type: 'photo-freshie', freshieScent: 'Black Ice', artworkId: 'test.png', selectedOptions: { 'Photo style': style } } })
  assert.equal(edited.unitAmountCents, 1800)
  assert.equal(edited.custom.selectedOptions['Photo style'], style)
  assert.equal(edited.quantity, 2)
}
assert.throws(() => priceCartLine({ productId: 'custom-photo-freshie-test', quantity: 1, config: { type: 'photo-freshie', freshieScent: 'Black Ice', selectedOptions: { 'Photo style': 'fake' } } }), /invalid_photo_style/)
assert.equal(line.quantity, 2)
assert.equal(line.custom.type, 'photo-freshie')
assert.equal(line.custom.freshieScent, 'Black Ice')
assert.throws(
  () => priceCartLine({ productId: 'custom-photo-freshie-test', quantity: 1, config: { type: 'photo-freshie' } }),
  /missing_freshie_scent/,
)
console.log('custom photo freshie pricing regression test passed')
