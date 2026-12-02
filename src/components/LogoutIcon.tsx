import { AppIcon } from '@/components/AppIcon'

export function LogoutIcon({ color, size = 19 }: { color: string; size?: number }) {
  return <AppIcon name="logout" color={color} size={size} />
}
