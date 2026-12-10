import { randomUUID } from 'node:crypto'
import { requireAdmin } from './adminAuth.mjs'
import { createRateLimiter } from './security.mjs'
import { createSandboxClient, sandboxToken, testShipment } from './shippo-sandbox.mjs'

// Test-only routes. Never accept customer addresses, arbitrary rate IDs or live keys.
export function mountShippoSandbox(app, { env = process.env, makeClient = createSandboxClient } = {}) {
  const path = '/api/admin/shippo-sandbox'
  const quotes = new Map()
  const limit = createRateLimiter({windowMs:60000,max:10,name:'shippo-sandbox'})
  function enabled() {
    if (env.INKCREDIBLE_SHIPPO_SANDBOX_ENABLED !== '1') return false
    try { sandboxToken(env); return true } catch { return false }
  }
  function prune() {
    for (const [id, entry] of quotes) if (entry.expires <= Date.now()) quotes.delete(id)
  }
  app.get(path, requireAdmin, (_req,res) => {
    res.set('Cache-Control','private, no-store').json({enabled:enabled(),test:true})
  })
  app.post(path+'/quote', requireAdmin, limit, async (req,res) => {
    res.set('Cache-Control','private, no-store')
    if (!enabled()) return res.status(503).json({error:'shippo_sandbox_disabled'})
    const parcel = req.body?.parcel
    if (!parcel || typeof parcel !== 'object' || Array.isArray(parcel)) return res.status(400).json({error:'invalid_parcel'})
    try { testShipment(parcel) } catch { return res.status(400).json({error:'invalid_parcel'}) }
    prune()
    if (quotes.size >= 100) return res.status(429).json({error:'sandbox_quote_limit'})
    const quoteId = randomUUID()
    const entry = {owner:req.admin.sub,expires:Date.now()+10*60*1000,client:null,rates:[]}
    quotes.set(quoteId,entry)
    try {
      entry.client = makeClient({env})
      entry.rates = (await entry.client.quote(parcel)).filter(r=>r.carrier==='USPS')
      return res.json({test:true,quoteId,rates:entry.rates})
    } catch {
      quotes.delete(quoteId)
      return res.status(502).json({error:'sandbox_rates_unavailable'})
    }
  })
  app.post(path+'/label', requireAdmin, limit, async (req,res) => {
    res.set('Cache-Control','private, no-store')
    if (!enabled()) return res.status(503).json({error:'shippo_sandbox_disabled'})
    prune()
    const {quoteId,rateId} = req.body ?? {}
    const entry = quotes.get(quoteId)
    if (!entry || entry.owner !== req.admin.sub || !entry.rates.some(r=>r.id===rateId)) return res.status(409).json({error:'test_quote_expired_or_used'})
    quotes.delete(quoteId) // Consume before I/O. Never retry an ambiguous label request automatically.
    try {
      const label = await entry.client.createTestLabel(rateId)
      if (label.test !== true) throw new Error('not_test')
      return res.json(label)
    } catch { return res.status(502).json({error:'test_label_failed_create_new_quote'}) }
  })
}
