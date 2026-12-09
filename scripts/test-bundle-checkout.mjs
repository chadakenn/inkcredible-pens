import assert from 'node:assert/strict'
import {priceCart} from '../server/pricing.mjs'
import {stripeCartLineItems,matchesExpectedTotal} from '../server/checkout-pricing.mjs'
import {assertCartWithinLimits} from '../server/security.mjs'
const rules=[{category:'Stickers',enabled:true,quantity:6,priceCents:1500},{category:'Pens',enabled:true,quantity:3,priceCents:1500}]
const stickerA='UCPMHNTY6FGVMKKHN3S4G73O',stickerB='TPISPRNHWHCFNTZZPEZ76EBZ',pen='SMAPM52GTWVEQORG4S77UXPQ'
const row=(productId,quantity)=>({productId,quantity,price:0.01})
function check(rows,pickup,subtotal,shipping,discount){
  assertCartWithinLimits(rows)
  const priced=priceCart(rows,pickup,rules)
  assert.equal(priced.subtotalCents,subtotal)
  assert.equal(priced.shippingCents,shipping)
  assert.equal(priced.discountCents,discount)
  const stripe=stripeCartLineItems(priced,'mock-checkout')
  assert.equal(stripe.reduce((s,l)=>s+l.quantity*l.price_data.unit_amount,0)+shipping,priced.totalCents)
  assert.equal(stripe.reduce((s,l)=>s+l.quantity,0),rows.reduce((s,l)=>s+l.quantity,0))
  assert.equal(matchesExpectedTotal(priced.totalCents,priced),true)
  assert.equal(matchesExpectedTotal(priced.totalCents-1,priced),false)
  assert.equal(matchesExpectedTotal(String(priced.totalCents),priced),false)
  assert.throws(()=>stripeCartLineItems({...priced,totalCents:priced.totalCents+1},'mock'))
  return priced
}
check([row(stickerA,1)],true,300,0,0)
check([row(stickerA,3),row(stickerB,4)],false,1800,800,300)
check([row(stickerA,12),row(pen,4)],true,5100,0,900)
check([row(stickerA,36)],false,9000,0,1800)
check([row(stickerA,6),row(pen,3)],false,3000,1600,600)
assert.equal(priceCart([row(stickerA,6)],true,[]).subtotalCents,1800)
console.log('Catalog to Stripe payload totals, pickup, shipping and stale quote checks passed (no live Stripe request)')
