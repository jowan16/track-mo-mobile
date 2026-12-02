import { AppIcon } from '@/components/AppIcon'
import { LogoutIcon } from '@/components/LogoutIcon'
// ui-polish: type-scale
import { router, useSegments } from 'expo-router'
import { useState, type ReactNode } from 'react'
import {
  Alert,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'

import { useAuth } from '@/context/AuthContext'

const links = [
  { label: 'Overview', route: '/(admin)', icon: 'home' },
  { label: 'Users', route: '/(admin)/users', icon: 'users' },
  { label: 'Default categories', route: '/(admin)/categories', icon: 'categories' },
  { label: 'Reports', route: '/(admin)/reports', icon: 'chart' },
  { label: 'Audit log', route: '/(admin)/audit', icon: 'audit' },
] as const

export function AdminShell({
  title,
  subtitle,
  children,
}: {
  title: string
  subtitle?: string
  children: ReactNode
}) {
  const { profile, signOut } = useAuth()
  const segments = useSegments()
  const [signingOut, setSigningOut] = useState(false)
  const [drawerVisible, setDrawerVisible] = useState(false)
  const insets = useSafeAreaInsets()
  const current = (segments as string[])[1] ?? 'index'
  const activeRoute =
    current === 'index' ? '/(admin)' : `/(admin)/${current}`

  const closeDrawer = () => setDrawerVisible(false)

  const confirmSignOut = () => {
    closeDrawer()
    Alert.alert('Sign out', 'Are you sure you want to sign out?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign out',
        style: 'destructive',
        onPress: async () => {
          try {
            setSigningOut(true)
            await signOut()
            router.replace('/(auth)/login')
          } catch (error) {
            Alert.alert(
              'Sign out failed',
              error instanceof Error ? error.message : 'Please try again.',
            )
          } finally {
            setSigningOut(false)
          }
        },
      },
    ])
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <View style={styles.brandRow}>
          <Pressable
            style={styles.menuButton}
            onPress={() => setDrawerVisible(true)}
            accessibilityRole="button"
            accessibilityLabel="Open admin navigation menu"
          >
            <AppIcon name="menu" color={styles.menuButtonText.color} size={22} />
          </Pressable>
          <View style={styles.brandText}>
            <Text style={styles.brand} numberOfLines={2}>{title}</Text>
            {subtitle ? <Text style={styles.brandSubtitle}>{subtitle}</Text> : null}
          </View>
          <View style={styles.headerSpacer} />
        </View>
      </View>

      <ScrollView
        style={styles.body}
        contentContainerStyle={styles.bodyContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {children}
      </ScrollView>

      <Modal
        visible={drawerVisible}
        transparent
        animationType="fade"
        onRequestClose={closeDrawer}
        statusBarTranslucent
      >
        <View style={styles.drawerOverlay}>
          <Pressable accessibilityRole="button"
            style={styles.backdrop}
            onPress={closeDrawer}
            accessibilityLabel="Close navigation menu"
          />
          <View style={[styles.drawer, { paddingTop: Math.max(insets.top, 16) + 12, paddingBottom: Math.max(insets.bottom, 12) + 12 }]}>
            <View style={styles.drawerBrandRow}>
              <View style={styles.drawerBrandMark}>
                <Image source={require('../../../assets/images/trackmo-mark.png')} style={styles.drawerBrandLogo} resizeMode="contain" accessibilityLabel="Track Mo logo" />
              </View>
              <View style={styles.drawerBrandText}>
                <Text style={styles.drawerBrand}>Track Mo, Pake Ko!</Text>
                <Text style={styles.drawerBrandSubtitle}>Administration</Text>
              </View>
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

            <ScrollView
              style={styles.menuScroll}
              contentContainerStyle={styles.menuContent}
              showsVerticalScrollIndicator={false}
            >
              {links.map((item) => {
                const active = item.route === activeRoute
                return (
                  <Pressable
                    key={item.route}
                    onPress={() => {
                      closeDrawer()
                      router.replace(item.route)
                    }}
                    style={({ pressed }) => [
                      styles.menuItem,
                      active && styles.activeMenuItem,
                      pressed && styles.menuItemPressed,
                    ]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                  >
                    <View style={{ width: 30 }}>
                      <AppIcon name={item.icon} color={active ? styles.activeMenuIcon.color : styles.menuIcon.color} />
                    </View>
                    <Text style={[styles.menuText, active && styles.activeMenuText]}>
                      {item.label}
                    </Text>
                  </Pressable>
                )
              })}
            </ScrollView>

            <View style={styles.accountFooter}>
              <View style={styles.separator} />
              <View style={styles.accountSummary}>
                <View style={styles.accountAvatar}>
                  <Text style={styles.accountAvatarText}>
                    {(profile?.full_name || profile?.email || 'Administrator').trim().charAt(0).toUpperCase()}
                  </Text>
                </View>
                <View style={styles.accountInfo}>
                  <Text style={styles.signedInLabel}>ADMINISTRATOR ACCOUNT</Text>
                  <Text style={styles.profileName} numberOfLines={1}>
                    {profile?.full_name || profile?.email || 'Administrator'}
                  </Text>
                </View>
              </View>
              <Pressable
                style={({ pressed }) => [
                  styles.drawerSignOutButton,
                  pressed && styles.drawerSignOutPressed,
                  signingOut && styles.drawerSignOutDisabled,
                ]}
                onPress={confirmSignOut}
                disabled={signingOut}
                accessibilityRole="button"
                accessibilityLabel="Sign out of Track Mo administration"
              >
                <View style={styles.drawerSignOutIconBox}>
                  <LogoutIcon color={styles.drawerSignOutIcon.color} size={18} />
                </View>
                <Text style={styles.drawerSignOutText}>
                  {signingOut ? 'Signing out…' : 'Sign out'}
                </Text>
                <AppIcon name="forward" color={styles.drawerSignOutChevron.color} size={16} />
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  )
}

export const adminColors = {
  primary: '#0F766E',
  text: '#14201C',
  muted: '#4B5754',
  border: '#E4E8E5',
  background: '#F6F7F5',
  success: '#15803D',
  danger: '#B42318',
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: adminColors.background },
  header: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: adminColors.border,
    paddingTop: 10,
    paddingBottom: 10,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    gap: 10,
  },
  menuButton: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#E6F4F1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuButtonText: { color: adminColors.primary, fontSize: 22, fontWeight: '800' },
  brandText: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  brand: { color: adminColors.text, fontSize: 16, fontWeight: '900', textAlign: 'center' },
  brandSubtitle: { color: adminColors.muted, fontSize: 12, lineHeight: 17, marginTop: 3, textAlign: 'center' },
  headerSpacer: { width: 42, height: 42 },
  body: { flex: 1 },
  bodyContent: {
    width: '100%',
    maxWidth: 960,
    alignSelf: 'center', padding: 16, paddingBottom: 36, gap: 15 },
  pageHeading: { marginBottom: 1 },
  pageTitle: { color: adminColors.text, fontSize: 24, fontWeight: '900' },
  pageSubtitle: { color: adminColors.muted, fontSize: 13, lineHeight: 18, marginTop: 5 },
  drawerOverlay: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: 'rgba(10, 20, 17, 0.42)',
  },
  backdrop: { ...StyleSheet.absoluteFill },
  drawer: {
    width: '84%',
    maxWidth: 360,
    height: '100%',
    minHeight: 0,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 18,
    zIndex: 1,
  },
  drawerBrandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 22,
  },
  drawerBrandMark: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: '#E6F4ED',
    alignItems: 'center',
    justifyContent: 'center',
  },
  drawerBrandLogo: { width: 38, height: 38 },
  drawerBrandText: { flex: 1, marginLeft: 11 },
  drawerBrand: { color: adminColors.text, fontSize: 15, fontWeight: '800' },
  drawerBrandSubtitle: { color: adminColors.muted, fontSize: 12, marginTop: 2 },
  closeButton: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#F1F5F3',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: { color: '#4B5754', fontSize: 25, lineHeight: 35 },
  separator: { height: 1, backgroundColor: '#E8EEEB' },
  menuScroll: { flex: 1, minHeight: 0, marginTop: 14 },
  menuContent: { gap: 6, paddingBottom: 20 },
  menuItem: {
    minHeight: 49,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 13,
    borderRadius: 11,
  },
  activeMenuItem: { backgroundColor: '#E6F4F1' },
  menuItemPressed: { backgroundColor: '#F1F5F3' },
  menuIcon: { width: 30, color: '#68756F', fontSize: 21, fontWeight: '700' },
  activeMenuIcon: { color: adminColors.primary },
  menuText: { color: '#34413B', fontSize: 15, fontWeight: '600' },
  activeMenuText: { color: adminColors.primary, fontWeight: '800' },
  accountFooter: { paddingTop: 15 },
  accountSummary: { flexDirection: 'row', alignItems: 'center', gap: 11, borderRadius: 16, backgroundColor: '#F2F6F4', padding: 11, marginTop: 14, marginBottom: 12 },
  accountAvatar: { width: 41, height: 41, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: '#D9F3E8' },
  accountAvatarText: { color: '#0F766E', fontSize: 18, fontWeight: '900' },
  accountInfo: { flex: 1, minWidth: 0 },
  signedInLabel: { color: '#647C70', fontSize: 11, fontWeight: '800', letterSpacing: 0.5 },
  profileName: {
    color: adminColors.text,
    fontSize: 15,
    fontWeight: '800',
    marginTop: 4,
  },
  drawerSignOutButton: {
    minHeight: 54,
    borderRadius: 15,
    backgroundColor: '#FFFBFA',
    borderWidth: 1,
    borderColor: '#F1DCD8',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    gap: 11,
  },
  drawerSignOutPressed: { backgroundColor: '#FFEAE6' },
  drawerSignOutDisabled: { opacity: 0.55 },
  drawerSignOutIconBox: { width: 34, height: 34, borderRadius: 11, backgroundColor: '#FDE9E6', alignItems: 'center', justifyContent: 'center' },
  drawerSignOutIcon: { color: '#B64B45', fontSize: 22, fontWeight: '900' },
  drawerSignOutText: { flex: 1, color: '#B64B45', fontSize: 15, fontWeight: '800' },
  drawerSignOutChevron: { color: '#B64B45', fontSize: 22, marginRight: 4 },
})
