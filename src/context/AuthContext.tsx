
import type { Session } from '@supabase/supabase-js'
import { Alert, AppState } from 'react-native'
import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useState,
    useRef,
    type ReactNode,
} from 'react'

import { supabase } from '@/services/supabase'
import { isCurrentProfileRequest, normalizeAppRole } from '@/utils/authHelpers'
import type { Profile } from '@/types/profile'

interface AuthContextType {
  session: Session | null
  profile: Profile | null
  loading: boolean
  signIn: (email: string, password: string) => Promise<Profile>
  signOut: () => Promise<void>
  refreshProfile: () => Promise<Profile | null>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)
  const sessionUserIdRef = useRef<string | undefined>(undefined)
  const signingInRef = useRef(false)
  const heartbeatInFlightRef = useRef(false)

  const userId = session?.user.id
  const accessToken = session?.access_token

  const fetchProfile = useCallback(async (id: string, authenticatedSession: Session) => {
    // Pin the exact authenticated user's bearer token to this request.
    // Otherwise an auth transition (verification -> local sign-out, token
    // refresh, or session restoration) can cause PostgREST to receive the
    // request as anon after getSession() has already succeeded.
    const load = async (bearerToken: string) => {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', id)
        .setHeader('Authorization', `Bearer ${bearerToken}`)
        .maybeSingle()

      return { data, error }
    }

    // Use the session that triggered this request (or was just returned
    // by signInWithPassword). Fetching the global session a second time can
    // return null during OTP verification, logout, or token restoration.
    // Never issue an anonymous request to a private profile.
    if (!authenticatedSession.access_token || authenticatedSession.user.id !== id) {
      throw new Error('Authenticated session is not ready for profile loading.')
    }

    let activeSession = authenticatedSession
    if (
      activeSession.expires_at &&
      activeSession.expires_at <= Math.floor(Date.now() / 1000) + 60
    ) {
      const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession()
      if (refreshError || !refreshed.session) {
        throw refreshError ?? new Error('Your session is no longer available.')
      }
      if (refreshed.session.user.id !== id) {
        throw new Error('Authenticated session changed during profile loading.')
      }
      activeSession = refreshed.session
    }

    let result = await load(activeSession.access_token)

    // A request can still race with token expiry or a session transition.
    // On a 42501 response mentioning anon, refresh the signed-in session
    // before retrying once; never grant anonymous access to profiles.
    const authRoleRace =
      result.error?.code === '42501' &&
      /\banon\b/i.test(result.error.hint ?? '')
    if (
      result.error &&
      (authRoleRace ||
        result.error.code === 'PGRST303' ||
        /jwt expired|token expired/i.test(result.error.message))
    ) {
      const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession()
      if (refreshError || !refreshed.session) {
        throw refreshError ?? new Error('Your session is no longer available.')
      }
      if (refreshed.session.user.id !== id) {
        throw new Error('Authenticated session changed during profile loading.')
      }
      result = await load(refreshed.session.access_token)
    }

    if (result.error) throw result.error

    return result.data as Profile | null
  }, [])

  // Account-level messages (suspension, invalid role, unverifiable status)
  // used to be thrown and then swallowed by the catch blocks below, so the
  // user was signed out with no explanation. Surface the message instead.
  const notifySignOut = useCallback((message: string) => {
    if (!message) return
    Alert.alert(
      message.toLowerCase().includes('suspended') ? 'Account suspended' : 'Session ended',
      message,
    )
  }, [])

  const validateProfile = useCallback(async (id: string, authenticatedSession: Session) => {
    const result = await fetchProfile(id, authenticatedSession)

    if (!result) {
      throw new Error(
        'Unable to verify your account. Please contact the administrator.',
      )
    }

    const status = result.status?.toLowerCase()

    if (status === 'suspended') {
      throw new Error(
        'Your account has been suspended. Please contact the administrator for assistance.',
      )
    }

    if (status !== 'active') {
      throw new Error(
        'Unable to verify your account status. Please contact the administrator.',
      )
    }

    const role = normalizeAppRole(result.role)

    if (!role) {
      throw new Error(
        'Your account has an invalid role. Please contact the administrator.',
      )
    }

    return result
  }, [fetchProfile])

  // Initialize and monitor the Supabase session.
  useEffect(() => {
    let mounted = true
    let authEventVersion = 0

    const applySession = (next: Session | null) => {
      const nextUserId = next?.user.id
      if (!nextUserId || sessionUserIdRef.current !== nextUserId) {
        setProfile(null)
        setLoading(Boolean(nextUserId))
      }
      sessionUserIdRef.current = nextUserId
      setSession(next)
    }

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, newSession) => {
      authEventVersion += 1

      if (!mounted) return

      applySession(newSession)
    })

    const initializeSession = async () => {
      const versionAtStart = authEventVersion

      try {
        const { data, error } = await supabase.auth.getSession()

        if (!mounted) return

        if (error) throw error

        if (versionAtStart === authEventVersion) {
          applySession(data.session)
        }
      } catch (error) {
        console.error('Unable to initialize session:', error)

        if (mounted) setLoading(false)
      }
    }

    void initializeSession()

    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [])

  // Load and validate the profile when the user changes.
  useEffect(() => {
    let mounted = true

    if (signingInRef.current || !userId || !accessToken || !session) return

    // Verification and session refresh can sign out or rotate tokens while
    // the previous profile request is still in flight. Ignore its response
    // completely once that session is no longer the active one.
    const isCurrentRequest = () => isCurrentProfileRequest(userId, sessionUserIdRef.current, mounted)

    const loadProfile = async () => {
      try {
        const result = await validateProfile(userId, session)

        if (isCurrentRequest()) setProfile(result)
      } catch (error) {
        // Most harmless "profiles requires SELECT for anon" failures came
        // from requests that finished AFTER verification signed out the
        // temporary session. React has already canceled that old effect.
        if (!isCurrentRequest()) return

        // Ignore a profile load that became irrelevant when an OTP
        // verification temporary session was signed out.
        const { data: currentSession, error: sessionCheckError } =
          await supabase.auth.getSession()
        if (!isCurrentRequest() || (!sessionCheckError &&
            currentSession.session?.user.id !== userId)) return

        const message = error instanceof Error ? error.message : ''
        const normalizedMessage = message.toLowerCase()
        const isSuspension = normalizedMessage.includes('suspended')
        const isConfirmedAccessFailure =
          isSuspension ||
          normalizedMessage.includes('invalid role') ||
          normalizedMessage.includes('unable to verify your account')

        if (isConfirmedAccessFailure) {
          // Only confirmed account/profile failures should end the session.
          if (isCurrentRequest()) {
            notifySignOut(message)
            setProfile(null)
            await supabase.auth.signOut({ scope: 'local' })
          }
        } else {
          // A temporary PostgREST failure is not proof that the account is
          // invalid. Keep the session and any previously loaded profile.
          // Use a warning rather than triggering the Expo red error overlay.
          if (isCurrentRequest()) {
            console.warn('Profile could not be loaded for the active session:', error)
            Alert.alert(
              'Connection problem',
              'Your session is still active, but your account details could not be loaded. Check your connection and reopen the app to retry.',
            )
          }
        }
      } finally {
        if (isCurrentRequest()) setLoading(false)
      }
    }

    void loadProfile()

    return () => {
      mounted = false
    }
  }, [userId, accessToken, session, validateProfile, notifySignOut])

  // Immediately end the local session if an administrator suspends this
  // account while the user is already signed in.
  useEffect(() => {
    if (!userId) return

    const channel = supabase
      .channel(`profile-status-${userId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'profiles',
          filter: `id=eq.${userId}`,
        },
        (payload) => {
          const updatedProfile = payload.new as Profile
          if (updatedProfile.status?.toLowerCase() !== 'active') {
            notifySignOut(
              updatedProfile.status?.toLowerCase() === 'suspended'
                ? 'Your account has been suspended. Please contact the administrator for assistance.'
                : 'Your account is no longer active. Please contact the administrator for assistance.',
            )
            setProfile(null)
            void supabase.auth.signOut({ scope: 'local' })
          }
        },
      )
      .subscribe()

    return () => {
      void supabase.removeChannel(channel)
    }
  }, [userId, notifySignOut])

  // Record a server-timestamped heartbeat while the app is in the foreground.
  // Admin screens consider a user online for 90 seconds after this heartbeat.
  useEffect(() => {
    if (!userId || profile?.status !== 'active') return

    let mounted = true
    let heartbeatInterval: ReturnType<typeof setInterval> | null = null

    const sendHeartbeat = async () => {
      if (!mounted || heartbeatInFlightRef.current) return
      heartbeatInFlightRef.current = true

      try {
        const { error } = await supabase.rpc('touch_last_active')
        if (error && mounted) {
          console.warn('Unable to update last active timestamp:', error.message)
        }
      } catch (error) {
        if (mounted) console.warn('Unable to send activity heartbeat:', error)
      } finally {
        heartbeatInFlightRef.current = false
      }
    }

    const startHeartbeat = () => {
      if (heartbeatInterval) clearInterval(heartbeatInterval)
      void sendHeartbeat()
      heartbeatInterval = setInterval(() => {
        void sendHeartbeat()
      }, 30_000)
    }

    const stopHeartbeat = () => {
      if (heartbeatInterval) {
        clearInterval(heartbeatInterval)
        heartbeatInterval = null
      }
    }

    if (AppState.currentState === 'active') startHeartbeat()

    const appStateSubscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        startHeartbeat()
      } else {
        stopHeartbeat()
      }
    })

    return () => {
      mounted = false
      stopHeartbeat()
      appStateSubscription.remove()
    }
  }, [userId, profile?.status])

  // Sign in and verify the account before allowing access.
  const signIn = useCallback(async (
    email: string,
    password: string,
  ): Promise<Profile> => {
    signingInRef.current = true
    setLoading(true)

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      })

      if (error) throw error

      // Do not allow an account without a confirmed email to proceed,
      // even if email confirmation was accidentally disabled in project settings.
      if (!data.user.email_confirmed_at) {
        await supabase.auth.signOut({ scope: 'local' })
        throw new Error('Please verify your email address before logging in. Enter the code from your confirmation email.')
      }

      try {
        if (!data.session) throw new Error('Authenticated session is not ready for profile loading.')
        const result = await validateProfile(data.user.id, data.session)
        setProfile(result)
        return result
      } catch (profileError) {
        await supabase.auth.signOut({ scope: 'local' })
        throw profileError
      }
    } finally {
      signingInRef.current = false
      setLoading(false)
    }
  }, [validateProfile])

  // Refresh the current user's profile.
  const refreshProfile = useCallback(async (): Promise<Profile | null> => {
    if (!userId || !session) return null

    try {
      const result = await validateProfile(userId, session)
      setProfile(result)
      return result
    } catch (error) {
      const message = error instanceof Error ? error.message : ''
      const normalizedMessage = message.toLowerCase()
      const isConfirmedAccountFailure =
        normalizedMessage.includes('suspended') ||
        normalizedMessage.includes('invalid role') ||
        normalizedMessage.includes('unable to verify your account') ||
        normalizedMessage.includes('account is not active')

      if (isConfirmedAccountFailure) {
        notifySignOut(message)
        setProfile(null)
        await supabase.auth.signOut({ scope: 'local' })
        return null
      }

      // Keep the current session and last known profile during temporary
      // network/PostgREST failures so users can retry without signing in again.
      console.error('Temporary profile refresh failure:', error)
      Alert.alert(
        'Connection problem',
        'Your session is still active, but your account details could not be refreshed. Check your connection and try again.',
      )
      return profile
    }
  }, [userId, session, profile, validateProfile, notifySignOut])

  // Sign out the current user.
  const signOut = useCallback(async () => {
    // The app uses Supabase's default global sign-out scope, so end all of this
    // user's presence sessions before revoking the authenticated sessions.
    const { error: presenceError } = await supabase.rpc('end_last_active_session')
    if (presenceError) {
      console.warn('Unable to record session logout:', presenceError.message)
    }

    const { error } = await supabase.auth.signOut()
    if (error) throw error

    setProfile(null)
  }, [])

  return (
    <AuthContext.Provider
      value={{
        session,
        profile,
        loading,
        signIn,
        signOut,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)

  if (!context) {
    throw new Error('useAuth must be used inside AuthProvider')
  }

  return context
}
