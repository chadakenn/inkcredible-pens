import assert from 'node:assert/strict'
import { applySpecials } from '../server/specials-pricing.mjs'
const sticker = {id:'s', name:'Sticker deal', category:'Stickers', quantity:6, bundleCents:1500, repeat:true, enabled:true}
const pen = {id:'p', name:'Pen deal', category:'Pens', quantity:3, bundleCents:1500, repeat:true, enabled:true}
const line = (quantity,unitAmountCents=300,category='Stickers',catalogId='a') => ({quantity,unitAmountCents,category,catalogId})
const total = result => result.lines.reduce((sum,l) => sum+l.quantity*l.unitAmountCents,0)
for (const [qty,cents] of [[1,300],[3,900],[5,1500],[6,1500],[7,1800],[11,3000],[12,3000]]) {
  const result = applySpecials([line(qty)],[sticker])
  assert.equal(total(result),cents)
  assert.equal(result.lines.reduce((s,l)=>s+l.quantity,0),qty)
}
for (const [qty,cents] of [[1,600],[2,1200],[3,1500],[4,2100],[6,3000]]) {
  assert.equal(total(applySpecials([line(qty,600,'Pens')],[pen])),cents)
}
assert.equal(total(applySpecials([line(3),line(3,300,'Stickers','b'),line(3,600,'Pens','p')],[sticker,pen])),3000)
assert.equal(total(applySpecials([line(6,200)],[sticker])),1200)
assert.equal(total(applySpecials([line(6,300,'Stickers',null)],[sticker])),1800)
assert.equal(total(applySpecials([line(6)],[{...sticker,enabled:false}])),1800)
assert.equal(total(applySpecials([line(6)],[{...sticker,endsAt:'2020-01-01T00:00:00Z'}])),1800)
assert.equal(total(applySpecials([line(12)],[{...sticker,repeat:false}])),3300)
assert.equal(total(applySpecials([line(6)],[{...sticker,bundleCents:1499}])),1499)
console.log('Specials pricing tests passed')
