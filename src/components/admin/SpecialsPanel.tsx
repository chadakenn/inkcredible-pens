import { useEffect, useState, type FormEvent } from 'react'
import { adminAuthHeaders } from '../../lib/adminAuth'
import { moneyCents, type Special } from '../../lib/specials'

const categories = ['Stickers','Pens','Car Freshies','Canvas','Custom']
const blank = ():Special => ({id:'',name:'',category:'Stickers',quantity:6,bundleCents:1500,enabled:false,repeat:true,banner:true,startsAt:null,endsAt:null})
const inputClass = 'min-h-12 w-full rounded-xl border border-line bg-ink px-3 text-cream outline-none focus:border-cyan'
function localDate(value:string|null) {
  if (!value) return ''
  const d = new Date(value)
  return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16)
}
export default function SpecialsPanel() {
  const [specials,setSpecials] = useState<Special[]>([])
  const [draft,setDraft] = useState<Special>(blank)
  const [price,setPrice] = useState('15.00')
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const [notice,setNotice] = useState('')
  const update = (patch:Partial<Special>) => setDraft(s => ({...s,...patch}))
  async function request(path='', method='GET', body?:unknown) {
    const res = await fetch('/api/admin/specials'+path,{method,headers:adminAuthHeaders({'Content-Type':'application/json'}),cache:'no-store',...(body === undefined ? {} : {body:JSON.stringify(body)})})
    const data = await res.json()
    if (!res.ok) throw new Error(data.error || 'Could not save special')
    return data
  }
  async function refresh() { const data = await request(); setSpecials(data.specials) }
  useEffect(() => { void refresh().catch(e => setError(String(e.message || e))) }, [])
  function edit(s:Special) { setDraft(s); setPrice((s.bundleCents/100).toFixed(2)); setNotice(''); setError('') }
  function reset() { setDraft(blank()); setPrice('15.00') }
  async function save(e:FormEvent) {
    e.preventDefault(); setBusy(true); setError(''); setNotice('')
    try {
      const data = {...draft,bundleCents:Math.round(Number(price)*100)}
      await request(draft.id ? '/'+encodeURIComponent(draft.id) : '', draft.id ? 'PATCH' : 'POST', data)
      await refresh(); reset(); setNotice('Special saved.')
    } catch(e) { setError(e instanceof Error ? e.message : 'Save failed') }
    finally {setBusy(false)}
  }
  async function toggle(s:Special) {
    setBusy(true); setError(''); setNotice('')
    try { await request('/'+encodeURIComponent(s.id),'PATCH',{enabled:!s.enabled}); await refresh(); if(draft.id===s.id) reset(); setNotice(s.enabled?'Special disabled.':'Special enabled.') }
    catch(e) {setError(e instanceof Error ? e.message : 'Update failed')} finally {setBusy(false)}
  }
  async function remove(s:Special) {
    if (!window.confirm('Delete '+s.name+'?')) return
    setBusy(true);setError('');setNotice('')
    try {await request('/'+encodeURIComponent(s.id),'DELETE');await refresh();if(draft.id===s.id)reset();setNotice('Special deleted.')}
    catch(e) {setError(e instanceof Error ? e.message : 'Delete failed')} finally {setBusy(false)}
  }
  return <div className="space-y-5">
    <p className="text-sm text-mute">Mix-and-match bundles apply only to complete groups of regular catalog items. Incomplete groups stay at regular prices, and a sale can never raise the price.</p>
    <form onSubmit={save} className="space-y-4 rounded-2xl border border-line bg-ink-2 p-4 sm:p-6">
      <h3 className="font-display text-xl text-cream">{draft.id?'Edit special':'Create a special'}</h3>
      <label className="block text-sm font-bold">Sale name<input required maxLength={100} value={draft.name} onChange={e=>update({name:e.target.value})} placeholder="Sticker bundle sale" className={inputClass}/></label>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-sm font-bold">Category<select value={draft.category} onChange={e=>update({category:e.target.value})} className={inputClass}>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
        <label className="text-sm font-bold">Required quantity<input required type="number" min={2} max={99} step={1} value={draft.quantity} onChange={e=>update({quantity:Number(e.target.value)})} className={inputClass}/></label>
        <label className="text-sm font-bold">Bundle price ($)<input required type="number" min="1" max="100000" step="0.01" value={price} onChange={e=>setPrice(e.target.value)} className={inputClass}/></label>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-bold">Starts (local time, optional)<input type="datetime-local" value={localDate(draft.startsAt)} onChange={e=>update({startsAt:e.target.value?new Date(e.target.value).toISOString():null})} className={inputClass}/></label>
        <label className="text-sm font-bold">Ends (local time, optional)<input type="datetime-local" value={localDate(draft.endsAt)} onChange={e=>update({endsAt:e.target.value?new Date(e.target.value).toISOString():null})} className={inputClass}/></label>
      </div>
      <div className="flex flex-wrap gap-4 text-sm font-bold">{([['enabled','Enable special'],['repeat','Allow repeat bundles'],['banner','Show sale banner']] as const).map(([key,label])=><label key={key} className="flex items-center gap-2"><input type="checkbox" checked={draft[key]} onChange={e=>update({[key]:e.target.checked})} className="h-5 w-5 accent-lime"/>{label}</label>)}</div>
      {draft.banner && <div className="rounded-xl bg-lime p-4 text-ink"><p className="text-xs font-extrabold uppercase tracking-widest">{draft.name||'SALE PREVIEW'}</p><p className="font-display text-3xl">{draft.quantity} FOR {moneyCents(Math.round(Number(price)*100))}</p><p className="text-sm font-bold">{draft.category} · Mix &amp; match</p></div>}
      <div className="flex flex-wrap gap-2"><button disabled={busy} className="btn-primary min-h-12 disabled:opacity-50">Save special</button>{draft.id && <button type="button" onClick={reset} className="btn-ghost">Cancel edit</button>}</div>
    </form>
    {error && <p role="alert" className="rounded-xl bg-pink/10 p-3 text-pink">{error}</p>}
    {notice && <p role="status" className="rounded-xl bg-lime/10 p-3 text-lime">{notice}</p>}
    <h3 className="font-display text-xl">Saved specials</h3>
    {!specials.length && <p className="text-sm text-mute">No specials yet. Create one above.</p>}
    {specials.map(s=><article key={s.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-ink-2 p-4"><div><p className="font-extrabold">{s.name} · {s.quantity} for {moneyCents(s.bundleCents)}</p><p className="text-xs text-mute">{s.category} · {s.enabled?'Enabled':'Disabled'}{s.startsAt?' · Starts '+new Date(s.startsAt).toLocaleString():''}{s.endsAt?' · Ends '+new Date(s.endsAt).toLocaleString():''}</p></div><div className="flex flex-wrap gap-2"><button type="button" disabled={busy} onClick={()=>edit(s)} className="btn-ghost">Edit</button><button type="button" disabled={busy} onClick={()=>void toggle(s)} className="btn-ghost">{s.enabled?'Disable':'Enable'}</button><button type="button" disabled={busy} onClick={()=>void remove(s)} className="btn-ghost text-pink">Delete</button></div></article>)}
  </div>
}
