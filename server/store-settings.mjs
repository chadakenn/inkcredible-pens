import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { validateBundles } from './bundle-specials.mjs'
import { requireAdmin } from './adminAuth.mjs'
import { readJsonFile, writeJsonAtomic } from './security.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const SETTINGS_FILE = path.resolve(__dirname, '../data/catalog/store-settings.json')
const defaults = { bundles: [], announcement: { enabled: true, message: 'Handmade to order' } }

export function readSettings() {
  const data = readJsonFile(SETTINGS_FILE)
  let bundles=[]
  try { bundles=validateBundles(data?.bundles??[]) } catch { /* fail closed */ }
  return { ...defaults, ...(data || {}), bundles, announcement: { ...defaults.announcement, ...(data?.announcement || {}) } }
}

export function mountStoreSettings(app) {
  app.get('/api/store-settings', (_req, res) => res.json({ settings: readSettings() }))
  app.patch('/api/admin/store-settings', requireAdmin, (req, res) => {
    const settings=readSettings()
    if(req.body?.announcement!==undefined){
      const message=String(req.body.announcement?.message||'').trim().slice(0,120)
      const enabled=req.body.announcement?.enabled!==false
      if(enabled&&message.length<2)return res.status(400).json({error:'announcement_required'})
      settings.announcement={enabled,message:message||defaults.announcement.message}
    }
    if(req.body?.bundles!==undefined){
      try{settings.bundles=validateBundles(req.body.bundles)}catch{return res.status(400).json({error:'invalid_bundle_settings'})}
    }
    writeJsonAtomic(SETTINGS_FILE,settings,{keepBackups:5,mode:0o600})
    return res.json({settings})
  })
}
