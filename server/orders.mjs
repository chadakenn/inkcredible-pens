/**
 * Shared orders persistence (JSON on disk) — mounted on Express (4242).
 * File: /workspace/inkcredible-pens/data/orders/orders.json
 * All HTTP routes require admin auth; webhook uses createPaidOrder().
 * Writes are atomic + backed up; corrupt JSON fails loudly (no silent []).
 */
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { requireAdmin } from './adminAuth.mjs'
import {
  CorruptJsonError,
  readJsonFile,
  writeJsonAtomic,
} from './security.mjs'
import { archivePaidOrderArtwork } from './customer-files.mjs'
import { readShipmentEmailState, withShipmentEmailStatus } from './shipment-email-status.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
export const ORDERS_DIR = path.resolve(__dirname, '../data/orders')
export const ORDERS_FILE = path.join(ORDERS_DIR, 'orders.json')

const STATUSES = new Set(['new', 'making', 'ready', 'picked_up', 'shipped', 'cancelled'])
const LEGACY_STATUS = { in_progress: 'making', done: 'shipped' }

mkdirSync(ORDERS_DIR, { recursive: true })

function newOrderId() {
  return `ord-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

function newDisplayCode(orders) {
  const now = new Date()
  const date = [
    String(now.getUTCFullYear()).slice(-2),
    String(now.getUTCMonth() + 1).padStart(2, '0'),
    String(now.getUTCDate()).padStart(2, '0'),
  ].join('')
  for (let tries = 0; tries < 20; tries += 1) {
    const suffix = String(Math.floor(1000 + Math.random() * 9000))
    const code = `IP-${date}-${suffix}`
    if (!orders.some((order) => order.displayCode === code)) return code
  }
  return `IP-${date}-${Date.now().toString(36).slice(-5).toUpperCase()}`
}

function readOrders() {
  const data = readJsonFile(ORDERS_FILE)
  if (data == null) return []
  const orders = Array.isArray(data) ? data : data && Array.isArray(data.orders) ? data.orders : null
  if (orders) {
    return orders.map((order) => ({
      ...order,
      status: LEGACY_STATUS[order.status] || (STATUSES.has(order.status) ? order.status : 'new'),
    }))
  }
  console.error('[orders] unexpected JSON shape — refusing empty fallback')
  throw new CorruptJsonError(ORDERS_FILE, new Error('unexpected_shape'))
}

function writeOrders(orders) {
  writeJsonAtomic(ORDERS_FILE, orders, { keepBackups: 5 })
}

function newestFirst(orders) {
  return [...orders].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  )
}

function normalizeCustomer(raw) {
  const c = raw && typeof raw === 'object' ? raw : {}
  return {
    email: String(c.email || ''),
    name: String(c.name || ''),
    address: String(c.address || ''),
    city: String(c.city || ''),
    state: String(c.state || ''),
    zip: String(c.zip || ''),
    phone: String(c.phone || ''),
    fulfillment: c.fulfillment === 'pickup' ? 'pickup' : 'shipping',
  }
}

function normalizeItems(raw) {
  if (!Array.isArray(raw)) return []
  return raw.map((item) => {
    const row = item && typeof item === 'object' ? item : {}
    const out = {
      name: String(row.name || 'Item'),
      price: Number(row.price) || 0,
      qty: Math.max(1, Math.round(Number(row.qty) || 1)),
    }
    if (row.custom && typeof row.custom === 'object') {
      out.custom = row.custom
    }
    if (row.productId) out.productId = String(row.productId)
    return out
  })
}

function handleCorrupt(res, err) {
  if (err instanceof CorruptJsonError || err?.code === 'corrupt_json') {
    console.error('[orders] CORRUPT orders.json — returning 500')
    return res.status(500).json({ error: 'corrupt_orders', path: ORDERS_FILE })
  }
  throw err
}

/**
 * Create or return existing paid order (idempotent by stripeSessionId).
 * Used by Stripe webhook — not exposed as a public HTTP create path for customers.
 */
export function createPaidOrder(input) {
  const customer = normalizeCustomer(input.customer)
  const items = normalizeItems(input.items)
  if (items.length === 0) {
    throw Object.assign(new Error('invalid_items'), { code: 'invalid_items' })
  }

  const stripeSessionId =
    typeof input.stripeSessionId === 'string' && input.stripeSessionId.trim()
      ? input.stripeSessionId.trim()
      : undefined

  const orders = readOrders()

  if (stripeSessionId) {
    const dup = orders.find((o) => o.stripeSessionId === stripeSessionId)
    if (dup) return { order: dup, created: false }
  }

  let id =
    typeof input.id === 'string' && input.id.trim() ? input.id.trim() : newOrderId()
  if (orders.some((o) => o.id === id)) {
    if (stripeSessionId) {
      const existing = orders.find((o) => o.id === id)
      if (existing) return { order: existing, created: false }
    }
    id = newOrderId()
  }

  const createdAt =
    typeof input.createdAt === 'string' && input.createdAt
      ? input.createdAt
      : new Date().toISOString()
  const displayCode = newDisplayCode(orders)
  const archivedItems = input.paid === true
    ? archivePaidOrderArtwork(items, {
        displayCode,
        createdAt,
        customerName: customer.name,
      })
    : items
  const order = {
    id,
    displayCode,
    createdAt,
    customer,
    items: archivedItems,
    status:
      typeof input.status === 'string' && STATUSES.has(input.status)
        ? input.status
        : 'new',
    total: Number(input.total) || 0,
  }
  if (input.paid === true) order.paid = true
  if (stripeSessionId) order.stripeSessionId = stripeSessionId
  if (input.fulfillment === 'pickup') order.fulfillment = 'pickup'
  if (input.shippingCents != null && Number.isFinite(Number(input.shippingCents))) {
    order.shippingCents = Math.round(Number(input.shippingCents))
  }
  if (input.checkoutId) order.checkoutId = String(input.checkoutId)
  if (input.discountCents != null) order.discountCents = Math.round(Number(input.discountCents))
  if (input.subtotalCents != null) order.subtotalCents = Math.round(Number(input.subtotalCents))

  orders.unshift(order)
  writeOrders(orders)
  return { order, created: true }
}

export function findOrderByStripeSession(sessionId) {
  const sid = String(sessionId || '')
  if (!sid) return null
  return readOrders().find((o) => o.stripeSessionId === sid) ?? null
}

export function findOrderById(id) {
  return readOrders().find((o) => o.id === id) ?? null
}

export function findOrderByProofToken(token) {
  const value = String(token || '')
  if (!/^[a-f0-9]{32}$/i.test(value)) return null
  return readOrders().find((o) => o.proofToken === value) ?? null
}

export function listOrders() {
  return readOrders()
}

/**
 * Atomic read-modify-write for a single order.
 * @param {string} id
 * @param {(order: object) => object} mutator
 * @returns {object | null}
 */
export function updateOrderById(id, mutator) {
  const orders = readOrders()
  const idx = orders.findIndex((o) => o.id === id)
  if (idx < 0) return null
  const next = mutator({ ...orders[idx] })
  if (!next || typeof next !== 'object') {
    throw new Error('invalid_mutator_result')
  }
  orders[idx] = next
  writeOrders(orders)
  return orders[idx]
}

export function applyOrderArchive(order, archivedAt) {
  const next = { ...order }
  if (archivedAt == null || archivedAt === '') {
    delete next.archivedAt
    return next
  }
  if (typeof archivedAt !== 'string' || !Number.isFinite(Date.parse(archivedAt))) {
    throw Object.assign(new Error('invalid_archivedAt'), { code: 'invalid_archivedAt' })
  }
  next.archivedAt = archivedAt
  return next
}

/**
 * @param {import('express').Express} app
 */
export function mountOrders(app) {
  app.get('/api/orders', requireAdmin, (_req, res) => {
    try {
      const state = readShipmentEmailState()
      const orders = newestFirst(readOrders()).map(order => withShipmentEmailStatus(order, state))
      return res.json({ orders })
    } catch (err) {
      return handleCorrupt(res, err)
    }
  })

  app.post('/api/orders', requireAdmin, (req, res) => {
    const body = req.body ?? {}
    try {
      const { order, created } = createPaidOrder({
        ...body,
        paid: body.paid === true,
      })
      return res.status(created ? 201 : 409).json({
        order,
        ...(created ? {} : { error: 'duplicate_stripe_session' }),
      })
    } catch (err) {
      if (err instanceof CorruptJsonError || err?.code === 'corrupt_json') {
        return handleCorrupt(res, err)
      }
      const code = err?.code || 'create_failed'
      return res.status(400).json({ error: code })
    }
  })

  app.patch('/api/orders/:id', requireAdmin, (req, res) => {
    const id = String(req.params.id || '')
    if (!id) return res.status(400).json({ error: 'invalid_id' })
    const body = req.body ?? {}
    const hasStatus = Object.prototype.hasOwnProperty.call(body, 'status')
    const hasCarrier = Object.prototype.hasOwnProperty.call(body, 'trackingCarrier')
    const hasNumber = Object.prototype.hasOwnProperty.call(body, 'trackingNumber')
    const hasShippedAt = Object.prototype.hasOwnProperty.call(body, 'shippedAt')
    const hasArchivedAt = Object.prototype.hasOwnProperty.call(body, 'archivedAt')
    const hasProductionNotes = Object.prototype.hasOwnProperty.call(body, 'productionNotes')
    const hasPickupInstructions = Object.prototype.hasOwnProperty.call(body, 'pickupInstructions')
    const hasPickupReadyAt = Object.prototype.hasOwnProperty.call(body, 'pickupReadyAt')
    const hasPickupPickedUpAt = Object.prototype.hasOwnProperty.call(body, 'pickupPickedUpAt')

    if (!hasStatus && !hasCarrier && !hasNumber && !hasShippedAt && !hasArchivedAt && !hasProductionNotes && !hasPickupInstructions && !hasPickupReadyAt && !hasPickupPickedUpAt) {
      return res.status(400).json({ error: 'no_updates' })
    }

    if (hasStatus) {
      if (typeof body.status !== 'string' || !STATUSES.has(body.status)) {
        return res.status(400).json({ error: 'invalid_status' })
      }
    }

    let orders
    try {
      orders = readOrders()
    } catch (err) {
      return handleCorrupt(res, err)
    }
    const idx = orders.findIndex((o) => o.id === id)
    if (idx < 0) return res.status(404).json({ error: 'not_found' })

    const next = { ...orders[idx] }

    if (hasStatus) {
      next.status = body.status
      if (body.status === 'shipped' && !next.shippedAt && !hasShippedAt) {
        next.shippedAt = new Date().toISOString()
      }
      if (body.status === 'picked_up' && !next.pickupPickedUpAt && !hasPickupPickedUpAt) {
        next.pickupPickedUpAt = new Date().toISOString()
      }
    }

    if (hasCarrier) {
      if (body.trackingCarrier == null || body.trackingCarrier === '') {
        delete next.trackingCarrier
      } else if (typeof body.trackingCarrier === 'string') {
        next.trackingCarrier = body.trackingCarrier.trim()
      } else {
        return res.status(400).json({ error: 'invalid_trackingCarrier' })
      }
    }

    if (hasNumber) {
      if (body.trackingNumber == null || body.trackingNumber === '') {
        delete next.trackingNumber
      } else if (typeof body.trackingNumber === 'string') {
        next.trackingNumber = body.trackingNumber.trim()
      } else {
        return res.status(400).json({ error: 'invalid_trackingNumber' })
      }
    }

    if (hasShippedAt) {
      if (body.shippedAt == null || body.shippedAt === '') {
        delete next.shippedAt
      } else if (typeof body.shippedAt === 'string') {
        next.shippedAt = body.shippedAt
      } else {
        return res.status(400).json({ error: 'invalid_shippedAt' })
      }
    }

    if (hasArchivedAt) {
      try {
        Object.assign(next, applyOrderArchive(next, body.archivedAt))
        if (body.archivedAt == null || body.archivedAt === '') delete next.archivedAt
      } catch {
        return res.status(400).json({ error: 'invalid_archivedAt' })
      }
    }

    if (hasProductionNotes) {
      if (typeof body.productionNotes !== 'string' || body.productionNotes.length > 4000) {
        return res.status(400).json({ error: 'invalid_production_notes' })
      }
      next.productionNotes = body.productionNotes.trim()
    }

    if (hasPickupInstructions) {
      if (typeof body.pickupInstructions !== 'string' || body.pickupInstructions.length > 1000) return res.status(400).json({ error: 'invalid_pickup_instructions' })
      next.pickupInstructions = body.pickupInstructions.trim()
    }
    if (hasPickupReadyAt) {
      if (typeof body.pickupReadyAt !== 'string' || !Number.isFinite(Date.parse(body.pickupReadyAt))) return res.status(400).json({ error: 'invalid_pickup_ready_at' })
      next.pickupReadyAt = body.pickupReadyAt
    }
    if (hasPickupPickedUpAt) {
      if (typeof body.pickupPickedUpAt !== 'string' || !Number.isFinite(Date.parse(body.pickupPickedUpAt))) return res.status(400).json({ error: 'invalid_pickup_picked_up_at' })
      next.pickupPickedUpAt = body.pickupPickedUpAt
    }

    orders[idx] = next
    writeOrders(orders)
    const saved = orders[idx]
    // When tracking number is present after this PATCH, ask 17track to watch.
    if (saved.trackingNumber && (hasNumber || hasCarrier)) {
      void import('./tracking.mjs')
        .then((m) => m.maybeWatchAfterTrackingSave(saved))
        .catch((err) => console.warn('[orders] tracking watch hook failed', err))
    }
    return res.json({ order: withShipmentEmailStatus(saved, readShipmentEmailState()) })
  })

  app.delete('/api/orders/:id', requireAdmin, (req, res) => {
    const id = String(req.params.id || '')
    if (!id) return res.status(400).json({ error: 'invalid_id' })
    let orders
    try {
      orders = readOrders()
    } catch (err) {
      return handleCorrupt(res, err)
    }
    const next = orders.filter((o) => o.id !== id)
    if (next.length === orders.length) {
      return res.status(404).json({ error: 'not_found' })
    }
    writeOrders(next)
    return res.json({ ok: true })
  })
}
