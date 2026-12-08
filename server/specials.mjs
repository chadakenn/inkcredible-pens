import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import { requireAdmin } from './adminAuth.mjs'
import { readJsonFile, writeJsonAtomic } from './security.mjs'

const FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../data/catalog/specials.json')
const CATEGORIES = ['Stickers', 'Pens', 'Car Freshies', 'Canvas', 'Custom']

export function readSpecials() {
  const data = readJsonFile(FILE)
  return Array.isArray(data) ? data : []
}

export function activeSpecials(now = Date.now()) {
  return readSpecials().filter(s => s.enabled && (!s.startsAt || Date.parse(s.startsAt) <= now) &&
    (!s.endsAt || Date.parse(s.endsAt) > now))
}

function date(value) {
  if (!value) return null
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) throw new Error('Invalid promotion date')
  return new Date(value).toISOString()
}

export function normalizeSpecial(raw) {
  const name = typeof raw?.name === 'string' ? raw.name.trim().slice(0, 100) : ''
  if (!name || !CATEGORIES.includes(raw.category)) throw new Error('Name and category are required')
  const { quantity, bundleCents } = raw
  if (!Number.isInteger(quantity) || quantity < 2 || quantity > 99) throw new Error('Quantity must be 2–99')
  if (!Number.isInteger(bundleCents) || bundleCents < 100 || bundleCents > 10000000) throw new Error('Invalid bundle price')
  const startsAt = date(raw.startsAt)
  const endsAt = date(raw.endsAt)
  if (startsAt && endsAt && Date.parse(startsAt) >= Date.parse(endsAt)) throw new Error('End must follow start')
  return { id: randomUUID(), name, category: raw.category, quantity, bundleCents, startsAt, endsAt,
    enabled: raw.enabled === true, repeat: raw.repeat !== false, banner: raw.banner !== false }
}

function save(specials) {
  // A single enabled rule per category prevents stacking or ambiguous checkout prices.
  const enabled = specials.filter(s => s.enabled).map(s => s.category)
  if (new Set(enabled).size !== enabled.length) throw new Error('Disable the existing special for this category first')
  writeJsonAtomic(FILE, specials, { keepBackups: 5, mode: 0o600 })
}
export function mountSpecials(app) {
  app.get('/api/specials', (_req,res) => { res.set('Cache-Control','no-store'); res.json({ specials: activeSpecials() }) })
  app.get('/api/admin/specials', requireAdmin, (_req,res) => { res.set('Cache-Control','no-store'); res.json({ specials: readSpecials() }) })
  app.post('/api/admin/specials', requireAdmin, (req,res) => {
    try {
      const specials = readSpecials()
      if (specials.length >= 100) throw new Error('Delete unused specials first')
      const special = normalizeSpecial(req.body)
      save([...specials,special])
      return res.status(201).json({special})
    } catch (err) { return res.status(400).json({error: err.message}) }
  })
  app.patch('/api/admin/specials/:id', requireAdmin, (req,res) => {
    try {
      const specials = readSpecials()
      const old = specials.find(s => s.id === req.params.id)
      if (!old) return res.status(404).json({error:'Special not found'})
      const special = {...normalizeSpecial({...old,...req.body}), id:old.id}
      save(specials.map(s => s.id === old.id ? special : s))
      return res.json({special})
    } catch (err) { return res.status(400).json({error:err.message}) }
  })
  app.delete('/api/admin/specials/:id', requireAdmin, (req,res) => {
    try { save(readSpecials().filter(s => s.id !== req.params.id)); return res.json({ok:true}) }
    catch (err) { return res.status(400).json({error:err.message}) }
  })
}
