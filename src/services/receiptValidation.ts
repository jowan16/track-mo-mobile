import { parseReceiptQR, parseReceiptText, type ParsedReceipt } from '@/services/receiptParser'

export type ReceiptValidationResult = {
  accepted: boolean
  reason: string
}

type ReceiptEvidence = {
  ocrText: string
  ocrDraft: ParsedReceipt | null
  qrPayload: string
  qrDraft: ParsedReceipt | null
}

const validAmount = (value: number | null | undefined) =>
  typeof value === 'number' && Number.isFinite(value) && value > 0

// Text recognition can extract words from any image. A total alone is not
// enough to prove that the photograph is a real purchase receipt.
function hasPrintedReceiptEvidence(text: string, draft: ParsedReceipt | null) {
  if (!text.trim() || !draft || !validAmount(draft.total)) return false

  const lines = text.replace(/\r/g, '\n').split('\n').map((line) => line.trim()).filter(Boolean)
  const hasMerchant = draft.merchant_name.trim().length >= 3
  const hasDate = Boolean(draft.receipt_date)
  const printedReceiptLabel = /\b(?:official\s+receipt|sales\s+invoice|tax\s+invoice|receipt|customer\s+copy|merchant\s+copy)\b/i.test(text)
  const checkoutEvidence = /\b(?:cashier|subtotal|sub\s+total|tendered|change\s+(?:due|amount)|vat(?:able|[\s-]+exempt)?|tin\s*(?:no\.?|number|:)|payment\s+method|gcash|paymaya|maya|credit\s+card|debit\s+card|paid\s+(?:via|with|by))\b/i.test(text) ||
    lines.some((line) => /^(?:CASH|CARD|E-WALLET)$/i.test(line) ||
      /^cash(?:\s+(?:paid|payment|received|tendered))?\s*[:\s]+\s*(?:₱|PHP\s*)?\d[\d,.]*/i.test(line))

  const pricedItemRows = lines.filter((line) => (
    /[A-Za-z]{3,}/.test(line) &&
    /(?:₱\s*|PHP\s*|P\s*)?\d[\d,]*\.\d{2}\b/i.test(line) &&
    !/\b(?:total|subtotal|sub\s+total|due|paid|amount|tax|vat|change|balance|discount|reference|invoice|receipt|date|time|cash|bank|transaction|tendered|payment|shipping|card|gcash|maya)\b/i.test(line)
  )).length
  const hasItems = draft.items.length > 0 || pricedItemRows > 0

  // Require a printed total PLUS corroborating checkout or line-item evidence.
  return (
    (printedReceiptLabel && (hasMerchant || hasDate || checkoutEvidence || hasItems)) ||
    (hasMerchant && checkoutEvidence && (hasDate || hasItems)) ||
    (pricedItemRows >= 2 && checkoutEvidence)
  )
}

