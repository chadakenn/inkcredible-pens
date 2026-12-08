// All prices in integer cents. Only ordinary catalog pens/stickers are eligible.
export const BUNDLE_CATEGORIES=['Pens','Stickers']
export function validateBundles(input) {
  if(!Array.isArray(input)||input.length>2)throw new Error('invalid_bundles')
  const seen=new Set()
  return input.map(rule=>{
    if(!rule||!BUNDLE_CATEGORIES.includes(rule.category)||seen.has(rule.category)||typeof rule.enabled!=='boolean'||!Number.isInteger(rule.quantity)||rule.quantity<2||rule.quantity>30||!Number.isInteger(rule.priceCents)||rule.priceCents<1||rule.priceCents>1000000)throw new Error('invalid_bundle')
    seen.add(rule.category)
    return {category:rule.category,enabled:rule.enabled,quantity:rule.quantity,priceCents:rule.priceCents}
  })
}
export function applyBundles(lines,rules) {
  const counts=lines.map(()=>0), discounts=lines.map(()=>0), applied=[]
  for(const rule of validateBundles(rules)) {
    if(!rule.enabled)continue
    const eligible=lines.map((line,index)=>({line,index})).filter(({line})=>line.bundleCategory===rule.category&&line.catalogId&&!line.custom?.type)
      .sort((a,b)=>b.line.unitAmountCents-a.line.unitAmountCents||a.index-b.index)
    // Most expensive eligible units first; do not increase the price of a bundle.
    const units=eligible.flatMap(({line,index})=>Array.from({length:line.quantity},()=>({index,price:line.unitAmountCents})))
    let bundles=0,totalDiscount=0
    for(let i=0;i+rule.quantity<=units.length;i+=rule.quantity) {
      const group=units.slice(i,i+rule.quantity)
      const original=group.reduce((sum,u)=>sum+u.price,0)
      if(original<=rule.priceCents)break
      const discount=original-rule.priceCents
      let allocated=0
      group.forEach((u,j)=>{
        const share=j===group.length-1?discount-allocated:Math.floor(discount*u.price/original)
        // Last-unit rounding may exceed its price by a few cents for extremely cheap items.
        const safeShare=Math.min(u.price,share)
        counts[u.index]++;discounts[u.index]+=safeShare;allocated+=safeShare
      })
      // Allocate any rounding remainder to units that still have capacity.
      let remainder=discount-allocated
      if(remainder>0)for(const u of group){
        const capacity=counts[u.index]*lines[u.index].unitAmountCents-discounts[u.index]
        const extra=Math.min(capacity,remainder)
        discounts[u.index]+=extra;remainder-=extra
        if(!remainder)break
      }
      if(remainder)throw new Error('bundle_rounding_failed')
      bundles++;totalDiscount+=discount
    }
    if(bundles)applied.push({category:rule.category,bundles,quantity:rule.quantity,priceCents:rule.priceCents,discountCents:totalDiscount})
  }
  const priced=lines.flatMap((line,i)=>{
    const {bundleCategory:_,...base}=line
    if(!counts[i])return [base]
    const out=[]
    const add=(quantity,unitAmountCents)=>{if(quantity>0)out.push({...base,quantity,unitAmountCents,amountCents:unitAmountCents})}
    add(line.quantity-counts[i],line.unitAmountCents)
    const net=counts[i]*line.unitAmountCents-discounts[i]
    const low=Math.floor(net/counts[i]),extra=net%counts[i]
    add(counts[i]-extra,low);add(extra,low+1)
    return out
  })
  return {lines:priced,discountCents:discounts.reduce((a,b)=>a+b,0),applied}
}
