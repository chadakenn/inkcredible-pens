/**
 * Server-side pricing — mirrors client formulas in src/data/*.ts
 * Never trust client unit prices for Stripe line items.
 */
import { applyBundles } from './bundle-specials.mjs'
import { readSettings } from './store-settings.mjs'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const CATALOG_FILE = path.resolve(__dirname, '../data/catalog/products.json')
const CATALOG_SEED = path.join(__dirname, 'catalog-seed.json')

export const FLAT_SHIPPING_CENTS = 800
export const BANNER_SHIPPING_CENTS = 3000
export const FREE_SHIPPING_THRESHOLD_CENTS = 10000
export const CANVAS_SHIPPING_CENTS_BY_SIZE = { '12x16': 1500, '16x20': 2000, '20x32': 3000 }

function normalizedCanvasSize(line) {
  const selected = Object.values(line.custom?.selectedOptions ?? {}).join(' ')
  const source = [line.custom?.canvasSizeId, line.custom?.canvasSizeLabel, selected, line.description, line.name]
    .filter(Boolean).join(' ')
  const match = source.match(/(12\s*[x×]\s*16|16\s*[x×]\s*20|20\s*[x×]\s*32)/i)
  return (match?.[1] ?? '').toLowerCase().replace(/[×\s]/g, 'x').replace(/xx+/g, 'x')
}
export function shippingCentsForLines(lines) {
  let stickerSubtotalCents = 0
  let otherSubtotalCents = 0
  let canvasShippingCents = 0
  let bannerShippingCents = 0
  for (const line of lines) {
    const lineCents = line.unitAmountCents * line.quantity
    const category = line.catalogId ? catalogProductById(line.catalogId)?.category?.toLowerCase() : ''
    if (line.custom?.type === 'banner' || category === 'banners') {
      bannerShippingCents = BANNER_SHIPPING_CENTS
    } else if (line.custom?.type === 'canvas' || category === 'canvas') {
      canvasShippingCents = Math.max(canvasShippingCents, CANVAS_SHIPPING_CENTS_BY_SIZE[normalizedCanvasSize(line)] ?? 1500)
    } else if (line.custom?.type === 'logo' || category === 'stickers') stickerSubtotalCents += lineCents
    else otherSubtotalCents += lineCents
  }
  const stickerShipping = stickerSubtotalCents > 0 && stickerSubtotalCents < FREE_SHIPPING_THRESHOLD_CENTS ? FLAT_SHIPPING_CENTS : 0
  const otherShipping = otherSubtotalCents > 0 ? FLAT_SHIPPING_CENTS : 0
  return stickerShipping + otherShipping + canvasShippingCents + bannerShippingCents
}

function roundMoney(n) {
  return Math.round(n * 100) / 100
}

function dollarsToCents(d) {
  return Math.round(Number(d) * 100)
}

// --- Logo stickers (src/data/logoStickers.ts) ---
const LOGO_STICKER_SIZES = {
  '2': { id: '2', label: '2"', areaFactor: 4 / 9 },
  '3': { id: '3', label: '3"', areaFactor: 1 },
  '4': { id: '4', label: '4"', areaFactor: 16 / 9 },
  '5': { id: '5', label: '5"', areaFactor: 25 / 9 },
}

const LOGO_STICKER_STYLES = {
  vinyl: { id: 'vinyl', shortLabel: 'Vinyl', packQty: 100, minQty: 50, unitPrice: 0.6 },
  holo: { id: 'holo', shortLabel: 'Holo', packQty: 25, minQty: 5, unitPrice: 1.0 },
  glow: { id: 'glow', shortLabel: 'Glow', packQty: 25, minQty: 5, unitPrice: 1.08 },
}

const LOGO_CUTS = {
  circle: 'Circle',
  rounded: 'Rounded',
  diecut: 'Die-cut',
}

function getLogoSize(id) {
  return LOGO_STICKER_SIZES[String(id ?? '3')] ?? LOGO_STICKER_SIZES['3']
}

function getLogoStyle(id) {
  return LOGO_STICKER_STYLES[id] ?? LOGO_STICKER_STYLES.vinyl
}