function hasCompletedPaymentEvidence(text: string, draft: ParsedReceipt | null) {
  if (!draft || !validAmount(draft.total) || draft.transaction_status !== 'Successful') {
    return false
  }

  const paymentContext = /\b(?:payment|transaction|transfer|paid|purchase)\b/i.test(text)
  // Mobile-wallet screenshots often print "Reference No. 123456" or
  // "QRPH Invoice No. 123456" without a colon.
  const reference = /\b(?:reference\s*(?:no\.?|number|id)|ref\.?(?:\s*(?:no\.?|number|id))?|transaction\s*(?:no\.?|number|id)|confirmation\s*(?:no\.?|code)|approval\s*code|auth\s*code|(?:QR\s*PH|QRPH)\s*invoice\s*(?:no\.?|number))\s*[:#.-]?\s*[A-Za-z0-9-]*\d[A-Za-z0-9-]{3,}\b/i.test(text)
  return paymentContext &&
    (reference || (Boolean(draft.receipt_date) && Boolean(draft.bank_name || draft.merchant_name)))
}

function hasQrReceiptEvidence(payload: string, draft: ParsedReceipt | null) {
  if (!payload.trim() || !draft || !validAmount(draft.total)) return false

  // A QR Ph merchant/payment-request code is NOT proof that a transaction
  // occurred, even if it embeds a merchant name and an amount.
  const reference = /(?:transaction(?:id|reference)|reference(?:number|no|id)?|paymentreference|approvalcode|authcode|traceid|receipt(?:id|number|no)|invoice(?:id|number|no))["']?\s*[:=]\s*["']?[A-Za-z0-9-]{3,}/i.test(payload) ||
    /\b(?:transaction\s+(?:id|reference)|reference\s+(?:no|number|id))\s*[:#-]\s*[A-Za-z0-9-]{3,}/i.test(payload)
  const explicitReceiptNumber = /(?:receipt(?:id|number|no)|invoice(?:id|number|no))["']?\s*[:=]\s*["']?[A-Za-z0-9-]{3,}/i.test(payload)

  if (draft.transaction_status === 'Pending' || draft.transaction_status === 'Failed') return false

  return (
    (draft.transaction_status === 'Successful' &&
      (reference || (Boolean(draft.receipt_date) && Boolean(draft.bank_name || draft.merchant_name)))) ||
    (explicitReceiptNumber && Boolean(draft.receipt_date) && Boolean(draft.merchant_name))
  )
}

/**
 * Called after OCR/QR decoding but BEFORE opening the Expenses form.
 * Rejects generic pictures, arbitrary text, and uncompleted QR payment codes.
 * This is an evidence-based safeguard, not a guarantee of image authenticity.
 */
export function validateReceiptImage({
  ocrText,
  ocrDraft,
  qrPayload,
  qrDraft,
}: ReceiptEvidence): ReceiptValidationResult {
  // An incomplete transfer screenshot must never pass merely because
  // it contains receipt-like labels and an amount.
  if (
    ((ocrDraft?.transaction_status === 'Pending' || ocrDraft?.transaction_status === 'Failed') &&
      ocrDraft.receipt_type === 'payment') ||
    ((qrDraft?.transaction_status === 'Pending' || qrDraft?.transaction_status === 'Failed') &&
      qrDraft.receipt_type === 'payment')
  ) {
    return {
      accepted: false,
      reason: 'This image shows an incomplete or failed payment, not a completed transaction receipt.',
    }
  }

  // QR Ph/POS terminal slips can show a requested sale amount before the
  // transaction is complete. Do not accept one without an approval result,
  // even when it has a terminal ID, merchant, amount and date.
  const terminalSaleSlip = /\bSALE\s+AMOUNT\b/i.test(ocrText) &&
    /\b(?:PAYMENT\s+CHANNEL|TERMINAL\s+ID|TRANS\.?\s*TYPE)\b/i.test(ocrText)
  if (terminalSaleSlip && ocrDraft?.transaction_status !== 'Successful') {
    return {
      accepted: false,
      reason: 'This terminal slip does not show an approved payment. Scan the approved payment receipt instead.',
    }
  }

  if (
    hasCompletedPaymentEvidence(ocrText, ocrDraft) ||
    hasPrintedReceiptEvidence(ocrText, ocrDraft) ||
    hasQrReceiptEvidence(qrPayload, qrDraft)
  ) {
    return { accepted: true, reason: '' }
  }

  return {
    accepted: false,
    reason: 'This does not appear to be a valid receipt. Choose a clear photo of a purchase receipt or a completed payment confirmation showing its total.',
  }
}


/**
 * Second validation gate for the Expenses route.
 *
 * The form may be opened from an older app bundle or a restored navigation
 * state containing pre-validation OCR parameters. Never trust the serialized
 * receiptDraft alone when opening a scanner-sourced expense.
 */
export function validateReceiptRoute(params: {
  draft: ParsedReceipt
  receiptRawText?: string
  receiptQrPayload?: string
  receiptSource?: string
}): ReceiptValidationResult {
  // A scanned expense without a recognizable positive total cannot be
  // accepted, regardless of how much unrelated text OCR extracts.
  if (!validAmount(params.draft?.total)) {
    return {
      accepted: false,
      reason: 'No valid receipt total was found. Please scan a real receipt showing the purchase total.',
    }
  }

  const rawText = (params.receiptRawText ?? '').trim()
  const qrPayload = (params.receiptQrPayload ||
    (params.receiptSource === 'qr' ? rawText : '')).trim()
  const ocrText = rawText === qrPayload ? '' : rawText

  return validateReceiptImage({
    ocrText,
    ocrDraft: ocrText ? parseReceiptText(ocrText) : null,
    qrPayload,
    qrDraft: qrPayload ? parseReceiptQR(qrPayload) : null,
  })
}
