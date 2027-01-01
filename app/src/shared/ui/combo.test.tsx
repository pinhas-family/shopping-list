import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { Combo } from './combo'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
const stylesCss = readFileSync(join(process.cwd(), 'src/shared/styles.css'), 'utf8')

describe('Combo scroll', () => {
  it('many lists: last option reachable and selectable, options area scrolls', () => {
    const onChange = vi.fn()
    const options = Array.from({ length: 12 }, (_, i) => ({ value: 'l' + i, label: 'רשימה ' + (i + 1) }))
    render(<Combo label="בחירת רשימה" title="בחירת רשימה" value="l0" options={options} onChange={onChange} />)
    fireEvent.click(screen.getByLabelText('בחירת רשימה'))
    const box = screen.getByRole('listbox', { name: 'בחירת רשימה' })
    expect(box.querySelectorAll('[role="option"]')).toHaveLength(12)
    fireEvent.click(screen.getByRole('option', { name: /רשימה 12/ }))
    expect(onChange).toHaveBeenCalledWith('l11')
    expect(stylesCss).toMatch(/\.combo-options\{[^}]*overflow-y:auto/)
    expect(stylesCss).toMatch(/\.combo-options\{[^}]*max-height:/)
  })
})
