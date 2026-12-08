import {createHash,createSign} from 'node:crypto'
import {readFileSync} from 'node:fs'
import path from 'node:path'
import {requireAdmin,ADMIN_DIR} from './adminAuth.mjs'
import {readJsonFile,writeJsonAtomic,createRateLimiter} from './security.mjs'
import {listOrders} from './orders.mjs'

const FILE=path.join(ADMIN_DIR,'mobile-notification-devices.json')
const TTL=30*86400000
const MAX_DEVICES=50
const tokenUrl='https://oauth2.googleapis.com/token'
const scope='https://www.googleapis.com/auth/firebase.messaging'
let access=null
function config(){
  if(!process.env.INKCREDIBLE_FCM_SERVICE_ACCOUNT_FILE)return null
  try{
    const a=JSON.parse(readFileSync(process.env.INKCREDIBLE_FCM_SERVICE_ACCOUNT_FILE,'utf8'))
    if(!/^[a-z][a-z0-9-]{4,62}$/.test(a.project_id)||typeof a.client_email!=='string'||typeof a.private_key!=='string')return null
    return a
  }catch{return null}
}
const read=()=>readJsonFile(FILE)??[]
const write=rows=>writeJsonAtomic(FILE,rows,{mode:0o600,keepBackups:0})
const active=(rows,now=Date.now())=>rows.filter(r=>r.expiresAt>now)
export const validDevice=(id,token)=>typeof id==='string'&&/^[a-f0-9-]{36}$/i.test(id)&&typeof token==='string'&&token.length>=20&&token.length<=4096&&/^[A-Za-z0-9_:\-.]+$/.test(token)
export function eligibleOrders(orders,registeredAt,seen){
  return orders.filter(o=>o.paid===true&&!o.archivedAt&&typeof o.id==='string'&&Date.parse(o.createdAt)>=registeredAt&&!seen.includes(o.id)).sort((a,b)=>Date.parse(a.createdAt)-Date.parse(b.createdAt))
}
export function pushPayload(token,orderId){
  return {message:{token,data:{type:'new_paid_order',eventId:createHash('sha256').update(orderId).digest('hex').slice(0,24)},android:{priority:'HIGH',ttl:'3600s'}}}
}
async function accessToken(a){
  const now=Math.floor(Date.now()/1000)
  if(access?.email===a.client_email&&access.exp>now+60)return access.token
  const b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url')
  const claim=b64({alg:'RS256',typ:'JWT'})+'.'+b64({iss:a.client_email,scope,aud:tokenUrl,iat:now,exp:now+3600})
  const assertion=claim+'.'+createSign('RSA-SHA256').update(claim).end().sign(a.private_key,'base64url')
  const r=await fetch(tokenUrl,{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion})})
  if(!r.ok)throw new Error('fcm_auth_unavailable')
  const d=await r.json()
  if(typeof d.access_token!=='string')throw new Error('fcm_auth_invalid')
  access={email:a.client_email,token:d.access_token,exp:now+Math.min(Number(d.expires_in)||3600,3600)}
  return access.token
}
async function send(a,token,orderId){
  const r=await fetch('https://fcm.googleapis.com/v1/projects/'+a.project_id+'/messages:send',{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+await accessToken(a),'Content-Type':'application/json'},body:JSON.stringify(pushPayload(token,orderId)),signal:AbortSignal.timeout(10000)})
  if(r.ok)return 'sent'
  if(r.status===401)access=null
  const d=await r.json().catch(()=>({}))
  if(d.error?.details?.some(x=>x.errorCode==='UNREGISTERED'))return 'expired'
  return 'retry'
}
export function mountMobileNotifications(app){
  const limit=createRateLimiter({windowMs:60000,max:20,name:'mobile-notification-registration'})
  app.get('/api/admin/mobile-notifications',requireAdmin,(_req,res)=>res.json({enabled:Boolean(config())}))
  app.post('/api/admin/mobile-notifications',requireAdmin,limit,(req,res)=>{
    if(!config())return res.status(503).json({error:'notifications_not_configured'})
    const {deviceId,token}=req.body??{}
    if(!validDevice(deviceId,token))return res.status(400).json({error:'invalid_device'})
    const owner=req.admin.sub,now=Date.now()
    const rows=active(read(),now)
    const previous=rows.find(r=>r.deviceId===deviceId&&r.owner===owner)
    if(rows.some(r=>r.deviceId===deviceId&&r.owner!==owner))return res.status(409).json({error:'device_already_registered'})
    const next=rows.filter(r=>r.deviceId!==deviceId&&r.token!==token)
    if(next.length>=MAX_DEVICES)return res.status(409).json({error:'device_limit'})
    next.push({deviceId,owner,token,registeredAt:previous?.registeredAt??now,seen:previous?.seen??[],expiresAt:now+TTL})
    write(next)
    res.json({ok:true})
  })
  app.delete('/api/admin/mobile-notifications/:id',requireAdmin,limit,(req,res)=>{
    write(read().filter(r=>r.deviceId!==req.params.id||r.owner!==req.admin.sub))
    res.json({ok:true})
  })
}
let running=false
export async function pollMobileNotifications(){
  if(running)return
  const a=config()
  if(!a)return
  running=true
  try{
    const snapshot=active(read())
    const orders=listOrders()
    for(const device of snapshot){
      // Limit work per pass; successful sends are persisted, failures retry next pass.
      for(const order of eligibleOrders(orders,Math.max(device.registeredAt,Date.now()-TTL),device.seen).slice(0,10)){
        const current=active(read()).find(r=>r.deviceId===device.deviceId&&r.owner===device.owner&&r.token===device.token)
        if(!current)break
        const outcome=await send(a,current.token,order.id)
        const latest=read()
        const i=latest.findIndex(r=>r.deviceId===current.deviceId&&r.owner===current.owner&&r.token===current.token)
        if(i<0)break
        if(outcome==='expired'){latest.splice(i,1);write(latest);break}
        if(outcome!=='sent')break
        latest[i].seen=[...new Set([...latest[i].seen,order.id])]
        write(latest)
      }
    }
    const rows=read(),pruned=active(rows)
    if(pruned.length!==rows.length)write(pruned)
  }catch{console.warn('[mobile-notifications] delivery unavailable; retry on next pass')}
  finally{running=false}
}
export function startMobileNotifications(){
  if(!config())return
  void pollMobileNotifications()
  setInterval(()=>void pollMobileNotifications(),30000).unref()
}
