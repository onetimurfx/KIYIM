import { MapPin } from 'lucide-react'
import { settings } from '../data/catalog'
import { t } from '../i18n'

/** Where the customer collects a pickup order: address, hours and phone exactly as the shop entered them in its settings. */
export function StoreInfo({ className = '' }: { className?: string }) {
  const p = settings.pickup
  const rows = p
    ? ([[t('store.address'), p.storeAddress], [t('store.hours'), p.storeHours], [t('store.phone'), p.storePhone]] as const).filter(([, v]) => v)
    : []
  if (rows.length === 0) return null
  return (
    <section data-testid="store-info" className={`rounded-[26px] glass-card p-4 text-[14px] ${className}`}>
      <h2 className="flex items-center gap-2 text-[13px] font-extrabold uppercase tracking-wider text-stone" style={{ fontFamily: 'var(--font-sans)' }}>
        <MapPin className="size-4 text-primary-ink" />
        {t('store.title')}
      </h2>
      <dl className="mt-2.5 space-y-1.5">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4">
            <dt className="shrink-0 text-navy-soft">{k}</dt>
            <dd className="min-w-0 select-text break-words text-right font-semibold">{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
