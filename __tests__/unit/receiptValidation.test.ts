import { describe, expect, it } from '@jest/globals'
import { parseReceiptQR, parseReceiptText } from '@/services/receiptParser'
import { validateReceiptImage, validateReceiptRoute } from '@/services/receiptValidation'

function check(ocrText = '', qrPayload = '') {
  return validateReceiptImage({
    ocrText,
    ocrDraft: ocrText ? parseReceiptText(ocrText) : null,
    qrPayload,
    qrDraft: qrPayload ? parseReceiptQR(qrPayload) : null,
  })
}

describe('receipt image acceptance', () => {
  it('accepts an ordinary store receipt with a total and payment details', () => {
    const result = check('SM SUPERMARKET\nDate: 2026-12-02\nTOTAL PHP 125.50\nGCASH')
    expect(result.accepted).toBe(true)
  })

  it('accepts a single-item printed receipt with cash as payment', () => {
    const result = check('THE SM STORE\nDate: 2026-11-17\nCotton Shirt 500.00\nTOTAL PHP 500.00\nCash')
    expect(result.accepted).toBe(true)
  })

  it('accepts a cash receipt with explicit receipt heading and total', () => {
    const result = check('OFFICIAL RECEIPT\nLOCAL STORE\nDate: 2026-12-01\nTOTAL PHP 200.00')
    expect(result.accepted).toBe(true)
  })

  it('accepts an approved Maya QR Ph terminal receipt with a sale amount', () => {
    const receipt = [
      'maya',
      'MCDO 964 CORDOVASOK1',
      'BABANG II SAN MIGUEL CORDOVA CEBU',
      'MERCHANT ID EFS20103B36D',
      'TERMINAL ID 22288106',
      'PAYMENT CHANNEL QR Ph',
      'TRANS. TYPE SALE',
      'TRACE NO.: 016440',
      'REF. NO. EBFA21B9AFF9',
      'APPR. CODE JY3DBL',
      'DATE/TIME 2026/12/03 00:24:26',
      'APPROVED',
      'SALE AMOUNT ₱177.00',
      'CONSUMER COPY',
    ].join('\n')

    expect(check(receipt).accepted).toBe(true)
    expect(validateReceiptRoute({
      draft: parseReceiptText(receipt),
      receiptRawText: receipt,
      receiptSource: 'image',
    }).accepted).toBe(true)
  })

  it('rejects a terminal sale receipt without payment approval', () => {
    const unapproved = [
      'maya',
      'MCDO 964 CORDOVASOK1',
      'TERMINAL ID 22288106',
      'PAYMENT CHANNEL QR Ph',
      'TRANS. TYPE SALE',
      'DATE/TIME 2026/12/03 00:24:26',
      'SALE AMOUNT ₱177.00',
    ].join('\n')

    expect(check(unapproved).accepted).toBe(false)
  })

  it('rejects a declined QR Ph terminal receipt even with printed sale amount', () => {
    const declined = [
      'maya',
      'MCDO 964 CORDOVASOK1',
      'PAYMENT CHANNEL QR Ph',
      'TRANS. TYPE SALE',
      'DATE/TIME 2026/12/03 00:24:26',
      'DECLINED',
      'SALE AMOUNT ₱177.00',
    ].join('\n')
    expect(check(declined).accepted).toBe(false)
  })

  it('accepts a GCash payment confirmation screenshot with no QR code visible', () => {
    const screenshot = [
      'Payment',
      'MCDO 964 CORDOVASOK1',
      'Paid via GCash',
      'Amount 177.00',
      'Total ₱ 177.00',
      'Your payment was successfully processed.',
      'Date Dec 03, 2026 12:24 AM',
      'Reference No. 544876638',
      'QRPH Invoice No. 191188',
      'Merry GCash',
      'TikTok Shop',
      'Get ₱20 OFF',
    ].join('\n')

    expect(check(screenshot).accepted).toBe(true)
    expect(validateReceiptRoute({
      draft: parseReceiptText(screenshot),
      receiptRawText: screenshot,
      receiptSource: 'image',
    }).accepted).toBe(true)
  })

  it('accepts a completed payment screenshot with Reference No. and no printed date', () => {
    expect(check([
      'Payment',
      'MCDO 964 CORDOVASOK1',
      'Paid via GCash',
      'Total ₱ 177.00',
      'Payment Successful',
      'Reference No. 544876638',
    ].join('\n')).accepted).toBe(true)
  })

  it('rejects a pending GCash payment despite amount and reference number', () => {
    const pending = [
      'Payment',
      'MCDO 964 CORDOVASOK1',
      'Paid via GCash',
      'Total ₱ 177.00',
      'Payment Pending',
      'Reference No. 544876638',
    ].join('\n')
    expect(check(pending).accepted).toBe(false)
  })

  it('accepts a completed mobile payment receipt containing an amount and reference', () => {
    const result = check('BDO Pay\nPAYMENT SUCCESSFUL\nAmount Paid: PHP 500.00\nReference No: 123456789\n2026-11-17')
    expect(result.accepted).toBe(true)
  })

  it('rejects a photo without recognizable text or QR', () => {
    const result = check()
    expect(result.accepted).toBe(false)
    expect(result.reason).toMatch(/valid receipt/i)
  })

  it('rejects screenshots of ordinary written text', () => {
    const result = check('Meeting notes\nDiscuss travel plans\nDo the laundry')
    expect(result.accepted).toBe(false)
  })

  it('rejects a report with a date and total but no sale evidence', () => {
    const result = check('PROJECT BUDGET REPORT\nDate: 2026-11-14\nTOTAL PHP 400.00\nPROJECT COMPLETED')
    expect(result.accepted).toBe(false)
  })

  it('rejects a shopping list that contains an item price and a total', () => {
    const result = check('SHOPPING LIST\nDate: 2026-11-14\nMilk 40.00\nTOTAL PHP 40.00')
    expect(result.accepted).toBe(false)
  })

  it('rejects a shopping list with two priced items even when a date and total appear', () => {
    const result = check([
      'SHOPPING LIST',
      'Date: 2026-12-02',
      'Milk 40.00',
      'Bread 35.00',
      'TOTAL PHP 75.00',
    ].join('\n'))
    expect(result.accepted).toBe(false)
  })

  it('rejects a generic QR URL even when it contains an amount', () => {
    const result = check('', 'https://merchant.example/pay?amount=50')
    expect(result.accepted).toBe(false)
  })

  it('rejects a merchant QR Ph code with no completed payment evidence', () => {
    const qr = '0002010102125204581253036085406500.005802PH5912THE SM STORE6006MANILA6304ABCD'
    expect(check('', qr).accepted).toBe(false)
  })

  it('rejects a pending QR transfer', () => {
    const qr = JSON.stringify({ bank: 'Maya', amount: '125.50', status: 'PENDING', transactionId: 'pending-123' })
    const result = check('', qr)
    expect(result.accepted).toBe(false)
    expect(result.reason).toMatch(/incomplete|failed/i)
  })

  it('rejects a failed payment screenshot', () => {
    const result = check('GCash\nPAYMENT FAILED\nAmount Paid: PHP 75.00\nReference No: FAILED123\nDate: 2026-12-02')
    expect(result.accepted).toBe(false)
    expect(result.reason).toMatch(/incomplete|failed/i)
  })

  it('accepts a completed payment QR containing amount and transaction reference', () => {
    const qr = JSON.stringify({ bank: 'BDO', amount: '500', status: 'SUCCESS', transactionId: 'abc123' })
    expect(check('', qr).accepted).toBe(true)
  })

  it('accepts a structured invoice QR with receipt number, amount, merchant, and date', () => {
    const qr = JSON.stringify({ receiptNo: 'receipt-123', merchant: 'LOCAL SHOP', date: '2026-12-01', amount: '100.00' })
    expect(check('', qr).accepted).toBe(true)
  })

  it('accepts a printed receipt even when the image also contains a static merchant QR', () => {
    const qr = 'https://merchant.example/pay?amount=125.50'
    const ocr = 'SM SUPERMARKET\nDate: 2026-12-02\nTOTAL PHP 125.50\nGCASH'
    expect(check(ocr, qr).accepted).toBe(true)
  })
})


