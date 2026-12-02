import { AppIcon } from '@/components/AppIcon'
import { LogoutIcon } from '@/components/LogoutIcon'
import React, { createContext, useContext, useState } from 'react'
import {
  Image,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { router, usePathname } from 'expo-router'
import { useAuth } from '@/context/AuthContext'
import { useAppTheme } from '@/context/ThemeContext'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

type DrawerContextType = {
  openDrawer: () => void
}

const DrawerContext = createContext<DrawerContextType | null>(null)

export function useUserDrawer() {
  const context = useContext(DrawerContext)

  if (!context) {
    throw new Error('useUserDrawer must be used inside UserDrawerProvider')
  }

  return context
}

export function UserDrawerProvider({
  children,
}: {
  children: React.ReactNode
}) {
  const [visible, setVisible] = useState(false)
  const insets = useSafeAreaInsets()
  const { profile, signOut } = useAuth()
  const pathname = usePathname()
  const { resolvedTheme } = useAppTheme()
  const dark = resolvedTheme === 'dark'
  const styles = makeStyles(dark)

  const closeDrawer = () => setVisible(false)

  const navigate = (path: string) => {
    closeDrawer()
    router.push(path as any)
  }

  const isMenuItemActive = (path: string) => {
    const target = path.replace('/(user)', '')
    const current = pathname.replace('/(user)', '') || '/'
    if (!target || target === '/') return current === '/'
    return current === target || current.startsWith(`${target}/`)
  }

  const handleMenuPress = (label: string, path: string, available: boolean) => {
    if (available) {
      navigate(path)
      return
    }

    Alert.alert(
      label,
      `${label} is not available yet. We'll add this screen next.`,
    )
  }

  const handleSignOut = () => {
    closeDrawer()

    Alert.alert('Log out', 'Are you sure you want to log out?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Log out',
        style: 'destructive',
        onPress: async () => {
          try {
            await signOut()
            router.replace('/(auth)/login')
          } catch (error) {
            Alert.alert(
              'Log out failed',
              error instanceof Error
                ? error.message
                : 'Unable to log out. Please try again.',
            )
          }
        },
      },
    ])
  }

  const menuItems = [
    {
      label: 'Dashboard',
      icon: 'home',
      path: '/(user)',
      available: true,
    },
    {
      label: 'Budgets',
      icon: 'wallet',
      path: '/(user)/budgets',
      available: true,
    },
    {
      label: 'Expenses',
      icon: 'receipt',
      path: '/(user)/expenses',
      available: true,
    },
    {
      label: 'Savings',
      icon: 'piggy-bank',
      path: '/(user)/savings',
      available: true,
    },
    {
      label: 'Reports',
      icon: 'chart',
      path: '/(user)/reports',
      available: true,
    },
    {
      label: 'Financial Literacy',
      icon: 'education',
      path: '/(user)/learn',
      available: true,
    },
    {
      label: 'Archive',
      icon: 'archive',
      path: '/(user)/archive',
      available: true,
    },
    {
      label: 'Settings',
      icon: 'settings',
      path: '/(user)/settings',
      available: true,
    },
  ] as const

  return (
    <DrawerContext.Provider value={{ openDrawer: () => setVisible(true) }}>
      {children}

      <Modal
        visible={visible}
        transparent
        animationType="fade"
        onRequestClose={closeDrawer}
        statusBarTranslucent
      >
        <View style={styles.overlay}>
          <Pressable accessibilityRole="button"
            style={styles.backdrop}
            onPress={closeDrawer}
            accessibilityLabel="Close navigation menu"
          />

          <View accessibilityViewIsModal style={[styles.drawer, { paddingTop: Math.max(insets.top, 16) + 12, paddingBottom: Math.max(insets.bottom, 12) + 12 }]}>
            {/* BRAND */}

            <View style={styles.brandHeader}>
              <View style={styles.brandMark}>
                <Image source={require('../../assets/images/trackmo-mark.png')} style={{ width: 38, height: 38 }} resizeMode="contain" />
              </View>

              <Text style={styles.brandName}>Track Mo, Pake Ko!</Text>

              <Pressable
                onPress={closeDrawer}
                style={styles.closeButton}
                accessibilityRole="button"
                accessibilityLabel="Close menu"
              >
                <AppIcon name="close" color={styles.closeText.color} size={22} />
              </Pressable>
            </View>

            <View style={styles.separator} />

            {/* NAVIGATION */}

            <ScrollView
              style={styles.menuScroll}
              contentContainerStyle={styles.menuContent}
              showsVerticalScrollIndicator={false}
            >
              {menuItems.map((item) => (
                <Pressable
                  key={item.label}
                  style={({ pressed }) => [
                    styles.menuItem,
                    isMenuItemActive(item.path) && styles.activeMenuItem,
                    pressed && styles.menuItemPressed,
                  ]}
                  onPress={() =>
                    handleMenuPress(item.label, item.path, item.available)
                  }
                  accessibilityRole="button"
                  accessibilityState={{ selected: isMenuItemActive(item.path) }}
                >
                  <View
                    style={styles.menuIconSlot}
                    accessibilityElementsHidden
                    importantForAccessibility="no-hide-descendants"
                  >
                    <AppIcon
                      name={item.icon}
                      size={18}
                      color={isMenuItemActive(item.path) ? '#0f766e' : (dark ? '#a0ada7' : '#4b5754')}
                    />
                  </View>
                  <Text
                    style={[
                      styles.menuText,
                      isMenuItemActive(item.path) && styles.activeMenuText,
                    ]}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>

            {/* ACCOUNT FOOTER */}

            <View style={styles.accountFooter}>
              <View style={styles.separator} />
              <View style={styles.accountSummary}>
                <View style={styles.accountAvatar}>
                  <Text style={styles.accountAvatarText}>
                    {(profile?.full_name || 'User').trim().charAt(0).toUpperCase()}
                  </Text>
                </View>
                <View style={styles.accountInfo}>
                  <Text style={styles.signedInLabel}>PERSONAL ACCOUNT</Text>
                  <Text style={styles.profileName} numberOfLines={1}>
                    {profile?.full_name || 'User'}
                  </Text>
                </View>
              </View>

              <Pressable
                style={({ pressed }) => [
                  styles.logoutButton,
                  pressed && styles.logoutPressed,
                ]}
                onPress={handleSignOut}
                accessibilityRole="button"
                accessibilityLabel="Log out of Track Mo"
              >
                <View style={styles.logoutIconBox}>
                  <LogoutIcon color={styles.logoutIcon.color} size={18} />
                </View>
                <Text style={styles.logoutText}>Log out</Text>
                <AppIcon name="forward" color={styles.logoutChevron.color} size={16} />
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </DrawerContext.Provider>
  )
}

export function UserMenuButton() {
  const { openDrawer } = useUserDrawer()
  const { resolvedTheme } = useAppTheme()
  const styles = makeStyles(resolvedTheme === 'dark')

  return (
    <Pressable
      onPress={openDrawer}
      style={styles.menuButton}
      accessibilityRole="button"
      accessibilityLabel="Open navigation menu"
    >
      <AppIcon name="menu" color={styles.menuButtonText.color} size={22} />
    </Pressable>
  )
}

function makeStyles(dark: boolean) {
  const palette = {
    drawer: dark ? '#151f1b' : '#ffffff',
    text: dark ? '#f1f5f3' : '#14201c',
    muted: dark ? '#a0ada7' : '#4b5754',
    border: dark ? '#34423c' : '#e8eeeb',
    subtle: dark ? '#26332e' : '#f1f5f3',
    active: dark ? '#173d37' : '#e6f4f1',
    pressed: dark ? '#26332e' : '#f1f5f3',
    brand: '#0f766e',
    dangerBg: dark ? '#3a2423' : '#fff1f0',
    dangerPressed: dark ? '#4a2b29' : '#ffe2df',
    danger: dark ? '#ffafa5' : '#b64b45',
  }
  return StyleSheet.create({
  overlay: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: 'rgba(10, 20, 17, 0.42)',
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
  },
  drawer: {
    width: '84%',
    maxWidth: 360,
    height: '100%',
    minHeight: 0,
    backgroundColor: palette.drawer,
    paddingHorizontal: 18,
    zIndex: 1,
  },
  brandHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 22,
  },
  brandMark: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: '#E6F4ED',
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandMarkText: {
    color: '#ffffff',
    fontSize: 24,
    fontWeight: '800',
  },
  brandName: {
    flex: 1,
    color: palette.text,
    fontSize: 15,
    fontWeight: '800',
    marginLeft: 11,
  },
  closeButton: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: palette.subtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    color: palette.muted,
    fontSize: 25,
    lineHeight: 29,
  },
  separator: {
    height: 1,
    backgroundColor: palette.border,
  },
  menuScroll: {
    flex: 1,
    minHeight: 0,
    marginTop: 14,
  },
  menuContent: {
    gap: 6,
    paddingBottom: 20,
  },
  menuItem: {
    minHeight: 49,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingHorizontal: 13,
    borderRadius: 11,
  },
  activeMenuItem: {
    backgroundColor: palette.active,
  },
  menuItemPressed: {
    backgroundColor: palette.subtle,
  },
  menuIconSlot: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuText: {
    color: palette.text,
    fontSize: 15,
    fontWeight: '600',
  },
  activeMenuText: {
    color: '#0f766e',
    fontWeight: '800',
  },
  accountFooter: {
    paddingTop: 15,
  },
  accountSummary: {
    marginTop: 14,
    marginBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    borderRadius: 16,
    backgroundColor: palette.subtle,
    padding: 11,
  },
  accountAvatar: {
    width: 41,
    height: 41,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: dark ? '#204d43' : '#d9f3e8',
  },
  accountAvatarText: {
    color: dark ? '#c5ffea' : '#0f766e',
    fontSize: 18,
    fontWeight: '900',
  },
  accountInfo: {
    flex: 1,
    minWidth: 0,
  },
  signedInLabel: {
    color: palette.muted,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  profileName: {
    color: palette.text,
    fontSize: 15,
    fontWeight: '800',
    marginTop: 4,
  },
  logoutButton: {
    minHeight: 54,
    borderRadius: 15,
    backgroundColor: dark ? '#302727' : '#fffbfa',
    borderWidth: 1,
    borderColor: dark ? '#64423f' : '#f1dcd8',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    gap: 11,
  },
  logoutPressed: {
    backgroundColor: palette.dangerPressed,
  },
  logoutIconBox: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.dangerBg,
  },
  logoutIcon: {
    color: palette.danger,
    fontSize: 22,
    fontWeight: '900',
  },
  logoutText: {
    color: palette.danger,
    fontSize: 15,
    fontWeight: '800',
    flex: 1,
  },
  logoutChevron: {
    color: palette.danger,
    fontSize: 22,
    marginRight: 4,
  },
  menuButton: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: palette.active,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuButtonText: {
    color: '#0f766e',
    fontSize: 22,
    fontWeight: '800',
  },
  })
}