function unitPriceForSize(style, sizeId) {
  return roundMoney(style.unitPrice * getLogoSize(sizeId).areaFactor)
}

function priceLogoStickers(config) {
  const style = getLogoStyle(config?.style)
  const sizeId = config?.stickerSizeId ?? config?.stickerSize ?? '3'
  // stickerSize may be label like '3"' — try to parse
  let sizeKey = sizeId
  if (typeof sizeKey === 'string' && sizeKey.includes('"')) {
    sizeKey = sizeKey.replace('"', '')
  }
  const unit = unitPriceForSize(style, sizeKey)
  const qty = Math.max(style.minQty, Math.round(Number(config?.stickerQty) || style.packQty))
  const total = roundMoney(unit * qty)
  const cutLabel = LOGO_CUTS[config?.cut] ?? LOGO_CUTS.circle
  const sizeLabel = getLogoSize(sizeKey).label
  return {
    unitDollars: total, // one cart line = full pack total (qty on cart is usually 1)
    lineName: `Custom Logo Stickers`,
    description: `${style.shortLabel} · ${cutLabel} · ${sizeLabel} · ${qty}`,
    custom: {
      type: 'logo',
      style: style.id,
      cut: config?.cut ?? 'circle',
      stickerQty: qty,
      stickerSizeId: String(getLogoSize(sizeKey).id),
      stickerSize: sizeLabel,
      estimateOnly: false,
      ...(config?.artworkUrl ? { artworkUrl: config.artworkUrl } : {}),
      ...(config?.artworkId ? { artworkId: config.artworkId } : {}),
      ...(config?.artworkFileName ? { artworkFileName: config.artworkFileName } : {}),
      ...(config?.fileName ? { fileName: config.fileName } : {}),
      ...(config?.logoComingByEmail ? { logoComingByEmail: true } : {}),
    },
  }
}

function pricePhotoFreshie(config) {
  const scent = String(config?.freshieScent || '').trim().slice(0, 80)
  if (!scent) throw Object.assign(new Error('missing_freshie_scent'), { code: 'missing_freshie_scent' })
  const photoStyle = config?.selectedOptions?.['Photo style'] ?? 'Original photo'
  const styles = ['Original photo', 'Vice City inspired', 'Classic black & white', 'Cartoon Me', 'Watercolor', 'Comic book', 'Memorial tribute']
  if (!styles.includes(photoStyle)) throw Object.assign(new Error('invalid_photo_style'), { code: 'invalid_photo_style' })
  return {
    unitDollars: photoStyle === 'Original photo' ? 14 : 18,
    lineName: 'Custom Round Photo Freshie',
    description: `3-inch round · Scent: ${scent} · ${photoStyle}`,
    custom: {
      type: 'photo-freshie',
      photoFreshieSize: '3-inch round',
      freshieScent: scent,
      selectedOptions: { 'Photo style': photoStyle },
      ...(config?.freshieNote ? { freshieNote: String(config.freshieNote).slice(0, 500) } : {}),
      ...(config?.artworkUrl ? { artworkUrl: config.artworkUrl } : {}),
      ...(config?.artworkId ? { artworkId: config.artworkId } : {}),
      ...(config?.artworkFileName ? { artworkFileName: config.artworkFileName } : {}),
      ...(config?.fileName ? { fileName: config.fileName } : {}),
    },
  }
}

// --- Banners (src/data/banners.ts) ---
const BANNER_PRESETS = {
  '2x4': { label: '2×4 ft', widthFt: 2, heightFt: 4, flatEstimate: 80 },
  '2x6': { label: '2×6 ft', widthFt: 2, heightFt: 6, flatEstimate: 110 },
  '3x6': { label: '3×6 ft', widthFt: 3, heightFt: 6, flatEstimate: 150 },
  '4x8': { label: '4×8 ft', widthFt: 4, heightFt: 8, flatEstimate: 220 },
  custom: { label: 'Custom', widthFt: 2, heightFt: 4 },
}
const BANNER_SQFT_MID = 10
const BANNER_DOUBLE_MULT = 1.75

