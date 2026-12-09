import { useEffect, useState } from 'react'
import type { CartItem } from '../store/cart'
import { sanitizeCustomMeta } from '../lib/uploadCustomArtwork'
export interface CartPricing {
  originalSubtotalCents:number
  discountCents:number
  subtotalCents:number
  shippingCents:number
  totalCents:number
  applied:{category:string;bundles:number;quantity:number;priceCents:number;discountCents:number}[]
}
export function useCartPricing(items:CartItem[],fulfillment:'shipping'|'pickup'='shipping',enabled=true) {
  const regular=items.filter(({product})=>product.custom?.estimateOnly!==true)
  const key=JSON.stringify({items:regular.map(({product,qty})=>({productId:product.id,quantity:qty,config:sanitizeCustomMeta(product.custom)??undefined})),fulfillment})
  const [revision,setRevision]=useState(0)
  const [state,setState]=useState<{key:string;revision:number;data:CartPricing|null;error:string|null}|null>(null)
  useEffect(()=>{
    if(!enabled||JSON.parse(key).items.length===0)return
    const controller=new AbortController()
    const timer=window.setTimeout(()=>{
      void fetch('/api/cart/pricing',{method:'POST',headers:{'Content-Type':'application/json'},body:key,signal:controller.signal})
        .then(async r=>{const data=await r.json();if(!r.ok)throw new Error(data.error||'Pricing unavailable');if(!['originalSubtotalCents','discountCents','subtotalCents','shippingCents','totalCents'].every(k=>Number.isSafeInteger(data[k])&&data[k]>=0)||!Array.isArray(data.applied))throw new Error('Pricing unavailable');return data as CartPricing})
        .then(data=>{if(!controller.signal.aborted)setState({key,revision,data,error:null})})
        .catch(()=>{if(!controller.signal.aborted)setState({key,revision,data:null,error:'Unable to verify current pricing. Refresh to try again.'})})
    },200)
    return()=>{clearTimeout(timer);controller.abort()}
  },[key,revision,enabled])
  const current=enabled&&regular.length&&state?.key===key&&state.revision===revision?state:null
  return {data:current?.data??null,error:current?.error??null,refresh:()=>setRevision(n=>n+1)}
}
