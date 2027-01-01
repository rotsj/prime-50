import { useEffect, useRef, type ReactNode } from 'react'
import { Minus, Plus, X } from 'lucide-react'
import { exercises } from './exercises'
import type { Settings } from './storage'

export type PageProps = { settings: Settings; update: (s: Partial<Settings>) => void }
export const lookup = Object.fromEntries(exercises.map((x) => [x.id, x]))
export const clock = (sec: number) =>
  [Math.floor(sec / 60), sec % 60].map((x) => String(x).padStart(2, '0')).join(':')

export function Modal({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="dialog-inner">
        <div className="row">
          <h2>{title}</h2>
          <button className="icon subtle" aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export function Stepper({
  label,
  value,
  min,
  max,
  onChange,
  step = 1,
  time = false,
}: {
  label: string
  value: number
  min: number
  max: number
  onChange: (x: number) => void
  step?: number
  time?: boolean
}) {
  return (
    <div className="stepper">
      <button
        className="icon"
        aria-label={'Decrease ' + label}
        disabled={value <= min}
        onClick={() => onChange(Math.max(min, value - step))}
      >
        <Minus />
      </button>
      <output aria-label={label}>{time ? clock(value) : value}</output>
      <button
        className="icon"
        aria-label={'Increase ' + label}
        disabled={value >= max}
        onClick={() => onChange(Math.min(max, value + step))}
      >
        <Plus />
      </button>
    </div>
  )
}
