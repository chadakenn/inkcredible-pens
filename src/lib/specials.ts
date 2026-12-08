import { useEffect, useState } from 'react'
import type { CartItem } from '../store/cart'
import { sanitizeCustomMeta } from './uploadCustomArtwork'

export interface Special {
  id: string
  name: string
  category: string
  quantity: number
  bundleCents: number
  enabled: boolean
  repeat: boolean
  banner: boolean
  startsAt: string | null
  endsAt: string | null
}
export interface AppliedSpecial {
  id: string
  name: string
  category: string
  quantity: number
  bundleCents: number
  count: number
  bundles: number
  discountCents: number
  remaining: number
}
export interface CartPrice {
  subtotalCents: number
  shippingCents: number
  totalCents: number
  discountCents: number
  applied: AppliedSpecial[]
}
export const moneyCents = (cents: number) => '$' + (cents / 100).toFixed(2).replace(/\.00$/, '')
export function useCartPrice(items: CartItem[], fulfillment: 'shipping' | 'pickup' = 'shipping', enabled = true) {
  const payload = JSON.stringify({ fulfillment, items: items.filter(({product}) => product.custom?.estimateOnly !== true).map(({product,qty}) => ({
    productId: product.id, quantity: qty, config: sanitizeCustomMeta(product.custom) ?? undefined
  })) })
  const hasItems = items.some(({product}) => product.custom?.estimateOnly !== true)
  const [result, setResult] = useState<{key:string; price:CartPrice|null; error:boolean}>()
  useEffect(() => {
    if (!enabled || !hasItems) return
    let active = true
    let controller: AbortController | undefined
    const refresh = async () => {
      controller?.abort()
      const request = new AbortController()
      controller = request
      try {
        const response = await fetch('/api/cart/price', {method:'POST', headers:{'Content-Type':'application/json'}, body:payload, signal:request.signal, cache:'no-store'})
        if (!response.ok) throw new Error('pricing_failed')
        const price = await response.json() as CartPrice
        if (active && !request.signal.aborted) setResult({key:payload,price,error:false})
      } catch {
        if (active && !request.signal.aborted) setResult({key:payload,price:null,error:true})
      }
    }
    void refresh()
    const timer = window.setInterval(() => void refresh(), 30000)
    const onFocus = () => void refresh()
    window.addEventListener('focus',onFocus)
    return () => { active=false; controller?.abort(); window.clearInterval(timer); window.removeEventListener('focus',onFocus) }
  }, [payload,enabled,hasItems])
  const current = enabled && hasItems && result?.key === payload ? result : undefined
  return {price:current?.price ?? null, loading:enabled && hasItems && !current, error:current?.error ?? false}
}
