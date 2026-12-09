// Payment payload and pending-order totals must agree before contacting Stripe.
export function stripeCartLineItems(priced,checkoutId) {
  if(!Array.isArray(priced.lines)||!priced.lines.length||priced.lines.length>100)throw new Error('invalid_payment_lines')
  let subtotal=0
  const items=priced.lines.map(line=>{
    if(!Number.isSafeInteger(line.quantity)||line.quantity<1||!Number.isSafeInteger(line.unitAmountCents)||line.unitAmountCents<0)throw new Error('invalid_payment_line')
    subtotal+=line.quantity*line.unitAmountCents
    return {quantity:line.quantity,price_data:{currency:'usd',unit_amount:line.unitAmountCents,product_data:{name:line.description?`${line.name} (${line.description})`:line.name,metadata:{productId:String(line.productId||''),checkoutId}}}}
  })
  if(!Number.isSafeInteger(priced.shippingCents)||priced.shippingCents<0||subtotal!==priced.subtotalCents||subtotal+priced.shippingCents!==priced.totalCents)throw new Error('payment_total_mismatch')
  return items
}
export function matchesExpectedTotal(expected,priced) {
  return expected===undefined || (Number.isSafeInteger(expected)&&expected===priced.totalCents)
}
