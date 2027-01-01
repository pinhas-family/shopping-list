import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { PopupHead } from './dialog'

export interface ComboOption {
  value: string
  label: string
  hint?: string
}

function Chevron() {
  return (
    <span className="combo-chevron" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"
        strokeLinecap="round" strokeLinejoin="round">
        <path d="m7 10 5 5 5-5" />
      </svg>
    </span>
  )
}

// One custom modern combo everywhere (Ehud, 2026-12-25). The closed control
// and the open choice window are both ours, styled like the other popups,
// instead of the plain system select window.
export function Combo({ id, label, title, value, options, onChange, className = '' }: {
  id?: string
  label: string
  title: string
  value: string
  options: ComboOption[]
  onChange: (value: string) => void
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const rawId = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const titleId = `comboTitle-${rawId}`
  const selectedRef = useRef<HTMLButtonElement | null>(null)
  const selected = options.find((o) => o.value === value)

  useEffect(() => {
    if (open) selectedRef.current?.focus()
  }, [open])

  return (
    <>
      <button type="button" id={id} className={`combo custom-combo ${className}`.trim()}
        aria-label={label} aria-haspopup="dialog" aria-expanded={open}
        data-value={value} onClick={() => setOpen(true)}>
        <span className="combo-value">{selected?.label ?? value}</span>
        <Chevron />
      </button>
      {open && (
        <div className="overlay combo-overlay" onClick={() => setOpen(false)}
          onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false) }}>
          <div className="verify card combo-popup" role="dialog" aria-modal="true"
            aria-labelledby={titleId} onClick={(e) => e.stopPropagation()}>
            <PopupHead id={titleId} title={title} onClose={() => setOpen(false)} />
            <div className="combo-options" role="listbox" aria-label={label}>
              {options.map((option) => {
                const isSelected = option.value === value
                return (
                  <button key={option.value} type="button" role="option"
                    ref={isSelected ? selectedRef : undefined}
                    aria-selected={isSelected}
                    className={'combo-option' + (isSelected ? ' selected' : '')}
                    onClick={() => { setOpen(false); onChange(option.value) }}>
                    <span className="combo-option-mark" aria-hidden="true">
                      {isSelected ? '✓' : ''}
                    </span>
                    <span className="combo-option-text">
                      <span className="combo-option-label">{option.label}</span>
                      {option.hint && <span className="combo-option-hint">{option.hint}</span>}
                    </span>
                    {isSelected && <span className="combo-selected-badge">נבחר</span>}
                  </button>
                )
              })}
            </div>
            <div className="verify-actions combo-actions">
              <button type="button" className="ghost-btn" onClick={() => setOpen(false)}>
                ביטול
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

const pad = (n: number) => String(n).padStart(2, '0')
export const dateValue = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const parseDate = (value: string) => {
  const [y, m, d] = value.split('-').map(Number)
  return y && m && d ? new Date(y, m - 1, d) : null
}
const addDays = (d: Date, days: number) => {
  const next = new Date(d)
  next.setDate(next.getDate() + days)
  return next
}

// Due-date combo with our own modern calendar popup, not the system picker.
export function DateCombo({ id, label, title, value, onChange, className = '', children }: {
  id?: string
  label: string
  title: string
  value: string
  onChange: (value: string) => void
  className?: string
  children?: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const [month, setMonth] = useState(() => {
    const base = parseDate(value) ?? new Date()
    return new Date(base.getFullYear(), base.getMonth(), 1)
  })
  const rawId = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const titleId = `dateComboTitle-${rawId}`
  const today = new Date()
  const todayStr = dateValue(today)
  const selected = parseDate(value)
  const display = children ?? (selected
    ? selected.toLocaleDateString('he-IL', { weekday: 'short', day: 'numeric', month: 'numeric', year: 'numeric' })
    : 'ללא תאריך')

  const openPopup = () => {
    const base = parseDate(value) ?? new Date()
    setMonth(new Date(base.getFullYear(), base.getMonth(), 1))
    setOpen(true)
  }
  const choose = (next: string) => { setOpen(false); onChange(next) }
  const firstDay = new Date(month.getFullYear(), month.getMonth(), 1)
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
  const cells: (Date | null)[] = [
    ...Array.from({ length: firstDay.getDay() }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) =>
      new Date(month.getFullYear(), month.getMonth(), i + 1)),
  ]
  const quick: ComboOption[] = [
    { value: todayStr, label: 'היום' },
    { value: dateValue(addDays(today, 1)), label: 'מחר' },
    { value: dateValue(addDays(today, 7)), label: 'בעוד שבוע' },
    { value: '', label: 'ללא תאריך' },
  ]

  return (
    <>
      <button type="button" id={id} className={`combo custom-combo date-combo ${className}`.trim()}
        aria-label={label} aria-haspopup="dialog" aria-expanded={open}
        data-value={value} onClick={openPopup}>
        <span className="combo-value">{display}</span>
        <Chevron />
      </button>
      {open && (
        <div className="overlay combo-overlay" onClick={() => setOpen(false)}
          onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false) }}>
          <div className="verify card combo-popup date-popup" role="dialog" aria-modal="true"
            aria-labelledby={titleId} onClick={(e) => e.stopPropagation()}>
            <PopupHead id={titleId} title={title} onClose={() => setOpen(false)} />
            <div className="date-quick" role="listbox" aria-label={label}>
              {quick.map((option) => (
                <button key={option.label} type="button" role="option"
                  aria-selected={option.value === value}
                  className={'date-quick-btn' + (option.value === value ? ' selected' : '')}
                  onClick={() => choose(option.value)}>
                  {option.label}
                </button>
              ))}
            </div>
            <div className="calendar-head">
              <button type="button" className="calendar-nav" aria-label="חודש קודם"
                onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}>
                ›
              </button>
              <strong>
                {month.toLocaleDateString('he-IL', { month: 'long', year: 'numeric' })}
              </strong>
              <button type="button" className="calendar-nav" aria-label="חודש הבא"
                onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}>
                ‹
              </button>
            </div>
            <div className="calendar-week" aria-hidden="true">
              {['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'].map((d) => <span key={d}>{d}</span>)}
            </div>
            <div className="calendar-grid">
              {cells.map((day, i) => day ? (
                <button key={dateValue(day)} type="button"
                  className={'calendar-day' +
                    (dateValue(day) === value ? ' selected' : '') +
                    (dateValue(day) === todayStr ? ' today' : '')}
                  aria-label={day.toLocaleDateString('he-IL',
                    { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
                  aria-pressed={dateValue(day) === value}
                  onClick={() => choose(dateValue(day))}>
                  {day.getDate()}
                </button>
              ) : <span key={`empty-${i}`} />)}
            </div>
            <div className="verify-actions combo-actions">
              <button type="button" className="ghost-btn" onClick={() => setOpen(false)}>
                ביטול
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
