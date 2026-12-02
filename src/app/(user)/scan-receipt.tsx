import { AppIcon } from '@/components/AppIcon'
// ui-polish: type-scale
import { useAppTheme } from '@/context/ThemeContext'
import { useCallback, useState } from 'react'
import { Camera } from 'expo-camera'
import {
  ActivityIndicator, Alert, Image, Pressable, ScrollView, StyleSheet,
  Text, View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import * as ImagePicker from 'expo-image-picker'
import { router } from 'expo-router'

import { useAuth } from '@/context/AuthContext'
import { UserPageHeader } from '@/components/user-navigation'
import { deleteReceipt, recognizeReceipt, uploadReceipt } from '@/services/receiptStorage'
import { validateReceiptImage } from '@/services/receiptValidation'
import { ReceiptValidationPopup } from '@/components/ReceiptValidationPopup'
import { parseReceiptQR, parseReceiptText } from '@/services/receiptParser'
import { recoverReceiptItemsFromDetections } from '@/services/receiptDetections'

const LIGHT_COLORS = {
  canvas: '#f6f7f5', white: '#ffffff', ink: '#14201c', muted: '#68756f',
  line: '#e4e8e5', brand: '#0f766e', brandLight: '#e6f4f1', danger: '#b42318',
}
function getCOLORS(dark: boolean) { return dark ? {
  canvas: '#101a18', white: '#1b2a26', ink: '#edf5f1', muted: '#a9b8b1',
  line: '#30413a', brand: '#55c6b0', brandLight: '#203d36', danger: '#ff8178',
} : LIGHT_COLORS }


export default function ScanReceiptScreen() {
  const { resolvedTheme } = useAppTheme()
  const dark = resolvedTheme === 'dark'
  const COLORS = getCOLORS(dark)
  const styles = makeStyles(dark, COLORS)

  const { profile } = useAuth()
  const [image, setImage] = useState<ImagePicker.ImagePickerAsset | null>(null)
  const [processing, setProcessing] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [validationMessage, setValidationMessage] = useState('')
  const dismissValidationMessage = useCallback(() => setValidationMessage(''), [])
  const chooseImage = async (source: 'camera' | 'gallery') => {
    try {
      let result: ImagePicker.ImagePickerResult

      if (source === 'camera') {
        const permission = await ImagePicker.requestCameraPermissionsAsync()
        if (!permission.granted) {
          Alert.alert('Permission required', 'Allow camera access to take a receipt photo.')
          return
        }
        result = await ImagePicker.launchCameraAsync({
          mediaTypes: ['images'],
          allowsEditing: true,
          quality: 1,
        })
      } else {
        const permission = await ImagePicker.requestMediaLibraryPermissionsAsync()
        if (!permission.granted) {
          Alert.alert('Permission required', 'Allow photo library access to select a receipt.')
          return
        }
        result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          allowsEditing: true,
          quality: 1,
        })
      }

      if (result.canceled || !result.assets?.length) return

      const selected = result.assets[0]
      if (selected.fileSize && selected.fileSize > 10 * 1024 * 1024) {
        Alert.alert('Image too large', 'Please choose an image smaller than 10 MB.')
        return
      }

      setImage(selected)
      setErrorMessage('')
      await uploadAndRecognize(selected)
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Unable to select or read this receipt.')
    }
  }

  const uploadAndRecognize = async (asset: ImagePicker.ImagePickerAsset, previewQrPayload = '') => {
    if (!profile?.id) {
      setErrorMessage('Please sign in again before scanning a receipt.')
      return
    }

    setProcessing(true)
    setErrorMessage('')
    let uploadedPath = ''
    let validationRejection = false
    try {
      const uploaded = await uploadReceipt(profile.id, asset)
      uploadedPath = uploaded.path
      let ocrFailure = ''

      // Decode QR from the captured/selected image itself. This supports
      // printed QR payment receipts without requiring a separate live scanner.
      const [qrResults, ocrResult] = await Promise.all([
        Camera.scanFromURLAsync(asset.uri, ['qr']).catch((error) => {
          console.warn('[Receipt QR] image decoding failed:', error)
          return []
        }),
        recognizeReceipt(uploaded.path).catch((error) => {
          console.warn('[Receipt OCR] recognition failed:', error)
          ocrFailure = error instanceof Error ? error.message : 'Unable to recognize this image.'
          return null
        }),
      ])

      const qrPayload = qrResults.find((result) => result.data?.trim())?.data?.trim() ?? previewQrPayload
      const ocrText = ocrResult?.text?.trim() ?? ''
      if (!qrPayload && !ocrText) {
        if (ocrFailure) throw new Error(ocrFailure)
        validationRejection = true
        setImage(null)
        throw new Error('No receipt details were detected. Take a clear photo of the printed receipt.')
      }

      const qrDraft = qrPayload ? parseReceiptQR(qrPayload) : null
      const textDraft = ocrText ? parseReceiptText(ocrText) : null
      const validation = validateReceiptImage({ ocrText, ocrDraft: textDraft, qrPayload, qrDraft })
      if (!validation.accepted) {
        validationRejection = true
        setImage(null)
        throw new Error(validation.reason)
      }

      const baseDraft = textDraft ?? qrDraft!
      const draft = {
        ...baseDraft,
        items: textDraft
          // QR Ph POS slips contain transaction identifiers, not a product
          // list. Do not let an alternate OCR layout turn them into items.
          ? textDraft.payment_channel === 'QR Ph'
            ? []
            : recoverReceiptItemsFromDetections(
                textDraft.items,
                ocrResult?.detections ?? [],
                textDraft.total ?? qrDraft?.total ?? null,
              )
          : qrDraft?.items ?? [],
        // Prefer the explicit payee embedded in QR data when available.
        // App branding picked up by OCR is not the merchant.
        merchant_name: qrDraft?.merchant_name || textDraft?.merchant_name || '',
        receipt_date: textDraft?.receipt_date || qrDraft?.receipt_date || '',
        reference_number: textDraft?.reference_number || qrDraft?.reference_number || '',
        invoice_number: textDraft?.invoice_number || qrDraft?.invoice_number || '',
        payment_channel: textDraft?.payment_channel || qrDraft?.payment_channel || '',
        transaction_type: textDraft?.transaction_type || qrDraft?.transaction_type || '',
        trace_number: textDraft?.trace_number || qrDraft?.trace_number || '',
        approval_code: textDraft?.approval_code || qrDraft?.approval_code || '',
        total: textDraft?.total ?? qrDraft?.total ?? null,
        // A QR merchant category code or an explicit QR category is more
        // reliable than generic words on a payment-app screenshot. Prefer
        // visible purchased-item evidence when a full paper receipt is read.
        suggestedCategory:
          textDraft?.items.length && textDraft.suggestedCategory !== 'Others'
            ? textDraft.suggestedCategory
            : qrDraft?.suggestedCategory && qrDraft.suggestedCategory !== 'Others'
              ? qrDraft.suggestedCategory
              : textDraft?.suggestedCategory || qrDraft?.suggestedCategory || 'Others',
        payment_method: textDraft?.payment_method || qrDraft?.payment_method || '',
        bank_name: textDraft?.bank_name || qrDraft?.bank_name || '',
        transaction_status: textDraft?.transaction_status || qrDraft?.transaction_status || '',
        receipt_type:
          textDraft?.receipt_type === 'payment' || qrDraft?.receipt_type === 'payment'
            ? 'payment' as const
            : 'merchant' as const,
      }

      console.log('[Receipt Recognition] source:', qrPayload ? 'photo+qr' : 'photo+ocr')
      console.log('[Receipt Recognition] provider:', draft.bank_name || 'Unknown')
      console.log('[Receipt Recognition] status:', draft.transaction_status || 'Unknown')

      router.push({
        pathname: '/(user)/expenses',
        params: {
          receiptPath: uploaded.path,
          receiptDraft: JSON.stringify(draft),
          receiptSource: qrPayload ? 'qr' : 'image',
          receiptModel: ocrResult?.model || (qrPayload ? 'qr-code' : 'unknown'),
          receiptRawText: ocrText || qrPayload,
          receiptQrPayload: qrPayload,
        },
      })
      // Keep the uploaded receipt only when the scan is accepted.
      uploadedPath = ''
    } catch (error) {
      if (uploadedPath) {
        try {
          await deleteReceipt(uploadedPath)
        } catch (cleanupError) {
          console.warn('[Receipt] unable to remove rejected upload:', cleanupError)
        }
      }
      const message = error instanceof Error ? error.message : 'Unable to recognize this receipt. Please try again.'
      if (validationRejection) {
        setValidationMessage(message)
      } else {
        setErrorMessage(message)
      }
    } finally {
      setProcessing(false)
    }
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <UserPageHeader title="Scan Receipt" subtitle="AI-powered expense recognition" />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.intro}>
          <View style={styles.introIcon}>
            <AppIcon name="scan-receipt" color={styles.introIconText.color} size={28} />
          </View>
          <Text style={styles.title}>Turn receipts into expenses</Text>
          <Text style={styles.description}>
            Take a photo or choose an image, then crop it to focus on the receipt. Track Mo will recognize the available details and let you review them before saving the expense.
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.selectionTitle}>Add your receipt</Text>
          <Text style={styles.cardDescription}>Keep the receipt clear and well lit. After taking or selecting a photo, adjust the crop to include the receipt edges, date, total, and any QR code.</Text>

          <Pressable accessibilityRole="button"
            style={[styles.primaryButton, processing && styles.disabled]}
            onPress={() => void chooseImage('camera')}
            disabled={processing || Boolean(validationMessage)}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <AppIcon name="camera" color={styles.primaryText.color} size={16} />
              <Text style={styles.primaryText}>Take a Photo</Text>
            </View>
          </Pressable>
          <Pressable accessibilityRole="button"
            style={[styles.secondaryButton, processing && styles.disabled]}
            onPress={() => void chooseImage('gallery')}
            disabled={processing || Boolean(validationMessage)}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <AppIcon name="gallery" color={styles.secondaryText.color} size={16} />
              <Text style={styles.secondaryText}>Upload from Gallery</Text>
            </View>
          </Pressable>

          <Text style={styles.hint}>JPG or PNG · Maximum 10 MB · Crop before scanning · QR receipt codes supported</Text>
        </View>

        {image ? (
          <View style={styles.previewCard}>
            <Text style={styles.previewTitle}>Selected Receipt</Text>
            <Image source={{ uri: image.uri }} style={styles.previewImage} resizeMode="contain" />
            <Text style={styles.fileName} numberOfLines={1}>{image.fileName || 'Receipt image'}</Text>
          </View>
        ) : null}

        {processing ? (
          <View style={styles.processingCard}>
            <ActivityIndicator size="large" color={COLORS.brand} />
            <Text style={styles.processingTitle}>Reading your receipt…</Text>
            <Text style={styles.processingText}>Your expense form will open automatically when recognition is complete.</Text>
          </View>
        ) : null}

        {errorMessage ? (
          <View style={styles.errorCard}>
            <Text style={styles.errorTitle}>Unable to read receipt</Text>
            <Text style={styles.errorText}>{errorMessage}</Text>
            {image ? (
              <Pressable accessibilityRole="button" style={styles.retryButton} onPress={() => void uploadAndRecognize(image)}>
                <Text style={styles.retryText}>Try Again</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </ScrollView>
      <ReceiptValidationPopup
        message={validationMessage}
        dark={dark}
        onDismiss={dismissValidationMessage}
      />
    </SafeAreaView>
  )
}

function makeStyles(dark: boolean, COLORS: any) { return StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: COLORS.canvas },
  content: {
    width: '100%',
    maxWidth: 760,
    alignSelf: 'center', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 36, gap: 16 },
  intro: { alignItems: 'center', paddingVertical: 16 },
  introIcon: { width: 58, height: 58, borderRadius: 18, backgroundColor: COLORS.brandLight, alignItems: 'center', justifyContent: 'center', marginBottom: 13 },
  introIconText: { color: COLORS.brand, fontSize: 30, fontWeight: '800' },
  title: { fontSize: 22, fontWeight: '800', color: COLORS.ink, textAlign: 'center' },
  description: { color: COLORS.muted, textAlign: 'center', fontSize: 14, lineHeight: 21, marginTop: 8 },
  card: { backgroundColor: COLORS.white, borderRadius: 17, padding: 18, borderWidth: 1, borderColor: COLORS.line },
  selectionTitle: { fontSize: 18, fontWeight: '800', color: COLORS.ink, textAlign: 'center' },
  cardDescription: { color: COLORS.muted, fontSize: 13, lineHeight: 19, textAlign: 'center', marginTop: 6, marginBottom: 8 },
  primaryButton: { minHeight: 49, borderRadius: 11, backgroundColor: COLORS.brand, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 15, marginTop: 13 },
  primaryText: { color: COLORS.white, fontSize: 14, fontWeight: '800' },
  secondaryButton: { minHeight: 49, borderRadius: 11, borderWidth: 1, borderColor: COLORS.line, backgroundColor: COLORS.white, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 15, marginTop: 10 },
  secondaryText: { color: COLORS.ink, fontSize: 14, fontWeight: '700' },
  disabled: { opacity: 0.55 },
  hint: { color: COLORS.muted, fontSize: 12, textAlign: 'center', marginTop: 12 },
  previewCard: { backgroundColor: COLORS.white, borderRadius: 17, padding: 16, borderWidth: 1, borderColor: COLORS.line },
  previewTitle: { color: COLORS.ink, fontSize: 15, fontWeight: '800', marginBottom: 10 },
  previewImage: { width: '100%', height: 300, backgroundColor: (dark ? '#101a18' : '#f8faf9'), borderRadius: 10 },
  fileName: { color: COLORS.muted, fontSize: 12.5, marginTop: 9 },
  processingCard: { backgroundColor: COLORS.white, borderRadius: 17, padding: 22, alignItems: 'center', borderWidth: 1, borderColor: COLORS.line },
  processingTitle: { color: COLORS.ink, fontSize: 15, fontWeight: '800', marginTop: 13 },
  processingText: { color: COLORS.muted, fontSize: 13, lineHeight: 19, textAlign: 'center', marginTop: 6 },
  errorCard: { backgroundColor: (dark ? '#402725' : '#fff0ef'), borderRadius: 13, borderWidth: 1, borderColor: (dark ? '#75423e' : '#f4c7c3'), padding: 14 },
  errorTitle: { color: COLORS.danger, fontSize: 14, fontWeight: '800' },
  errorText: { color: (dark ? '#ffaaa3' : '#7f1d1d'), fontSize: 13, lineHeight: 18, marginTop: 5 },
  retryButton: { alignSelf: 'flex-start', marginTop: 12, paddingVertical: 8, paddingHorizontal: 13, borderRadius: 9, backgroundColor: COLORS.white },
  retryText: { color: COLORS.brand, fontSize: 13, fontWeight: '800' },
}) }
