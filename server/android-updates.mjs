import path from 'node:path'
import {readFileSync,statSync} from 'node:fs'
import {requireAdmin} from './adminAuth.mjs'

export function validateUpdateManifest(raw) {
  if(!raw||!Number.isSafeInteger(raw.versionCode)||raw.versionCode<1||typeof raw.versionName!=='string'||!/^\d+\.\d+\.\d+(?:-[a-z0-9.]+)?$/.test(raw.versionName)||typeof raw.sha256!=='string'||!(/^[a-f0-9]{64}$/).test(raw.sha256)||!Number.isSafeInteger(raw.sizeBytes)||raw.sizeBytes<1||raw.sizeBytes>100*1024*1024)throw new Error('invalid_release_manifest')
  return {versionCode:raw.versionCode,versionName:raw.versionName,sha256:raw.sha256,sizeBytes:raw.sizeBytes,notes:typeof raw.notes==='string'?raw.notes.slice(0,2000):'',filename:'inkcredible-'+raw.versionCode+'-'+raw.sha256+'.apk'}
}
function directory(){return process.env.INKCREDIBLE_ANDROID_RELEASE_DIR?.trim()||null}
function readRelease(){
  const dir=directory()
  if(!dir)return null
  try{
    const m=validateUpdateManifest(JSON.parse(readFileSync(path.join(dir,'latest.json'),'utf8')))
    const file=path.join(dir,m.filename),st=statSync(file)
    if(!st.isFile()||st.size!==m.sizeBytes)return null
    return {...m,file}
  }catch{return null}
}
export function mountAndroidUpdates(app){
  app.get('/api/admin/app-update',requireAdmin,(_req,res)=>{
    res.set('Cache-Control','private, no-store')
    const m=readRelease()
    if(!m)return res.json({available:false})
    const {file,filename,...publicManifest}=m
    return res.json({available:true,...publicManifest})
  })
  app.get('/api/admin/app-update/:version/:sha256',requireAdmin,(req,res)=>{
    const m=readRelease()
    if(!m||String(m.versionCode)!==req.params.version||m.sha256!==req.params.sha256)return res.status(404).json({error:'release_changed'})
    res.set('Cache-Control','private, no-store')
    return res.download(m.file,'InkcredibleStoreManager.apk')
  })
}