function priceBanner(config) {
  const sizeId = config?.bannerSizeId || '2x4'
  const preset = BANNER_PRESETS[sizeId] ?? BANNER_PRESETS['2x4']
  const widthFt = Number(config?.bannerWidthFt) || preset.widthFt
  const heightFt = Number(config?.bannerHeightFt) || preset.heightFt
  const sides = config?.bannerSides === 'double' ? 'double' : 'single'
  let base
  if (sizeId !== 'custom' && preset.flatEstimate != null) {
    base = preset.flatEstimate
  } else {
    const w = Math.max(0.5, widthFt)
    const h = Math.max(0.5, heightFt)
    const sqft = Math.round(w * h * 100) / 100
    base = Math.round(sqft * BANNER_SQFT_MID)
  }
  const total = roundMoney(sides === 'double' ? base * BANNER_DOUBLE_MULT : base)
  const sizeLabel = config?.bannerSizeLabel || preset.label
  return {
    unitDollars: total,
    lineName: 'Custom Banner',
    description: `${sizeLabel} · ${sides === 'double' ? 'Double-sided' : 'Single-sided'} · Estimate`,
    custom: {
      type: 'banner',
      bannerSizeId: sizeId,
      bannerSizeLabel: sizeLabel,
      bannerWidthFt: widthFt,
      bannerHeightFt: heightFt,
      bannerSides: sides,
      estimateOnly: true,
      ...(config?.bannerNotes ? { bannerNotes: String(config.bannerNotes).slice(0, 500) } : {}),
      ...(config?.artworkUrl ? { artworkUrl: config.artworkUrl } : {}),
      ...(config?.artworkId ? { artworkId: config.artworkId } : {}),
      ...(config?.logoComingByEmail ? { logoComingByEmail: true } : {}),
    },
  }
}

// --- Canvas (src/data/canvasPrints.ts) ---
const CANVAS_PRESETS = {
  '8x10': { label: '8×10 in', estimate: 35 },
  '11x14': { label: '11×14 in', estimate: 45 },
  '16x20': { label: '16×20 in', estimate: 65 },
  '18x24': { label: '18×24 in', estimate: 85 },
}
const CANVAS_FRAMED_ADD = 25

function priceCanvas(config) {
  const sizeId = config?.canvasSizeId || '8x10'
  const preset = CANVAS_PRESETS[sizeId] ?? CANVAS_PRESETS['8x10']
  const finish = config?.canvasFinish === 'framed' ? 'framed' : 'stretched'
  const total = roundMoney(
    finish === 'framed' ? preset.estimate + CANVAS_FRAMED_ADD : preset.estimate,
  )
  const sizeLabel = config?.canvasSizeLabel || preset.label
  return {
    unitDollars: total,
    lineName: 'Custom Canvas Print',
    description: `${sizeLabel} · ${finish === 'framed' ? 'Framed' : 'Stretched'} · Estimate`,
    custom: {
      type: 'canvas',
      canvasSizeId: sizeId,
      canvasSizeLabel: sizeLabel,
      canvasFinish: finish,
      estimateOnly: true,
      ...(config?.canvasNotes ? { canvasNotes: String(config.canvasNotes).slice(0, 500) } : {}),
      ...(config?.artworkUrl ? { artworkUrl: config.artworkUrl } : {}),
      ...(config?.artworkId ? { artworkId: config.artworkId } : {}),
      ...(config?.logoComingByEmail ? { logoComingByEmail: true } : {}),
    },
  }
}

// --- Business cards (src/data/businessCards.ts) ---
const BUSINESS_CARD_PACKS = { 50: 30, 100: 50 }

function priceBusinessCards(config) {
  const qty = Number(config?.cardPackQty) === 100 ? 100 : 50
  const total = BUSINESS_CARD_PACKS[qty]
  return {
    unitDollars: total,
    lineName: 'Custom Business Cards',
    description: `Business cards · ${qty} · double-sided`,
    custom: {
      type: 'business-cards',
      cardPackQty: qty,
      ...(config?.cardNotes ? { cardNotes: String(config.cardNotes).slice(0, 500) } : {}),
      ...(config?.artworkUrl ? { artworkUrl: config.artworkUrl } : {}),
      ...(config?.artworkId ? { artworkId: config.artworkId } : {}),
      ...(config?.logoComingByEmail ? { logoComingByEmail: true } : {}),
    },
  }
}

