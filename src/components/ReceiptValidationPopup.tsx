import { useEffect, useRef } from 'react'
import { Modal, StyleSheet, Text, View } from 'react-native'

type Props = {
  message: string
  dark: boolean
  onDismiss: () => void
}

/** The popup cannot be dismissed early; it closes after five seconds. */
export function ReceiptValidationPopup({ message, dark, onDismiss }: Props) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (!message && timer.current) {
      clearTimeout(timer.current)
      timer.current = null
    }
  }, [message])

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current)
  }, [])

  const startMinimumDisplay = () => {
    if (timer.current) clearTimeout(timer.current)
    // Count from when the native Modal is visibly shown, not from render.
    timer.current = setTimeout(onDismiss, 5000)
  }

  return (
    <Modal
      visible={Boolean(message)}
      animationType="fade"
      onShow={startMinimumDisplay}
      transparent
      onRequestClose={() => {
        // Prevent Android back from hiding the validation before five seconds.
      }}
    >
      <View style={styles.overlay}>
        <View
          accessibilityRole="alert"
          accessibilityLiveRegion="assertive"
          style={[
            styles.card,
            {
              backgroundColor: dark ? '#1b2a26' : '#ffffff',
              borderColor: dark ? '#593c39' : '#f2d0cc',
            },
          ]}
        >
          <View style={[styles.icon, { backgroundColor: dark ? '#402725' : '#fff0ef' }]}>
            <Text style={[styles.iconText, { color: dark ? '#ffaaa3' : '#b42318' }]}>!</Text>
          </View>
          <Text style={[styles.title, { color: dark ? '#edf5f1' : '#14201c' }]}>
            Not a valid receipt
          </Text>
          <Text style={[styles.message, { color: dark ? '#c6d2cc' : '#4b5754' }]}>
            {message}
          </Text>
          <Text style={[styles.hint, { color: dark ? '#a9b8b1' : '#68756f' }]}>
            This message closes automatically after 5 seconds.
          </Text>
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.52)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    borderWidth: 1,
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
  },
  icon: {
    width: 56,
    height: 56,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  iconText: {
    fontSize: 30,
    fontWeight: '800',
  },
  title: {
    marginTop: 15,
    fontSize: 19,
    fontWeight: '800',
    textAlign: 'center',
  },
  message: {
    marginTop: 10,
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
  },
  hint: {
    marginTop: 18,
    fontSize: 12,
    textAlign: 'center',
  },
})
