import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FinishPurchaseDialog, PurchaseHistorySection } from './purchase-dialogs'

afterEach(cleanup)

describe('קנייה והיסטוריה', () => {
  it('סיום קנייה מאשר רק פריטים שנקנו', () => {
    const onFinish = vi.fn()
    render(<FinishPurchaseDialog doneCount={2} onClose={() => {}} onFinish={onFinish} />)
    fireEvent.click(screen.getByRole('button', { name: 'שמירת קנייה (2)' }))
    expect(onFinish).toHaveBeenCalledOnce()
  })

  it('היסטוריה מעתיקה קנייה לרשימה', () => {
    const onCopy = vi.fn()
    render(<PurchaseHistorySection archived={false} whoName={() => 'אהוד'}
      onCopy={onCopy}
      history={[{ id: 'p1', count: 1, by: 'ehud', items: [{ id: 'i1', text: 'חלב', qty: 2 }] }]} />)
    expect(screen.getByText(/חלב ×2/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'העתק לרשימה' }))
    expect(onCopy).toHaveBeenCalledOnce()
  })
})