// --- Thank-you cards (src/data/thankYouCards.ts) ---
const THANK_YOU_CARD_PACKS = { 25: 40, 50: 50 }

function priceThankYouCards(config) {
  const qty = Number(config?.cardPackQty) === 50 ? 50 : 25
  const total = THANK_YOU_CARD_PACKS[qty]
  return {
    unitDollars: total,
    lineName: 'Custom Thank You Cards',
    description: `Thank you cards · ${qty} · 5.5" × 4.25" · double-sided`,
    custom: {
      type: 'thank-you-cards',
      cardPackQty: qty,
      ...(config?.cardNotes ? { cardNotes: String(config.cardNotes).slice(0, 500) } : {}),
      ...(config?.artworkUrl ? { artworkUrl: config.artworkUrl } : {}),
      ...(config?.artworkId ? { artworkId: config.artworkId } : {}),
      ...(config?.logoComingByEmail ? { logoComingByEmail: true } : {}),
    },
  }
}

function readCatalogProducts() {
  const file = existsSync(CATALOG_FILE) ? CATALOG_FILE : CATALOG_SEED
  try {
    const raw = readFileSync(file, 'utf8')
    const data = JSON.parse(raw)
    if (Array.isArray(data)) return data
    if (data && Array.isArray(data.products)) return data.products
    return []
  } catch (err) {
    console.error('[pricing] catalog read failed', err)
    return []
  }
}

function catalogProductById(id) {
  const products = readCatalogProducts()
  return products.find((p) => p.id === id) ?? null
}

function baseCatalogId(productId) {
  const id = String(productId || '')
  if (id.includes('__scent__')) return id.split('__scent__')[0]
  if (id.includes('__option__')) return id.split('__option__')[0]
  return id
}

function priceLargePrint(config) {
  const widthIn = Number(config?.printWidthIn)
  const heightIn = Number(config?.printHeightIn)
  if (!Number.isFinite(widthIn) || !Number.isFinite(heightIn) || widthIn <= 0 || heightIn <= 0 || widthIn > 600 || heightIn > 600) {
    throw Object.assign(new Error('invalid_large_print_size'), { code: 'invalid_large_print_size' })
  }
  const unitDollars = roundMoney(Math.max(15, (widthIn * heightIn / 144) * 12))
  return {
    unitDollars,
    lineName: 'Large Custom Print',
    description: `${widthIn}×${heightIn} in`,
    custom: {
      type: 'large-print',
      printWidthIn: widthIn,
      printHeightIn: heightIn,
      ...(config?.printNotes ? { printNotes: String(config.printNotes).slice(0, 1200) } : {}),
      ...(Number(config?.artworkPixelWidth) > 0 ? { artworkPixelWidth: Math.round(Number(config.artworkPixelWidth)) } : {}),
      ...(Number(config?.artworkPixelHeight) > 0 ? { artworkPixelHeight: Math.round(Number(config.artworkPixelHeight)) } : {}),
      ...(Number(config?.estimatedPrintDpi) > 0 ? { estimatedPrintDpi: Math.round(Number(config.estimatedPrintDpi)) } : {}),
      ...(['vector', 'good', 'caution', 'blurry'].includes(config?.artworkQuality) ? { artworkQuality: config.artworkQuality } : {}),
      ...(config?.artworkUrl ? { artworkUrl: config.artworkUrl } : {}),
      ...(config?.artworkId ? { artworkId: config.artworkId } : {}),
      ...(config?.artworkFileName ? { artworkFileName: String(config.artworkFileName).slice(0, 240) } : {}),
      ...(config?.fileName ? { fileName: String(config.fileName).slice(0, 240) } : {}),
    },
  }
}

