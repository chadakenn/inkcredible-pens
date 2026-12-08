import assert from 'node:assert/strict'
import {applyBundles,validateBundles} from '../server/bundle-specials.mjs'
const rule=(category,quantity,priceCents)=>({category,quantity,priceCents,enabled:true})
const line=(quantity,price=300,category='Stickers',id='a')=>({quantity,unitAmountCents:price,catalogId:id,productId:id,bundleCategory:category})
const sticker=rule('Stickers',6,1500),pen=rule('Pens',3,1500)
const total=x=>x.lines.reduce((s,l)=>s+l.quantity*l.unitAmountCents,0)
for(const [qty,expected] of [[1,300],[5,1500],[6,1500],[7,1800],[11,3000],[12,3000],[13,3300]]){
  const result=applyBundles([line(qty)],[sticker])
  assert.equal(total(result),expected)
  assert.equal(result.lines.reduce((s,l)=>s+l.quantity,0),qty)
}
assert.equal(total(applyBundles([line(2,600,'Pens')],[pen])),1200)
assert.equal(total(applyBundles([line(2,600,'Pens'),line(2,300),line(4,300,'Stickers','b'),line(2,750,'Pens','c')],[sticker,pen])),3600)
assert.equal(total(applyBundles([line(6,200)],[sticker])),1200)
assert.equal(total(applyBundles([line(6,300,'Stickers','a')],[{...sticker,enabled:false}])),1800)
assert.equal(total(applyBundles([{...line(6),custom:{type:'logo'}}],[sticker])),1800)
assert.throws(()=>validateBundles([sticker,sticker]))
assert.throws(()=>validateBundles([rule('Stickers',1,1500)]))
assert.throws(()=>validateBundles([rule('Stickers',6,-1)]))
for(let i=1;i<=99;i++){
  const lines=[line(i,499),line(9,101,'Stickers','b'),line(7,775,'Pens','c')]
  const original=lines.reduce((s,l)=>s+l.quantity*l.unitAmountCents,0)
  const result=applyBundles(lines,[sticker,pen])
  assert.equal(total(result),original-result.discountCents)
  for(const l of lines)assert.equal(result.lines.filter(x=>x.catalogId===l.catalogId).reduce((s,x)=>s+x.quantity,0),l.quantity)
  assert.ok(result.lines.every(l=>Number.isInteger(l.unitAmountCents)&&l.unitAmountCents>=0))
}
console.log('Complete-bundle pricing and quantity conservation passed')
