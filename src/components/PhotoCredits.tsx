import { Camera } from 'lucide-react'
import { allPhotos } from '../data/photos'

/** Credit for the demo photography (not required by the Unsplash License, shown as good practice). */
export function PhotoCredits() {
  const authors = new Map(allPhotos().map((p) => [p.author, p.page]))
  return (
    <details data-testid="photo-credits" className="glass-card mx-4 mt-4 rounded-2xl px-4 py-1 text-[13px] text-navy-soft">
      <summary className="flex min-h-11 cursor-pointer items-center gap-3 font-semibold">
        <Camera className="size-5 text-primary-ink" />
        Rasmlar manbasi
      </summary>
      <p className="mt-1 text-[12px]">Namuna suratlar Unsplash'dan (Unsplash License). Ular haqiqiy do'kon mahsulotlari emas.</p>
      <p className="mb-2 mt-1 flex flex-wrap gap-x-3">
        {[...authors].map(([author, page]) => (
          <a key={author} href={page} target="_blank" rel="noreferrer" className="inline-flex min-h-11 min-w-11 items-center underline underline-offset-2">
            {author}
          </a>
        ))}
      </p>
    </details>
  )
}
