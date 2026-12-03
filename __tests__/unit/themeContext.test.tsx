import React, { act } from 'react'
import { afterEach, beforeAll, describe, expect, it, jest } from '@jest/globals'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const mockGetItem = jest.fn<(key: string) => Promise<string | null>>()
const mockSetItem = jest.fn<(key: string, value: string) => Promise<void>>()

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: (key: string) => mockGetItem(key),
    setItem: (key: string, value: string) => mockSetItem(key, value),
  },
}))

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

function Probe() {
  const { useAppTheme } = require('@/context/ThemeContext')
  const { authTheme, resolvedTheme, hasChosenTheme, setPreference } = useAppTheme()
  return React.createElement(
    'div',
    null,
    React.createElement('span', { id: 'state' }, `${authTheme}|${resolvedTheme}|${String(hasChosenTheme)}`),
    React.createElement('button', { id: 'light', onClick: () => void setPreference('light') }, 'light'),
    React.createElement('button', { id: 'dark', onClick: () => void setPreference('dark') }, 'dark'),
  )
}

async function mount() {
  const { ThemeProvider } = require('@/context/ThemeContext')
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  await act(async () => {
    root.render(React.createElement(ThemeProvider, null, React.createElement(Probe)))
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

const state = () => host.querySelector('#state')?.textContent

afterEach(async () => {
  if (root) await act(async () => root.unmount())
  document.body.innerHTML = ''
  jest.clearAllMocks()
})

describe('ThemeProvider', () => {
  it('keeps the authentication screens dark until a theme is chosen', async () => {
    mockGetItem.mockResolvedValue(null)
    await mount()
    // authTheme | resolvedTheme (User/Admin default) | hasChosenTheme
    expect(state()).toBe('dark|light|false')
  })

  it('restores a saved light theme for every screen', async () => {
    mockGetItem.mockResolvedValue('light')
    await mount()
    expect(state()).toBe('light|light|true')
  })

  it('restores a saved dark theme for every screen', async () => {
    mockGetItem.mockResolvedValue('dark')
    await mount()
    expect(state()).toBe('dark|dark|true')
  })

  it('switches immediately and saves the choice', async () => {
    mockGetItem.mockResolvedValue(null)
    mockSetItem.mockResolvedValue(undefined)
    await mount()

    await act(async () => {
      host.querySelector<HTMLButtonElement>('#light')?.click()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    expect(state()).toBe('light|light|true')
    expect(mockSetItem).toHaveBeenCalledWith('trackmo-theme', 'light')

    await act(async () => {
      host.querySelector<HTMLButtonElement>('#dark')?.click()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    expect(state()).toBe('dark|dark|true')
    expect(mockSetItem).toHaveBeenLastCalledWith('trackmo-theme', 'dark')
  })

  it('renders nothing until the saved theme has been read (no flash of the wrong theme)', async () => {
    let release!: (value: string | null) => void
    mockGetItem.mockReturnValue(new Promise((resolve) => { release = resolve }))
    await mount()
    expect(host.innerHTML).toBe('')

    await act(async () => {
      release('dark')
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(state()).toBe('dark|dark|true')
  })

  it('falls back to the defaults if storage cannot be read', async () => {
    mockGetItem.mockRejectedValue(new Error('storage unavailable'))
    await mount()
    expect(state()).toBe('dark|light|false')
  })
})
