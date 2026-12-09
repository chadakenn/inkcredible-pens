// Real local HTTP routes and signed mock Stripe webhook; no production files or external payments.
import assert from 'node:assert/strict'
import {cpSync,mkdtempSync,symlinkSync,mkdirSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import net from 'node:net'
import Stripe from 'stripe'

const repo=fileURLToPath(new URL('../',import.meta.url))
const root=mkdtempSync(path.join(tmpdir(),'inkcredible-mobile-http-'))
const server=net.createServer()
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
const port=server.address().port
await new Promise(resolve=>server.close(resolve))
const pin='isolated-test-setup-only',password='isolated-test-password'
const secret='whsec_local_fixture_not_a_real_secret'
const fakeKey='sk_test_local_fixture_not_a_real_key'
const sku='fixture-sticker'
const releaseDir=path.join(root,'releases')
const apk=Buffer.from('fixture bytes, not an installable APK')
const {createHash}=await import('node:crypto')
const sha=createHash('sha256').update(apk).digest('hex')
let child,log=''
try{
  cpSync(path.join(repo,'server'),path.join(root,'server'),{recursive:true})
  symlinkSync(path.join(repo,'node_modules'),path.join(root,'node_modules'),'dir')
  mkdirSync(path.join(root,'data/catalog'),{recursive:true})
  writeFileSync(path.join(root,'data/catalog/products.json'),JSON.stringify([{id:sku,name:'Fixture sticker',category:'Stickers',price:3,art:'sticker',inventoryQuantity:20}]))
  mkdirSync(releaseDir)
  writeFileSync(path.join(releaseDir,'inkcredible-5-'+sha+'.apk'),apk)
  writeFileSync(path.join(releaseDir,'latest.json'),JSON.stringify({versionCode:5,versionName:'0.5.0',sha256:sha,sizeBytes:apk.length,notes:'Fixture'}))
  child=spawn(process.execPath,['server/stripe-checkout.mjs'],{cwd:root,env:{PATH:process.env.PATH,HOME:root,NODE_ENV:'development',PORT:String(port),ORIGIN:'http://127.0.0.1:'+port,ADMIN_PIN:pin,ADMIN_SESSION_SECRET:'isolated-test-secret-not-production',STRIPE_SECRET_KEY:fakeKey,STRIPE_WEBHOOK_SECRET:secret,INKCREDIBLE_ANDROID_RELEASE_DIR:releaseDir},stdio:['ignore','pipe','pipe']})
  child.stdout.on('data',d=>{log+=d});child.stderr.on('data',d=>{log+=d})
  const base='http://127.0.0.1:'+port
  let up=false
  for(let i=0;i<100;i++){if(child.exitCode!==null)break;try{up=(await fetch(base+'/api/health',{signal:AbortSignal.timeout(1000)})).ok;if(up)break}catch{}await new Promise(r=>setTimeout(r,100))}
  assert.ok(up,'isolated API did not start')
  let token
  async function request(method,url,body,auth=false,status=200){
    const r=await fetch(base+url,{method,headers:{...(body===undefined?{}:{'Content-Type':'application/json'}),...(auth?{Authorization:'Bearer '+token}:{})},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(5000)})
    assert.equal(r.status,status,method+' '+url)
    return r.json()
  }
  const settings='/api/admin/store-settings'
  const rule={category:'Stickers',enabled:true,quantity:6,priceCents:1500}
  for(const endpoint of ['/api/admin/session','/api/orders','/api/admin/app-update','/api/admin/listing-draft','/api/admin/mobile-notifications','/api/admin/shippo-sandbox'])await request('GET',endpoint,undefined,false,401)
  await request('PATCH',settings,{bundles:[rule]},false,401)
  await request('POST','/api/admin/setup',{pin,username:'fixture',displayName:'Fixture Manager',password},false,201)
  token=(await request('POST','/api/admin/login',{username:'fixture',password})).token
  assert.equal((await request('GET','/api/admin/session',undefined,true)).user.username,'fixture')
  assert.equal((await request('GET','/api/admin/listing-draft',undefined,true)).enabled,false)
  assert.equal((await request('GET','/api/admin/mobile-notifications',undefined,true)).enabled,false)
  await request('POST','/api/admin/mobile-notifications',{},true,503)
  assert.deepEqual(await request('GET','/api/admin/shippo-sandbox',undefined,true),{enabled:false,test:true})
  for(const action of ['quote','label']){
    await request('POST','/api/admin/shippo-sandbox/'+action,{},false,401)
    await request('POST','/api/admin/shippo-sandbox/'+action,{},true,503)
  }
  assert.equal((await request('GET','/api/admin/app-update',undefined,true)).sha256,sha)
  const download='/api/admin/app-update/5/'+sha
  assert.equal((await fetch(base+download)).status,401)
  assert.equal((await fetch(base+download,{headers:{Authorization:'Bearer '+token}})).headers.get('cache-control'),'private, no-store')
  const binary=await fetch(base+download,{headers:{Authorization:'Bearer '+token}})
  assert.deepEqual(Buffer.from(await binary.arrayBuffer()),apk)
  await request('GET','/api/admin/app-update/4/'+sha,undefined,true,404)
  await request('PATCH',settings,{bundles:[{...rule,quantity:1}]},true,400)
  await request('PATCH',settings,{bundles:[rule]},true)
  await request('PATCH',settings,{announcement:{enabled:true,message:'Fixture announcement'}},true)
  assert.deepEqual((await request('GET','/api/store-settings')).settings.bundles,[rule])
  const items=[{productId:sku,quantity:7,price:0.01}]
  const priced=await request('POST','/api/cart/pricing',{items,fulfillment:'pickup'})
  assert.equal(priced.originalSubtotalCents,2100)
  assert.equal(priced.discountCents,300)
  assert.equal(priced.totalCents,1800)
  await request('POST','/api/cart/pricing',{items:[{productId:sku,quantity:11},{productId:sku,quantity:10}]},false,400)
  // A stale quote must fail BEFORE an outbound Stripe session request.
  await request('POST','/api/create-checkout-session',{email:'fixture@example.invalid',items,fulfillment:'pickup',expectedTotalCents:1799},false,409)
  // Simulate the pending record that would have been stored after Stripe session creation.
  const checkoutId='fixture-checkout'
  const pending={id:checkoutId,status:'pending',customer:{name:'Fixture',email:'fixture@example.invalid',fulfillment:'pickup'},fulfillment:'pickup',lines:[{productId:sku,catalogId:sku,name:'Fixture sticker',quantity:6,unitAmountCents:250},{productId:sku,catalogId:sku,name:'Fixture sticker',quantity:1,unitAmountCents:300}],subtotalCents:1800,shippingCents:0,totalCents:1800,discountCents:300,createdAt:new Date().toISOString()}
  mkdirSync(path.join(root,'data/checkouts'),{recursive:true})
  writeFileSync(path.join(root,'data/checkouts',checkoutId+'.json'),JSON.stringify(pending))
  const stripe=new Stripe(fakeKey)
  async function webhook(amount,status='paid',expected=200){
    const payload=JSON.stringify({type:'checkout.session.completed',data:{object:{id:'cs_test_fixture',client_reference_id:checkoutId,payment_status:status,currency:'usd',amount_total:amount}}})
    const signature=stripe.webhooks.generateTestHeaderString({payload,secret})
    const r=await fetch(base+'/api/stripe/webhook',{method:'POST',headers:{'Content-Type':'application/json','Stripe-Signature':signature},body:payload,signal:AbortSignal.timeout(5000)})
    assert.equal(r.status,expected)
  }
  await webhook(1800,'unpaid')
  await webhook(1799,'paid',500)
  assert.equal((await request('GET','/api/orders',undefined,true)).orders.length,0)
  await webhook(1800)
  await webhook(1800)
  const orders=(await request('GET','/api/orders',undefined,true)).orders
  assert.equal(orders.length,1)
  assert.equal(orders[0].total,18)
  assert.equal(orders[0].discountCents,300)
  assert.equal(orders[0].items.reduce((n,i)=>n+i.qty,0),7)
  assert.equal((await request('GET','/api/catalog')).products.find(p=>p.id===sku).inventoryQuantity,13)
  console.log('Isolated HTTP login, specials, optional APIs, authenticated download, signed webhook, idempotency and inventory passed. No external Stripe payment.')
}catch(e){console.error(log);throw e}
finally{
  if(child&&child.exitCode===null){const exited=once(child,'exit');child.kill();await exited}
  rmSync(root,{recursive:true,force:true})
}