describe('scanner route validation', () => {
  it('rejects the non-receipt screenshot even if an old scanner passes it to Expenses', () => {
    const screenText = [
      'Pull Latest Code',
      '88',
      'improve Expense Scanner(5)',
      'Edit Database Template',
      'track-mo-pake-ko',
      'Create OJT Journal',
      'Improve Integration Testing Scan the QR code above to open',
      'Download Mobile Extension',
    ].join('\n')
    const result = validateReceiptRoute({
      draft: parseReceiptText(screenText),
      receiptRawText: screenText,
      receiptSource: 'image',
    })
    expect(result.accepted).toBe(false)
    expect(result.reason).toMatch(/receipt total/i)
  })

  it('rejects forged or stale OCR drafts with no parsed receipt evidence', () => {
    const result = validateReceiptRoute({
      draft: {
        ...parseReceiptText('Random computer screenshot with no receipt'),
        total: 100,
      },
      receiptRawText: 'Random computer screenshot with no receipt',
      receiptSource: 'image',
    })
    expect(result.accepted).toBe(false)
  })

  it('accepts a legitimate OCR receipt route', () => {
    const ocrText = 'SM SUPERMARKET\nDate: 2026-12-02\nTOTAL PHP 125.50\nGCASH'
    expect(validateReceiptRoute({
      draft: parseReceiptText(ocrText),
      receiptRawText: ocrText,
      receiptSource: 'image',
      receiptQrPayload: '',
    }).accepted).toBe(true)
  })

  it('accepts a completed payment QR route', () => {
    const qr = JSON.stringify({ bank: 'BDO', amount: '500', status: 'SUCCESS', transactionId: 'abc123' })
    expect(validateReceiptRoute({
      draft: parseReceiptQR(qr),
      receiptRawText: qr,
      receiptSource: 'qr',
      receiptQrPayload: qr,
    }).accepted).toBe(true)
  })

  it('rejects pending QR payment routes', () => {
    const qr = JSON.stringify({ bank: 'Maya', amount: '125.50', status: 'PENDING', transactionId: 'pending-123' })
    expect(validateReceiptRoute({
      draft: parseReceiptQR(qr),
      receiptRawText: qr,
      receiptSource: 'qr',
      receiptQrPayload: qr,
    }).accepted).toBe(false)
  })
})
