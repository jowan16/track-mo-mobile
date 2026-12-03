import React, { act } from 'react'
import { afterEach, beforeAll, describe, expect, it, jest } from '@jest/globals'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const mockSetPreference = jest.fn<(value: string) => Promise<void>>()
let mockTheme = { authTheme: 'dark', resolvedTheme: 'light' }

jest.mock('@/context/ThemeContext', () => ({
  useAppTheme: () => ({ ...mockTheme, setPreference: (value: string) => mockSetPreference(value) }),
}))

jest.mock('react-native', () => {
  const ReactModule = require('react')
  return {
    Platform: { select: () => ({}) },
    StyleSheet: { create: (styles: unknown) => styles },
    View: ({ children }: { children?: React.ReactNode }) => ReactModule.createElement('div', null, children),
    Pressable: ({ children, onPress, accessibilityLabel, accessibilityState }: {
      children?: React.ReactNode; onPress?: () => void; accessibilityLabel?: string; accessibilityState?: { checked?: boolean }
    }) => ReactModule.createElement('button', {
      onClick: onPress, 'aria-label': accessibilityLabel, 'aria-checked': String(Boolean(accessibilityState?.checked)),
    }, children),
  }
})

type TestRoot = { render(node: React.ReactNode): void; unmount(): void }
let createRoot: (container: Element) => TestRoot
let host: HTMLDivElement
let root: TestRoot

beforeAll(() => {
  const { JSDOM } = require('jsdom') as { JSDOM: new (html: string, options: { url: string }) => { window: Window & typeof globalThis } }
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost' })
  Object.assign(globalThis, { window: dom.window, document: dom.window.document, navigator: dom.window.navigator })
  ;({ createRoot } = require('react-dom/client') as { createRoot: (container: Element) => TestRoot })
})

async function mount(surface: 'auth' | 'admin') {
  const { ThemeToggle } = require('@/components/theme-toggle')
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  await act(async () => { root.render(React.createElement(ThemeToggle, { surface })) })
  return host.querySelector('button') as HTMLButtonElement
}

afterEach(async () => {
  if (root) await act(async () => root.unmount())
  document.body.innerHTML = ''
  jest.clearAllMocks()
})

describe('ThemeToggle', () => {
  it('auth: shows the dark default and switches to light', async () => {
    mockTheme = { authTheme: 'dark', resolvedTheme: 'light' }
    const button = await mount('auth')
    expect(button.getAttribute('aria-checked')).toBe('true')
    expect(button.getAttribute('aria-label')).toMatch(/^Dark mode/)
    await act(async () => { button.click() })
    expect(mockSetPreference).toHaveBeenCalledWith('light')
  })

  it('admin: follows the saved preference and switches to dark', async () => {
    mockTheme = { authTheme: 'light', resolvedTheme: 'light' }
    const button = await mount('admin')
    expect(button.getAttribute('aria-checked')).toBe('false')
    expect(button.getAttribute('aria-label')).toMatch(/^Light mode/)
    await act(async () => { button.click() })
    expect(mockSetPreference).toHaveBeenCalledWith('dark')
  })

  it('auth and admin read different themes only until a theme is chosen', async () => {
    mockTheme = { authTheme: 'dark', resolvedTheme: 'light' }
    const auth = await mount('auth')
    expect(auth.getAttribute('aria-checked')).toBe('true')
    await act(async () => root.unmount())
    const admin = await mount('admin')
    expect(admin.getAttribute('aria-checked')).toBe('false')
  })
})