function detectCustomKind(productId, config) {
  const id = String(productId || '')
  const c = config && typeof config === 'object' ? config : {}
  if (c.type === 'large-print' || id.startsWith('custom-large-print')) return 'large-print'
  if (c.type === 'photo-freshie' || id.startsWith('custom-photo-freshie')) return 'photo-freshie'
  if (c.type === 'logo' || c.style || id.startsWith('custom-logo-sticker')) return 'logo'
  if (c.type === 'banner' || c.bannerSizeId || c.bannerSizeLabel || id.startsWith('custom-banner'))
    return 'banner'
  if (c.type === 'canvas' || c.canvasSizeId || c.canvasSizeLabel || id.startsWith('custom-canvas'))
    return 'canvas'
  if (c.type === 'thank-you-cards' || id.startsWith('custom-thank-you-cards')) return 'thank-you-cards'
  if (c.type === 'business-cards' || c.cardPackQty != null || id.startsWith('custom-business-cards'))
    return 'business-cards'
  return null
}

/**
 * Price one cart line. Returns { productId, name, quantity, unitAmountCents, amountCents, custom?, catalogId? }
 * For custom packs the unit is the full pack price and quantity is the cart qty (usually 1).
 */
export function priceCartLine(raw) {
  const row = raw && typeof raw === 'object' ? raw : {}
  const productId = String(row.productId || row.id || '')
  const quantity = Math.max(1, Math.round(Number(row.quantity ?? row.qty) || 1))
  const config = row.config ?? row.custom ?? null

  if (!productId) {
    throw Object.assign(new Error('missing_product_id'), { code: 'missing_product_id' })
  }

  const kind = detectCustomKind(productId, config)
  if (kind === 'large-print') {
    const priced = priceLargePrint(config || {})
    const unitAmountCents = dollarsToCents(priced.unitDollars)
    return { productId, name: priced.lineName, description: priced.description, quantity, unitAmountCents, amountCents: unitAmountCents, custom: priced.custom }
  }
  if (kind === 'photo-freshie') {
    const priced = pricePhotoFreshie(config || {})
    const unitAmountCents = dollarsToCents(priced.unitDollars)
    return {
      productId,
      name: priced.lineName,
      description: priced.description,
      quantity,
      unitAmountCents,
      amountCents: unitAmountCents,
      custom: priced.custom,
    }
  }
  if (kind === 'logo') {
    const priced = priceLogoStickers(config || {})
    const unitAmountCents = dollarsToCents(priced.unitDollars)
    return {
      productId,
      name: priced.lineName,
      description: priced.description,
      quantity,
      unitAmountCents,
      amountCents: unitAmountCents,
      custom: priced.custom,
    }
  }
  if (kind === 'banner') {
    const priced = priceBanner(config || {})
    const unitAmountCents = dollarsToCents(priced.unitDollars)
    return {
      productId,
      name: priced.lineName,
      description: priced.description,
      quantity,
      unitAmountCents,
      amountCents: unitAmountCents,
      custom: priced.custom,
    }
  }
  if (kind === 'canvas') {
    const priced = priceCanvas(config || {})
    const unitAmountCents = dollarsToCents(priced.unitDollars)
    return {
      productId,
      name: priced.lineName,
      description: priced.description,
      quantity,
      unitAmountCents,
      amountCents: unitAmountCents,
      custom: priced.custom,
    }
  }
  if (kind === 'business-cards') {
    const priced = priceBusinessCards(config || {})
    const unitAmountCents = dollarsToCents(priced.unitDollars)
    return {
      productId,
      name: priced.lineName,
      description: priced.description,
      quantity,
      unitAmountCents,
      amountCents: unitAmountCents,
      custom: priced.custom,
    }
  }
  if (kind === 'thank-you-cards') {
    const priced = priceThankYouCards(config || {})
    const unitAmountCents = dollarsToCents(priced.unitDollars)
    return {
      productId,
      name: priced.lineName,
      description: priced.description,
      quantity,
      unitAmountCents,
      amountCents: unitAmountCents,
      custom: priced.custom,
    }
  }

  const catalogId = String(config?.catalogId || baseCatalogId(productId))
  const product = catalogProductById(catalogId)
  if (product?.hidden) {
    throw Object.assign(new Error(`unknown_product:${catalogId}`), { code: 'unknown_product', productId: catalogId })
  }
  if (!product) {
    throw Object.assign(new Error(`unknown_product:${catalogId}`), {
      code: 'unknown_product',
      productId: catalogId,
    })
  }
  const selectedOptions = config?.selectedOptions && typeof config.selectedOptions === 'object'
    ? config.selectedOptions : {}
  let optionAdjustment = 0
  const normalizedSelections = {}
  for (const group of Array.isArray(product.optionGroups) ? product.optionGroups : []) {
    const selected = selectedOptions[group.name]
    if (!selected && group.required !== false) {
      throw Object.assign(new Error(`missing_option:${group.name}`), { code: 'missing_option' })
    }
    if (!selected) continue
    const choice = Array.isArray(group.values)
      ? group.values.find((value) => value.label === selected)
      : null
    if (!choice) {
      throw Object.assign(new Error(`invalid_option:${group.name}`), { code: 'invalid_option' })
    }
    normalizedSelections[group.name] = choice.label
    optionAdjustment += Number(choice.priceAdjustment) || 0
  }
  if (Number.isInteger(product.inventoryQuantity) && product.inventoryQuantity < quantity) {
    throw Object.assign(new Error(`insufficient_inventory:${catalogId}`), { code: 'insufficient_inventory' })
  }
  const unitAmountCents = dollarsToCents(Number(product.price) + optionAdjustment)
  if (!Number.isFinite(unitAmountCents) || unitAmountCents < 1) {
    throw Object.assign(new Error(`invalid_catalog_price:${catalogId}`), {
      code: 'invalid_catalog_price',
    })
  }

  const scent =
    typeof config?.freshieScent === 'string' && config.freshieScent.trim()
      ? config.freshieScent.trim()
      : productId.includes('__scent__')
        ? decodeURIComponent(productId.split('__scent__')[1] || '').replace(/-/g, ' ')
        : null

  const customOut = {}
  if (scent) customOut.freshieScent = scent
  if (config?.freshieNote) customOut.freshieNote = String(config.freshieNote).slice(0, 500)
  if (Object.keys(normalizedSelections).length) {
    customOut.selectedOptions = normalizedSelections
    customOut.catalogId = catalogId
  }

  return {
    productId,
    catalogId,
    bundleCategory: product.category,
    name: String(product.name || 'Item'),
    description: [
      scent ? `Scent: ${scent}` : '',
      ...Object.entries(normalizedSelections).map(([name, value]) => `${name}: ${value}`),
    ].filter(Boolean).join(' · ') || undefined,
    quantity,
    unitAmountCents,
    amountCents: unitAmountCents,
    custom: Object.keys(customOut).length ? customOut : undefined,
  }
}

