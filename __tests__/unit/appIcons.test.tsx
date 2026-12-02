import { describe, expect, it, jest } from '@jest/globals'
import type { ReactNode } from 'react'

import { AppIcon } from '@/components/AppIcon'
import { CategoryIcon } from '@/components/CategoryIcon'

const { renderToStaticMarkup } = require('react-dom/server') as {
  renderToStaticMarkup: (node: ReactNode) => string
}

jest.mock('expo-symbols', () => ({
  SymbolView: ({ name, 'aria-hidden': hidden }: {
    name: { ios: string; android: string; web: string }
    'aria-hidden': boolean
  }) => <span data-ios={name.ios} data-android={name.android} data-web={name.web} aria-hidden={hidden} />,
}))

jest.mock('expo-image', () => ({
  Image: ({ source }: { source: { uri: string } }) => <img src={source.uri} alt="" />,
}))

jest.mock('react-native', () => ({
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}))

describe('shared icons', () => {
  it('maps the same action across platforms and hides its decorative glyph', () => {
    const markup = renderToStaticMarkup(<AppIcon name="archive" color="#0f766e" />)
    expect(markup).toContain('data-ios="archivebox"')
    expect(markup).toContain('data-android="archive"')
    expect(markup).toContain('data-web="archive"')
    expect(markup).toContain('aria-hidden="true"')
  })

  it('keeps legacy saved category keys equivalent to their current keys', () => {
    expect(renderToStaticMarkup(<CategoryIcon icon="restaurant" />))
      .toBe(renderToStaticMarkup(<CategoryIcon icon="utensils" />))
  })

  it('keeps custom category images and the generic icon for unrecognized keys', () => {
    expect(renderToStaticMarkup(<CategoryIcon icon="custom:https://example.test/category.png" />))
      .toContain('src="https://example.test/category.png"')
    expect(renderToStaticMarkup(<CategoryIcon icon="unknown-category" />))
      .toContain('data-web="category"')
  })
})
