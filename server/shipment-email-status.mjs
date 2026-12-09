// Read-only summary of the existing email worker state. Never send mail here.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { readJsonFile } from './security.mjs'

const stateFile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../data/email/email-state.json')
export function shipmentEmailStatus(order, state, configured) {
  if (order.status !== 'shipped' || !order.trackingNumber) return { status: 'not_eligible' }
  if (state === undefined) return { status: 'unavailable' }
  const records = state?.orders
  const record = records && Object.hasOwn(records, order.id) ? records[order.id]?.shipment : null
  if (record?.sentAt) return { status: 'sent', sentAt: String(record.sentAt) }
  if (record?.skippedAt) return { status: 'skipped' }
  if (!order.paid || order.paid !== true || !order.id || !order.stripeSessionId) return { status: 'not_eligible' }
  if (!configured) return { status: 'disabled' }
  if (record?.nextAttemptAt || record?.lastError) return { status: 'retrying' }
  return { status: 'pending' }
}

export function readShipmentEmailState() {
  try {
    const state = readJsonFile(stateFile)
    if (state == null) return null
    if (typeof state !== 'object' || Array.isArray(state) || !state.orders || typeof state.orders !== 'object' || Array.isArray(state.orders)) return undefined
    return state
  } catch {
    // A missing/corrupt worker snapshot must never break the order list.
    return undefined
  }
}

export function withShipmentEmailStatus(order, state) {
  const configured = Boolean(String(process.env.RESEND_API_KEY || '').trim() && String(process.env.ORDER_FROM_EMAIL || '').trim())
  return { ...order, shipmentEmail: shipmentEmailStatus(order, state, configured) }
}
