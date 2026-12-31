import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { InstallDialog } from './install-dialog'

afterEach(cleanup)

describe('התקנת האפליקציה', () => {
  it('באנדרואיד מציג Chrome, סרטון אנדרואיד, התקנה עכשיו וסגירה', () => {
    const onClose = vi.fn()
    const onInstall = vi.fn()
    const { container } = render(
      <InstallDialog isIOS={false} canInstall onClose={onClose} onInstall={onInstall} />)
    expect(screen.getByText(/באנדרואיד/)).toBeInTheDocument()
    expect(screen.getByText(/pinhas-shopping\.pages\.dev/)).toBeInTheDocument()
    expect(screen.getByText(/Chrome/)).toBeInTheDocument()
    expect(screen.getByText(/שלוש הנקודות/)).toBeInTheDocument()
    expect(screen.getByText(/בחרו ״התקנת האפליקציה״/)).toBeInTheDocument()
    expect(screen.queryByText(/Safari/)).not.toBeInTheDocument()
    const video = container.querySelector('video')
    expect(video).toHaveAttribute('src', '/install-android-guide.mp4')
    expect(video).toHaveAttribute('poster', '/install-android-guide.png')
    expect(video).toHaveAttribute('aria-label', 'סרטון התקנה באנדרואיד')
    fireEvent.click(screen.getByRole('button', { name: 'התקנה עכשיו' }))
    expect(onInstall).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole('button', { name: 'סגירה' }))
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('באייפון מציג Safari, שיתוף, הוסף למסך הבית וסרטון אייפון בלבד', () => {
    const { container } = render(
      <InstallDialog isIOS canInstall={false} onClose={vi.fn()} onInstall={vi.fn()} />)
    expect(screen.getByText(/באייפון/)).toBeInTheDocument()
    expect(screen.getByText(/pinhas-shopping\.pages\.dev/)).toBeInTheDocument()
    expect(screen.getByText(/Safari/)).toBeInTheDocument()
    expect(screen.getByText(/כפתור השיתוף/)).toBeInTheDocument()
    expect(screen.getByText(/הוסף למסך הבית/)).toBeInTheDocument()
    expect(screen.queryByText(/Chrome/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'התקנה עכשיו' })).not.toBeInTheDocument()
    const video = container.querySelector('video')
    expect(video).toHaveAttribute('src', '/install-iphone-guide.mp4')
    expect(video).toHaveAttribute('poster', '/install-iphone-guide.png')
    expect(video).toHaveAttribute('aria-label', 'סרטון התקנה באייפון')
  })
})
