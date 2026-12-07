import { moneyCents, type AppliedSpecial } from '../lib/specials'
export default function SpecialProgress({applied}:{applied:AppliedSpecial[]}) {
  return <>{applied.map(s => {
    const progress = s.bundles ? 100 : Math.min(100,s.count / s.quantity * 100)
    return <div key={s.id} className="rounded-xl border border-lime/40 bg-lime/10 p-3 text-sm">
      <p className="font-extrabold text-lime">{s.category}: {s.quantity} for {moneyCents(s.bundleCents)}</p>
      <p className="mt-1 text-xs text-cream">{s.bundles ? s.bundles + ' bundle' + (s.bundles === 1 ? '' : 's') + ' unlocked! You saved ' + moneyCents(s.discountCents) + '.' : s.count < s.quantity ? 'Add ' + (s.quantity-s.count) + ' more to reach the bundle.' : 'Your regular prices are already as low as the special.'}</p>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-ink"><div className="h-full rounded-full bg-lime transition-all" style={{width:progress+'%'}}/></div>
    </div>
  })}</>
}