export function UserPageHeader({
  title,
  subtitle,
}: {
  title: string
  subtitle: string
}) {
  const { resolvedTheme } = useAppTheme()
  const dark = resolvedTheme === 'dark'

  return (
    <View style={{
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 14,
      paddingVertical: 10,
      minHeight: 66,
      backgroundColor: dark ? '#1b2421' : '#ffffff',
      borderBottomWidth: 1,
      borderBottomColor: dark ? '#34423c' : '#e4e8e5',
      gap: 8,
    }}>
      <UserMenuButton />
      <View style={{ flex: 1, minWidth: 0, alignItems: 'center', paddingHorizontal: 4 }}>
        <Text
          style={{
            color: dark ? '#f1f5f3' : '#14201c',
            fontSize: 20,
            lineHeight: 25,
            fontWeight: '800',
            textAlign: 'center',
            maxWidth: '100%',
          }}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.78}
          accessibilityRole="header"
        >{title}</Text>
        <Text
          style={{
            color: dark ? '#a0ada7' : '#64716b',
            fontSize: 12.5,
            lineHeight: 15,
            marginTop: 2,
            textAlign: 'center',
            maxWidth: '100%',
          }}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.85}
        >{subtitle}</Text>
      </View>
      <View style={{ width: 44, height: 44 }} />
    </View>
  )
}