/**
 * Price a full cart. Returns priced lines + shipping + totals.
 */
export function priceCart(items, localPickup = false, rules = readSettings().bundles) {
  if(!Array.isArray(items)||!items.length)throw Object.assign(new Error('empty_cart'),{code:'empty_cart'})
  const original=items.map(priceCartLine)
  const requestedByCatalog=new Map()
  for(const line of original){
    if(!line.catalogId)continue
    const qty=(requestedByCatalog.get(line.catalogId)||0)+line.quantity
    requestedByCatalog.set(line.catalogId,qty)
    const product=catalogProductById(line.catalogId)
    if(Number.isInteger(product?.inventoryQuantity)&&qty>product.inventoryQuantity)throw Object.assign(new Error('insufficient_inventory'),{code:'insufficient_inventory'})
  }
  // Existing free-shipping eligibility is based on regular pre-discount merchandise.
  const originalSubtotalCents=original.reduce((sum,line)=>sum+line.unitAmountCents*line.quantity,0)
  const shippingCents=localPickup?0:shippingCentsForLines(original)
  const {lines,discountCents,applied}=applyBundles(original,rules)
  const subtotalCents=lines.reduce((sum,line)=>sum+line.unitAmountCents*line.quantity,0)
  if(subtotalCents!==originalSubtotalCents-discountCents)throw new Error('bundle_totals_mismatch')
  return {lines,originalSubtotalCents,discountCents,applied,subtotalCents,shippingCents,totalCents:subtotalCents+shippingCents}
}
