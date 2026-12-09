import assert from 'node:assert/strict';
import {createSandboxClient,sandboxToken,testShipment} from '../server/shippo-sandbox.mjs';
assert.throws(()=>sandboxToken({INKCREDIBLE_SHIPPO_TEST_TOKEN:'shippo_live_secret'}));
assert.throws(()=>sandboxToken({}));
assert.throws(()=>testShipment({length:0,width:6,height:2,weight:8}));
const id='a'.repeat(32),tx='b'.repeat(32),env={INKCREDIBLE_SHIPPO_TEST_TOKEN:'shippo_test_mock'};
const calls=[];
const fake=async(url,opts)=>{
  calls.push({url,body:JSON.parse(opts.body)});
  assert.equal(opts.headers.Authorization,'ShippoToken shippo_test_mock');
  return {ok:true,json:async()=>url.endsWith('/shipments/')?
    {test:true,status:'SUCCESS',rates:[{test:true,object_id:id,currency:'USD',amount:'5.25',provider:'USPS',servicelevel:{name:'Ground Advantage'}},{test:false,object_id:'c'.repeat(32),currency:'USD',amount:'1.00',provider:'USPS',servicelevel:{name:'Invalid'}}]}:
    {test:true,status:'SUCCESS',object_id:tx,tracking_number:'TEST123',label_url:'https://example.com/test.pdf'}};
};
const c=createSandboxClient({env,fetchImpl:fake});
await assert.rejects(()=>c.createTestLabel(id));
assert.equal(calls.length,0);
const rates=await c.quote();
assert.equal(rates.length,1);
assert.equal(rates[0].amount,'5.25');
assert.equal(calls[0].body.parcels[0].mass_unit,'oz');
assert.equal(calls[0].body.address_from.phone,'4155550100');
assert.equal(calls[0].body.address_from.email,'sender@example.com');
assert.equal(calls[0].body.address_to.phone,'4255550100');
assert.equal(calls[0].body.address_to.email,'recipient@example.com');
assert.equal((await c.createTestLabel(id)).test,true);
assert.equal(calls[1].body.label_file_type,'PDF_4x6');
await assert.rejects(()=>c.createTestLabel(id));
assert.equal(calls.length,2);
const bad=createSandboxClient({env,fetchImpl:async()=>({ok:true,json:async()=>({test:false})})});
await assert.rejects(()=>bad.quote(),/did not confirm test mode/);
console.log('Shippo sandbox mock tests passed; no external calls or postage purchases');
