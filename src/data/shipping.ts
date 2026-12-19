import type { CartItem } from '../store/cart'

export const FLAT_SHIPPING_CENTS = 800
export const BANNER_SHIPPING_CENTS = 3000
export const FREE_SHIPPING_THRESHOLD = 100
export const FREE_SHIPPING_THRESHOLD_CENTS = FREE_SHIPPING_THRESHOLD * 100
export const CANVAS_SHIPPING_CENTS_BY_SIZE: Record<string, number> = {
  '12x16': 1500,
  '16x20': 2000,
  '20x32': 3000,
}

function normalizedCanvasSize(item: CartItem): string {
  const selected = Object.values(item.product.custom?.selectedOptions ?? {}).join(' ')
  const source = [
    item.product.custom?.canvasSizeId,
    item.product.custom?.canvasSizeLabel,
    selected,
    item.product.name,
  ].filter(Boolean).join(' ')
  const match = source.match(/(12\s*[x×]\s*16|16\s*[x×]\s*20|20\s*[x×]\s*32)/i)
  return (match?.[1] ?? '').toLowerCase().replace(/[×\s]/g, 'x').replace(/xx+/g, 'x')
}
function isSticker(item: CartItem): boolean {
  return item.product.category.toLowerCase() === 'stickers' || item.product.custom?.type === 'logo'
}
function isCanvas(item: CartItem): boolean {
  return item.product.category.toLowerCase() === 'canvas' || item.product.custom?.type === 'canvas'
}
export function shippingCentsForCart(items: CartItem[]): number {
  let stickerSubtotalCents = 0
  let otherSubtotalCents = 0
  let canvasShippingCents = 0
  let bannerShippingCents = 0
  for (const item of items) {
    if (item.product.custom?.estimateOnly === true) continue
    const lineCents = Math.round(item.product.price * 100) * item.qty
    if (item.product.custom?.type === 'banner' || item.product.category.toLowerCase() === 'banners') {
      bannerShippingCents = BANNER_SHIPPING_CENTS
    } else if (isCanvas(item)) {
      canvasShippingCents = Math.max(canvasShippingCents, CANVAS_SHIPPING_CENTS_BY_SIZE[normalizedCanvasSize(item)] ?? 1500)
    } else if (isSticker(item)) stickerSubtotalCents += lineCents
    else otherSubtotalCents += lineCents
  }
  const stickerShipping = stickerSubtotalCents > 0 && stickerSubtotalCents < FREE_SHIPPING_THRESHOLD_CENTS ? FLAT_SHIPPING_CENTS : 0
  const otherShipping = otherSubtotalCents > 0 ? FLAT_SHIPPING_CENTS : 0
  return stickerShipping + otherShipping + canvasShippingCents + bannerShippingCents
}
export function shippingDollarsForCart(items: CartItem[]): number {
  return shippingCentsForCart(items) / 100
}
export function isFreeStickerShipping(stickerSubtotalDollars: number): boolean {
  return Number(stickerSubtotalDollars) >= FREE_SHIPPING_THRESHOLD
}
