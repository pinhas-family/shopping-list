import { useState, type ClipboardEvent, type FormEvent, type RefObject } from 'react'
import { Combo, DateCombo } from '../../shared/ui/combo'
import { CATEGORIES } from '../../shared/model'
import type { HistorySuggestion } from '../history-suggestions/history-suggestions'

export function AddForm(props: {
  inputRef: RefObject<HTMLInputElement | null>
  hasSpeech: boolean
  listening: boolean
  newText: string
  newCat: string
  newDue: string
  optionsActive: boolean
  suggestions: HistorySuggestion[]
  onSubmit: (e: FormEvent) => void
  onText: (v: string) => void
  onPaste: (e: ClipboardEvent<HTMLInputElement>) => void
  onDictation: () => void
  onSuggestion: (s: HistorySuggestion) => void
  onCategory: (cat: string) => void
  onDue: (due: string) => void
}) {
  const [optionsOpen, setOptionsOpen] = useState(false)
  return (
    <form className={'add-form card' + (props.hasSpeech ? ' has-mic' : '')} onSubmit={props.onSubmit}>
      <input ref={props.inputRef} className="add-input" type="text"
        placeholder='למשל: חלב גבינה'
        aria-label="פריטים לקנייה, אפשר בלי פסיקים"
        autoComplete="off" enterKeyHint="done" value={props.newText}
        onChange={(e) => props.onText(e.target.value)}
        onPaste={props.onPaste} />
      {props.hasSpeech && (
        <button type="button" className={props.listening ? 'mic on' : 'mic'}
          aria-label={props.listening ? 'הפסקת הקלטה' : 'הוספה בדיבור'}
          onClick={props.onDictation}>
          {props.listening ? '■' : (
            <svg viewBox="0 0 24 24" aria-hidden="true" fill="none"
              stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <rect x="9" y="3" width="6" height="12" rx="3" />
              <path d="M5 11v1a7 7 0 0 0 14 0v-1M12 19v3" />
            </svg>
          )}
        </button>
      )}
      <button type="button"
        className={'add-options-btn' + (optionsOpen || props.optionsActive ? ' on' : '')}
        aria-expanded={optionsOpen} aria-controls="add-options-panel"
        aria-label="אפשרויות: קטגוריה ותאריך יעד"
        title="אפשרויות: קטגוריה ותאריך יעד"
        onClick={() => setOptionsOpen((open) => !open)}>
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none"
          stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
          <circle cx="15" cy="7" r="2" />
          <circle cx="9" cy="17" r="2" />
        </svg>
        {props.optionsActive && <span className="add-options-dot" aria-hidden="true" />}
      </button>
      <button className="primary add-btn" type="submit"
        aria-label="הוספה" title="הוספה">
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none"
          stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
          <path d="M12 5v14M5 12h14" />
        </svg>
      </button>
      {props.suggestions.length > 0 && (
        <div className="history-suggestions" role="group"
          aria-label="הצעות מההיסטוריה של משק הבית שלי">
          <span className="history-suggestions-title">מההיסטוריה של משק הבית שלי</span>
          <div className="history-suggestion-chips">
            {props.suggestions.map((suggestion) => (
              <button key={suggestion.text} type="button"
                className="history-suggestion"
                aria-label={`הוספת ${suggestion.text} מההיסטוריה`}
                onClick={() => props.onSuggestion(suggestion)}>
                <span>{suggestion.text}</span>
                <small>{suggestion.cat}</small>
              </button>
            ))}
          </div>
        </div>
      )}
      {optionsOpen && (
        <div className="add-options-panel" id="add-options-panel">
        <div className="add-option-row">
          <span>קטגוריה:</span>
          <Combo id="newCat" label="קטגוריה בהוספה" title="בחירת קטגוריה"
            value={props.newCat}
            options={CATEGORIES.map((c) => ({ value: c, label: c }))}
            onChange={props.onCategory} />
        </div>
        <div className="add-option-row">
          <span>לקנות עד:</span>
          <DateCombo id="newDue" label="תאריך יעד בהוספה" title="לקנות עד מתי?"
            value={props.newDue} onChange={props.onDue} />
        </div>
        </div>
      )}
    </form>
  )
}
