/**
 * What the bell on the Home screen shows: the latest state of this customer's own orders, newest change first.
 * Nothing is invented: no order, no notice.
 */
import type { Key } from '../i18n/uz'
import type { Order } from './orders'
import { STATUS_LABEL, type PickupOrder } from './pickup'

export interface Notice {
  id: string
  kind: 'cart' | 'pickup'
  to: string
  orderNumber: string
  title: Key
  at: string
}

export const MAX_NOTICES = 20

export function orderNotices(orders: Order[], pickups: PickupOrder[]): Notice[] {
  const cart = orders
    .filter((o) => o.sync === 'server')
    .map((o): Notice => ({ id: o.id, kind: 'cart', to: `/buyurtma/${o.id}`, orderNumber: o.ref, title: `order.headline.${o.status ?? 'new'}`, at: o.updatedAt ?? o.createdAt }))
  const pickup = pickups.map((o): Notice => ({ id: o.id, kind: 'pickup', to: `/tezkor-buyurtma/${o.id}`, orderNumber: o.orderNumber, title: STATUS_LABEL[o.status], at: o.updatedAt }))
  return [...cart, ...pickup].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, MAX_NOTICES)
}
