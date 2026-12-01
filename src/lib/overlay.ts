/**
 * The modal layers open right now (bottom sheets, the photo viewer), newest last. Escape, Tab and Telegram's native
 * Back button act on the top layer only, and keyboard focus stays inside it.
 */
import { useEffect, useRef, useSyncExternalStore, type RefObject } from 'react'

interface Layer { close: () => void }

const stack: Layer[] = []
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}

/** Closes the top layer. False when nothing is open. */
export function closeTopLayer(): boolean {
  const top = stack[stack.length - 1]
  top?.close()
  return Boolean(top)
}

export const useLayerCount = () => useSyncExternalStore(subscribe, () => stack.length)

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])'

/** Tab and Shift+Tab go round the controls of `root` instead of leaving it for the page behind. */
function keepTabInside(e: KeyboardEvent, root: HTMLElement) {
  const items = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.tabIndex >= 0 && x.getClientRects().length > 0)
  const first = items[0]
  const last = items[items.length - 1]
  const at = document.activeElement
  const outside = at === root || !root.contains(at)
  const target = !first ? root : e.shiftKey ? (outside || at === first ? last : null) : outside ? first : at === last ? first : null
  if (!target) return
  e.preventDefault()
  target.focus()
}

/** While `open`: the page behind cannot scroll, focus moves into `panel` and returns to where it was on close. */
export function useModalLayer(open: boolean, onClose: () => void, panel: RefObject<HTMLElement | null>) {
  // read through a ref: a parent that passes a new function on every render must not re-open the layer (and steal focus)
  const close = useRef(onClose)
  close.current = onClose

  useEffect(() => {
    if (!open) return
    const layer: Layer = { close: () => close.current() }
    const prevFocus = document.activeElement as HTMLElement | null
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    stack.push(layer)
    emit()
    panel.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== layer) return
      if (e.key === 'Escape') layer.close()
      else if (e.key === 'Tab' && panel.current) keepTabInside(e, panel.current)
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      stack.splice(stack.indexOf(layer), 1)
      emit()
      document.body.style.overflow = prevOverflow
      prevFocus?.focus?.()
    }
  }, [open, panel])
}
