// All money is integer cents. Only complete groups of eligible catalog units qualify.
export function applySpecials(lines, specials, now = Date.now()) {
  const units = lines.map(line => Array(line.quantity).fill(line.unitAmountCents))
  const applied = []
  for (const special of specials) {
    if (!special.enabled || (special.startsAt && Date.parse(special.startsAt) > now) ||
        (special.endsAt && Date.parse(special.endsAt) <= now)) continue
    const eligible = []
    lines.forEach((line, i) => {
      if (!line.catalogId || line.category !== special.category) return
      units[i].forEach((price, j) => eligible.push({ i, j, price }))
    })
    eligible.sort((a,b) => b.price - a.price || a.i - b.i || a.j - b.j)
    const count = eligible.length
    let discountCents = 0
    let bundles = 0
    for (let offset = 0; offset + special.quantity <= count; offset += special.quantity) {
      if (!special.repeat && offset > 0) break
      const group = eligible.slice(offset, offset + special.quantity)
      const regular = group.reduce((sum, unit) => sum + unit.price, 0)
      if (regular <= special.bundleCents) continue
      // Proportional allocation in cents, remainder distributed without ever increasing a unit price.
      const amounts = group.map(unit => Math.floor(unit.price * special.bundleCents / regular))
      let remainder = special.bundleCents - amounts.reduce((sum, amount) => sum + amount, 0)
      for (let j = 0; j < amounts.length && remainder > 0; j++) {
        if (amounts[j] < group[j].price) { amounts[j]++; remainder-- }
      }
      group.forEach((unit,j) => { units[unit.i][unit.j] = amounts[j] })
      discountCents += regular - special.bundleCents
      bundles++
    }
    if (count > 0) applied.push({ id: special.id, name: special.name, category: special.category,
      quantity: special.quantity, bundleCents: special.bundleCents, count, bundles, discountCents,
      remaining: !special.repeat && count >= special.quantity ? 0 : special.quantity - (count % special.quantity) })
  }
  const pricedLines = lines.flatMap((line,i) => {
    const quantities = new Map()
    for (const amount of units[i]) quantities.set(amount, (quantities.get(amount) || 0) + 1)
    return Array.from(quantities, ([unitAmountCents,quantity]) => ({...line, unitAmountCents, quantity, amountCents: unitAmountCents}))
  })
  return { lines: pricedLines, applied, discountCents: applied.reduce((sum, entry) => sum + entry.discountCents, 0) }
}
