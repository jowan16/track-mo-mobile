import AsyncStorage from '@react-native-async-storage/async-storage'
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

export type ThemePreference = 'light' | 'dark'

type ThemeContextType = {
  preference: ThemePreference
  resolvedTheme: ThemePreference
  /** True once the person has picked a theme (Settings, the login toggle or the admin toggle). */
  hasChosenTheme: boolean
  /** Theme used by the authentication screens: dark (the original design) until a theme is chosen. */
  authTheme: ThemePreference
  setPreference: (value: ThemePreference) => Promise<void>
}

const STORAGE_KEY = 'trackmo-theme'

const ThemeContext = createContext<ThemeContextType | undefined>(undefined)

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] =
    useState<ThemePreference>('light')
  const [hasChosenTheme, setHasChosenTheme] = useState(false)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((saved) => {
        if (saved === 'light' || saved === 'dark') {
          setPreferenceState(saved)
          setHasChosenTheme(true)
        }
      })
      .catch(() => {
        // Fall back to the defaults if storage cannot be read.
      })
      .finally(() => setReady(true))
  }, [])

  const setPreference = useCallback(async (value: ThemePreference) => {
    setPreferenceState(value)
    setHasChosenTheme(true)
    await AsyncStorage.setItem(STORAGE_KEY, value)
  }, [])

  const resolvedTheme = preference
  const authTheme: ThemePreference = hasChosenTheme ? preference : 'dark'

  const value = useMemo(
    () => ({ preference, resolvedTheme, hasChosenTheme, authTheme, setPreference }),
    [preference, resolvedTheme, hasChosenTheme, authTheme, setPreference],
  )

  // Wait for the saved preference so the first frame already uses the right theme (no flash).
  if (!ready) return null

  return (
    <ThemeContext.Provider value={value}>
      {children}
    </ThemeContext.Provider>
  )
}

export function useAppTheme() {
  const context = useContext(ThemeContext)

  if (!context) {
    throw new Error('useAppTheme must be used inside ThemeProvider')
  }

  return context
}
