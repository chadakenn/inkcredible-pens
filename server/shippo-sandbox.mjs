// Test-only Shippo adapter. Not mounted in the production HTTP server.
const BASE = 'https://api.goshippo.com';
export function sandboxToken(env = process.env) {
  const token = String(env.INKCREDIBLE_SHIPPO_TEST_TOKEN || '').trim();
  if (!/^shippo_test_[A-Za-z0-9]+$/.test(token)) throw new Error('Shippo test token required; live tokens are prohibited');
  return token;
}
export function testShipment(parcel = { length: 8, width: 6, height: 2, weight: 8 }) {
  const clean = {};
  for (const key of ['length','width','height','weight']) {
    const n = parcel[key];
    if (typeof n !== 'number' || !Number.isFinite(n) || n <= 0 || n > (key === 'weight' ? 1120 : 108)) throw new Error('Invalid parcel ' + key);
    clean[key] = String(n);
  }
  // Public business/example addresses only; no customer contact details.
  return {
    address_from: {name:'Inkcredible Sandbox',street1:'731 Market St',city:'San Francisco',state:'CA',zip:'94103',country:'US',phone:'4155550100',email:'sender@example.com'},
    address_to: {name:'Sandbox Recipient',street1:'1 Microsoft Way',city:'Redmond',state:'WA',zip:'98052',country:'US',phone:'4255550100',email:'recipient@example.com'},
    parcels: [{...clean,distance_unit:'in',mass_unit:'oz'}],
    async: false, metadata:'INKCREDIBLE TEST ONLY'
  };
}
function isId(s){return typeof s==='string'&&/^[a-f0-9]{32}$/i.test(s)}
export function createSandboxClient({env=process.env,fetchImpl=fetch}={}) {
  const token = sandboxToken(env);
  const offered = new Set();
  const attempted = new Set();
  async function post(endpoint, body) {
    const response = await fetchImpl(BASE+endpoint, {
      method:'POST',redirect:'error',signal:AbortSignal.timeout(40000),
      headers:{Authorization:'ShippoToken '+token,'Content-Type':'application/json'},
      body:JSON.stringify(body)
    });
    if (!response.ok) throw new Error('Shippo sandbox HTTP '+response.status);
    const result = await response.json();
    if (result.test !== true) throw new Error('Shippo response did not confirm test mode');
    return result;
  }
  return {
    async quote(parcel) {
      offered.clear();
      const result = await post('/shipments/',testShipment(parcel));
      if (result.status !== 'SUCCESS') throw new Error('Sandbox shipment not ready; no rates used');
      const rates = (Array.isArray(result.rates) ? result.rates : []).filter(r =>
        r.test===true && isId(r.object_id) && r.currency==='USD' &&
        typeof r.amount==='string' && /^\d+(\.\d{1,2})?$/.test(r.amount) &&
        typeof r.provider==='string' && typeof r.servicelevel?.name==='string'
      ).map(r=>({id:r.object_id,carrier:r.provider,service:r.servicelevel.name,amount:r.amount,currency:r.currency}));
      rates.forEach(r=>offered.add(r.id));
      return rates.sort((a,b)=>Number(a.amount)-Number(b.amount));
    },
    async createTestLabel(rateId) {
      if (!offered.has(rateId) || attempted.has(rateId)) throw new Error('Select an unused rate from this sandbox quote');
      attempted.add(rateId); // Never automatically retry label creation after an ambiguous failure.
      const result = await post('/transactions/',{rate:rateId,label_file_type:'PDF_4x6',async:false,metadata:'INKCREDIBLE TEST ONLY'});
      if(result.status!=='SUCCESS' || !isId(result.object_id)) throw new Error('Sandbox label not ready; do not retry automatically');
      const url = new URL(result.label_url);
      if(url.protocol!=='https:' || url.username || url.password) throw new Error('Invalid test label URL');
      return {test:true,id:result.object_id,trackingNumber:String(result.tracking_number||''),labelUrl:url.href};
    }
  };
}
