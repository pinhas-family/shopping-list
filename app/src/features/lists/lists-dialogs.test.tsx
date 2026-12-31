import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ListsDialog, NewListDialog } from './lists-dialogs'

afterEach(cleanup)

describe('רשימות', () => {
  it('חלון רשימות פותח רשימה חדשה ונסגר', () => {
    const onClose = vi.fn()
    const onNewList = vi.fn()
    render(<ListsDialog activeRows={<li>הרשימה הראשית</li>} archivedRows={null}
      hasArchived={false} onClose={onClose} onNewList={onNewList} />)
    fireEvent.click(screen.getByRole('button', { name: /רשימה חדשה/ }))
    expect(onNewList).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole('button', { name: 'סגירת החלון' }))
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('רשימה חדשה שולחת שם', () => {
    const onSubmit = vi.fn((e) => e.preventDefault())
    render(<NewListDialog value="קניות לשבת" onValue={() => {}}
      onClose={() => {}} onSubmit={onSubmit} />)
    fireEvent.click(screen.getByRole('button', { name: 'יצירה' }))
    expect(onSubmit).toHaveBeenCalledOnce()
  })
})
