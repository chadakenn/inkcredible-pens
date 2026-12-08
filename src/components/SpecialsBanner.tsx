import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Sparkles, ArrowRight } from 'lucide-react'
import { moneyCents, type Special } from '../lib/specials'
const links: Record<string,string> = {Stickers:'/stickers', Pens:'/pens', 'Car Freshies':'/freshies', Canvas:'/canvas', Custom:'/custom'}

export default function SpecialsBanner() {
  const [specials,setSpecials] = useState<Special[]>([])
  const {pathname} = useLocation()
  useEffect(() => {
    let active=true
    const refresh = async () => {
      try {
        const response = await fetch('/api/specials',{cache:'no-store'})
        if (!response.ok) throw new Error('specials_failed')
        const data = await response.json() as {specials:Special[]}
        if (active) setSpecials(data.specials.filter(s => s.banner))
      } catch { if (active) setSpecials([]) }
    }
    void refresh()
    const timer = window.setInterval(() => void refresh(),15000)
    const focus = () => void refresh()
    window.addEventListener('focus',focus)
    return () => { active=false; window.clearInterval(timer); window.removeEventListener('focus',focus) }
  }, [pathname])
  if (pathname.startsWith('/admin') || !specials.length) return null
  return <div className="border-y border-lime/40 bg-ink px-3 py-2 sm:px-5">
    <div className="mx-auto grid max-w-6xl gap-2" style={{gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,260px),1fr))'}}>
      {specials.map(s => <Link key={s.id} to={links[s.category] || '/shop'} className="group relative flex flex-wrap items-center justify-between gap-3 overflow-hidden rounded-xl bg-lime px-4 py-3 text-ink shadow-[0_0_24px_rgba(200,245,66,0.16)] transition hover:brightness-110 sm:px-6">
        <div className="min-w-0"><p className="flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-[0.18em]"><Sparkles className="h-4 w-4"/> {s.name}</p><p className="font-display text-2xl leading-tight sm:text-3xl">{s.quantity} FOR {moneyCents(s.bundleCents)}</p><p className="text-xs font-bold">{s.category} · Mix &amp; match · Automatic discount</p></div>
        <span className="inline-flex items-center gap-1 rounded-lg bg-ink px-3 py-2 text-xs font-extrabold text-lime">SHOP SALE <ArrowRight className="h-4 w-4"/></span>
      </Link>)}
    </div>
  </div>
}
