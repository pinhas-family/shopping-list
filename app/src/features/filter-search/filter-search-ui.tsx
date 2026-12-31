import type { RefObject } from 'react'


export function FilterSearchBar(props: {
  filterActive: boolean
  showFilter: boolean
  showSearch: boolean
  searchText: string
  searchQuery: string
  searchRef: RefObject<HTMLInputElement | null>
  onOpenFilter: () => void
  onToggleSearch: () => void
  onSearchText: (v: string) => void
  onClearSearch: () => void
}) {
  return (
    <>
      <div className="list-filters">
        <button type="button"
          className={'filter-button' + (props.filterActive ? ' on' : '')}
          aria-haspopup="dialog" aria-expanded={props.showFilter}
          aria-label={props.filterActive ? 'פילטר פעיל' : 'פילטר'}
          onClick={props.onOpenFilter}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
            strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 5h16M7 12h10m-7 7h4" />
          </svg>
          פילטר
          {props.filterActive && <span className="filter-active" aria-hidden="true">פעיל</span>}
        </button>
        <button type="button"
          className={'filter-button' + (props.searchQuery ? ' on' : '')}
          aria-expanded={props.showSearch} aria-label="חיפוש"
          onClick={props.onToggleSearch}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
            strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7" /><path d="m20 20-3.8-3.8" />
          </svg>
          חיפוש
        </button>
      </div>
      {props.showSearch && (
        <div className="list-search">
          <input ref={props.searchRef} type="search" value={props.searchText}
            aria-label="חיפוש ברשימה" placeholder="חיפוש ברשימה…"
            onChange={(e) => props.onSearchText(e.target.value)} />
          {props.searchText && (
            <button type="button" aria-label="נקה חיפוש" onClick={props.onClearSearch}>✕</button>
          )}
        </div>
      )}
    </>
  )
}

