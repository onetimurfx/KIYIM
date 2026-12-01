import { BellOff, ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { orderNotices } from '../lib/notices'
import { useOrders } from '../lib/ordersStore'
import { usePickup } from '../lib/pickupStore'
import { t } from '../i18n'
import { BottomSheet } from './BottomSheet'

const when = (iso: string) => new Date(iso).toLocaleString('uz-UZ', { timeZone: 'Asia/Tashkent', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })

export function NotificationsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { orders } = useOrders()
  const pickup = usePickup()
  const notices = orderNotices(orders, pickup.orders)
  return (
    <BottomSheet open={open} onClose={onClose} title={t('home.notifications')}>
      {notices.length === 0 ? (
        <div className="flex flex-col items-center py-10 text-center">
          <div className="mb-3 grid size-14 place-items-center rounded-full bg-primary-soft text-primary-ink">
            <BellOff className="size-6" />
          </div>
          <p className="text-sm text-navy-soft">{t('home.notifications.empty')}</p>
        </div>
      ) : (
        <>
          <p className="mb-2 text-[12.5px] text-navy-soft">{t('notice.hint')}</p>
          <ul className="space-y-2.5">
            {notices.map((n) => (
              <li key={n.id}>
                <Link to={n.to} onClick={onClose} data-testid="notice" className="flex items-center gap-3 rounded-2xl glass-card px-4 py-3 active:scale-[0.99]">
                  <div className="min-w-0 flex-1">
                    <p className="text-[14.5px] font-bold leading-tight">{t(n.title)}</p>
                    <p className="mt-0.5 text-[12.5px] text-navy-soft">
                      {t(n.kind === 'cart' ? 'notice.cart' : 'notice.pickup')} · <span className="tabular-nums">{n.orderNumber}</span>
                    </p>
                    <p className="text-[12px] tabular-nums text-stone">{when(n.at)}</p>
                  </div>
                  <ChevronRight className="size-5 shrink-0 text-stone" />
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </BottomSheet>
  )
}
