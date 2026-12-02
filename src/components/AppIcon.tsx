import { SymbolView, type SymbolViewProps } from 'expo-symbols'
import type { ColorValue, StyleProp, ViewStyle } from 'react-native'

type PlatformNames = Required<Pick<Exclude<SymbolViewProps['name'], string>, 'ios' | 'android'>>

const icons = {
  'add': { ios: 'plus', android: 'add' },
  'close': { ios: 'xmark', android: 'close' },
  'check': { ios: 'checkmark', android: 'check' },
  'back': { ios: 'chevron.left', android: 'chevron_left' },
  'forward': { ios: 'chevron.right', android: 'chevron_right' },
  'external': { ios: 'arrow.up.right', android: 'north_east' },
  'menu': { ios: 'line.3.horizontal', android: 'menu' },
  'search': { ios: 'magnifyingglass', android: 'search' },
  'archive': { ios: 'archivebox', android: 'archive' },
  'edit': { ios: 'pencil', android: 'edit' },
  'scan-receipt': { ios: 'doc.viewfinder', android: 'document_scanner' },
  'camera': { ios: 'camera', android: 'photo_camera' },
  'gallery': { ios: 'photo', android: 'photo_library' },
  'warning': { ios: 'exclamationmark.triangle', android: 'warning' },
  'error': { ios: 'exclamationmark.circle', android: 'error' },
  'refresh': { ios: 'arrow.clockwise', android: 'refresh' },
  'logout': { ios: 'arrow.right.square', android: 'logout' },
  'home': { ios: 'house', android: 'home' },
  'users': { ios: 'person.2', android: 'group' },
  'categories': { ios: 'square.grid.2x2', android: 'category' },
  'chart': { ios: 'chart.bar.xaxis', android: 'monitoring' },
  'trending-up': { ios: 'chart.line.uptrend.xyaxis', android: 'trending_up' },
  'receipt': { ios: 'receipt', android: 'receipt_long' },
  'wallet': { ios: 'wallet.bifold', android: 'account_balance_wallet' },
  'piggy-bank': { ios: 'banknote', android: 'savings' },
  'mail': { ios: 'envelope', android: 'mail' },
  'lock': { ios: 'lock', android: 'lock' },
  'person': { ios: 'person', android: 'person' },
  'settings': { ios: 'gearshape', android: 'settings' },
  'education': { ios: 'graduationcap', android: 'school' },
  'borrowing': { ios: 'creditcard', android: 'credit_card' },
  'insurance': { ios: 'shield', android: 'shield' },
  'quiz': { ios: 'brain.head.profile', android: 'quiz' },
  'puzzle': { ios: 'square.grid.2x2', android: 'grid_view' },
  'trophy': { ios: 'trophy', android: 'emoji_events' },
  'star': { ios: 'star', android: 'star' },
  'target': { ios: 'scope', android: 'track_changes' },
  'swipe': { ios: 'arrow.up.and.down', android: 'swap_vert' },
  'tip': { ios: 'lightbulb', android: 'lightbulb' },
  'audit': { ios: 'list.bullet.clipboard', android: 'assignment' },
  'light': { ios: 'sun.max', android: 'light_mode' },
  'dark': { ios: 'moon', android: 'dark_mode' },
  'remove': { ios: 'minus', android: 'remove' },
  'suspend': { ios: 'nosign', android: 'block' },
  'expenses': { ios: 'arrow.up.right', android: 'north_east' },
} satisfies Record<string, PlatformNames>

export type AppIconName = keyof typeof icons

type IconProps = {
  color: ColorValue
  size?: number
  style?: StyleProp<ViewStyle>
}

export function AppIcon({ name, ...props }: IconProps & { name: AppIconName }) {
  return <PlatformIcon names={icons[name]} {...props} />
}

export function PlatformIcon({ names, color, size = 20, style }: IconProps & { names: PlatformNames }) {
  return (
    <SymbolView
      name={{ ...names, web: names.android }}
      tintColor={color}
      size={size}
      style={style}
      weight="medium"
      aria-hidden
      accessible={false}
      importantForAccessibility="no-hide-descendants"
    />
  )
}
