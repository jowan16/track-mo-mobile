import { describe, expect, it } from '@jest/globals'
import { formatReceiptItemPrices, parseReceiptQR, parseReceiptText } from '@/services/receiptParser'

describe('receipt parsing', () => {
  it('extracts merchant, date, total, and payment method from OCR text', () => {
    const parsed = parseReceiptText('SM SUPERMARKET\nDate: 2026-02-03\nTOTAL PHP 125.50\nGCASH')
    expect(parsed.merchant_name).toMatch(/SM Supermarket/i)
    expect(parsed.receipt_date).toBe('2026-02-03')
    expect(parsed.total).toBe(125.5)
    expect(parsed.payment_method).toBe('E-wallet')
  })

  it('does not mistake subtotal for the printed receipt total', () => {
    expect(parseReceiptText('Store\nSUBTOTAL 125.00').total).toBeNull()
  })

  it('keeps an ordinary store receipt in the normal receipt flow', () => {
    const parsed = parseReceiptText([
      'THE SM STORE',
      'Date: 2026-11-17',
      'Cotton Shirt 500.00',
      'TOTAL PHP 500.00',
      'Cash',
    ].join('\n'))

    expect(parsed.receipt_type).toBe('merchant')
    expect(parsed.merchant_name).toMatch(/SM Store/i)
    expect(parsed.receipt_date).toBe('2026-11-17')
    expect(parsed.total).toBe(500)
    expect(parsed.suggestedCategory).toBe('Shopping')
  })

  it('classifies an ordinary merchant QR as a merchant receipt', () => {
    const parsed = parseReceiptQR('https://merchant.example/pay?amount=50')
    expect(parsed.receipt_type).toBe('merchant')
  })

  it('extracts merchant and amount from a QR Ph EMV payload without inventing bank or payment status', () => {
    const payload = '0002010102125204581253036085406500.005802PH5912THE SM STORE6006MANILA6304ABCD'
    const parsed = parseReceiptQR(payload)

    expect(parsed.merchant_name).toBe('THE SM STORE')
    expect(parsed.total).toBe(500)
    expect(parsed.bank_name).toBe('')
    expect(parsed.transaction_status).toBe('')
    expect(parsed.receipt_type).toBe('merchant')
  })

  it('recognizes a successful payment QR and normalizes bank aliases', () => {
    const parsed = parseReceiptQR(JSON.stringify({ bank: 'BDO', amount: '500', status: 'SUCCESS', transactionId: 'abc' }))
    expect(parsed.receipt_type).toBe('payment')
    expect(parsed.bank_name).toBe('BDO Unibank')
    expect(parsed.total).toBe(500)
  })

  it('extracts payment provider, successful status, amount, and merchant from a photographed receipt', () => {
    const parsed = parseReceiptText([
      'BDO Pay',
      'PAYMENT SUCCESSFUL',
      'THE SM STORE',
      'Amount Paid: PHP 500.00',
      'Reference No: 123456789',
      '2026-11-17',
    ].join('\n'))

    expect(parsed.bank_name).toBe('BDO Pay')
    expect(parsed.transaction_status).toBe('Successful')
    expect(parsed.total).toBe(500)
    expect(parsed.merchant_name).toMatch(/SM Store/i)
    expect(parsed.receipt_type).toBe('payment')
    expect(parsed.suggestedCategory).toBe('Shopping')
  })

  it('does not label a pending QR payment as successful', () => {
    const parsed = parseReceiptQR(JSON.stringify({
      bank: 'Maya',
      amount: '125.50',
      status: 'PENDING',
      transactionId: 'pending-123',
    }))

    expect(parsed.bank_name).toBe('Maya')
    expect(parsed.transaction_status).toBe('Pending')
    expect(parsed.receipt_type).toBe('payment')
  })

  it('recognizes failed payment status from OCR text', () => {
    const parsed = parseReceiptText('GCash\nPayment Failed\nAmount: PHP 75.00')
    expect(parsed.bank_name).toBe('GCash')
    expect(parsed.transaction_status).toBe('Failed')
  })
})

describe('receipt parsing across unrelated merchants and terminal formats', () => {
  const terminalReceipt = (
    merchant: string,
    provider: string,
    merchantLabel: string,
    price: string,
  ) => [
    provider,
    merchantLabel === 'header' ? merchant : 'PAYMENT RECEIPT',
    ...(merchantLabel === 'header' ? [] : [merchantLabel + ': ' + merchant]),
    'MERCHANT ID ZXFC44551421',
    'TERMINAL ID 77882211',
    'PAYMENT CHANNEL QR Ph',
    'TRANS. TYPE SALE',
    'REF. NO. ZXFC777123',
    'DATE/TIME 2026/12/03 07:10:12',
    'APPROVED',
    'SALE AMOUNT PHP ' + price,
    'CONSUMER COPY',
  ].join('\n')

  it.each([
    ['SUNRISE FASHION BOUTIQUE', 'Maya', 'header', 'Shopping'],
    ['LUNA PHARMACY', 'BDO Pay', 'header', 'Medicine'],
    ['BAYANI TRANSPORT CO', 'Metrobank', 'header', 'Transportation'],
    ['NORTHSHORE GROCERY', 'BPI', 'Merchant Name', 'Food & Water'],
    ['HORIZON ELECTRICITY CO', 'RCBC', 'Merchant', 'Bills & Utilities'],
    ['ALPHA SERVICES', 'Maya', 'header', 'Others'],
  ])(
    'classifies %s with %s terminal (%s) as %s',
    (merchant, provider, merchantLabel, expectedCategory) => {
      const parsed = parseReceiptText(terminalReceipt(
        merchant, provider, merchantLabel, '600.00',
      ))
      expect(parsed.merchant_name).toBe(merchant)
      expect(parsed.suggestedCategory).toBe(expectedCategory)
      expect(parsed.bank_name).toBe(provider)
      expect(parsed.total).toBe(600)
      expect(parsed.payment_channel).toBe('QR Ph')
      expect(parsed.payment_method).toBe('')
      expect(parsed.items).toEqual([])
    },
  )

  it('uses the explicitly labeled merchant instead of merchant IDs on an unrelated bank slip', () => {
    const parsed = parseReceiptText([
      'BANK OF COMMERCE',
      'MERCHANT ID 787833001',
      'TERMINAL ID 90071155',
      'MERCHANT NAME: BANYAN PHARMACY',
      'PAYMENT CHANNEL QR Ph',
      'TRANS. TYPE SALE',
      'APPROVED',
      'SALE AMOUNT 45.00',
    ].join('\n'))
    expect(parsed.merchant_name).toBe('BANYAN PHARMACY')
    expect(parsed.suggestedCategory).toBe('Medicine')
    expect(parsed.total).toBe(45)
  })

  it('does not treat a store code or merchant number as a merchant name', () => {
    const parsed = parseReceiptText([
      'Maya',
      'OCEANIC RETAIL FASHION',
      'MERCHANT NO. 454344',
      'STORE CODE STORE9988',
      'TERMINAL ID 929399',
      'PAYMENT CHANNEL QR Ph',
      'TRANS. TYPE SALE',
      'APPROVED',
      'SALE AMOUNT 125.00',
    ].join('\n'))
    expect(parsed.merchant_name).toBe('OCEANIC RETAIL FASHION')
    expect(parsed.suggestedCategory).toBe('Shopping')
  })

  it('supports a merchant name on the next OCR line after its label', () => {
    const parsed = parseReceiptText([
      'Maya',
      'MERCHANT NAME:',
      'SUNSET RESTAURANT',
      'MERCHANT ID ABC987654',
      'TERMINAL ID 81818',
      'PAYMENT CHANNEL QR Ph',
      'TRANS. TYPE SALE',
      'APPROVED',
      'SALE AMOUNT PHP 92.00',
    ].join('\n'))
    expect(parsed.merchant_name).toBe('SUNSET RESTAURANT')
    expect(parsed.suggestedCategory).toBe('Food & Water')
  })

  it('supports a non-template merchant on a GCash completed-payment screenshot', () => {
    const parsed = parseReceiptText([
      'Payment',
      'OCEANIC HARDWARE SHOP',
      'Paid via GCash',
      'Total PHP 85.00',
      'Payment successfully processed',
      'Reference No. 777888999',
      'TikTok promotional offer',
    ].join('\n'))
    expect(parsed.merchant_name).toBe('OCEANIC HARDWARE SHOP')
    expect(parsed.suggestedCategory).toBe('Shopping')
    expect(parsed.bank_name).toBe('GCash')
  })
})

describe('QR Ph terminal payment slips', () => {
  const mayaTerminalReceipt = [
    'maya',
    'MCDO 964 CORDOVASOK1',
    'BABANG II SAN MIGUEL CORDOVA CEBU',
    'MERCHANT ID EFS20103B36D',
    'TERMINAL ID 22288106',
    'PAYMENT CHANNEL QR Ph',
    'TRANS. TYPE SALE',
    'BATCH NO.: 000902 TRACE NO.: 016440',
    'REF. NO. EBFA21B9AFF9',
    'REQ. REF. NO. FE51E9C24CE9',
    'APPR. CODE JY3DBL',
    'DATE/TIME 2026/12/03 00:24:26',
    '----- APPROVED -----',
    'SALE AMOUNT ₱177.00',
    '--- CONSUMER COPY ---',
    'MODEL: A920 APP: 1.3.6_20230901',
  ].join('\n')

  it('recognizes the merchant, amount, channel, date, and approval metadata on a Maya terminal slip', () => {
    const parsed = parseReceiptText(mayaTerminalReceipt)
    expect(parsed.merchant_name).toBe('MCDO 964 CORDOVASOK1')
    expect(parsed.bank_name).toBe('Maya')
    expect(parsed.payment_channel).toBe('QR Ph')
    expect(parsed.transaction_type).toBe('SALE')
    expect(parsed.payment_method).toBe('')
    expect(parsed.receipt_date).toBe('2026-12-03')
    expect(parsed.total).toBe(177)
    expect(parsed.transaction_status).toBe('Successful')
    expect(parsed.receipt_type).toBe('payment')
    expect(parsed.suggestedCategory).toBe('Food & Water')
    expect(parsed.reference_number).toBe('EBFA21B9AFF9')
    expect(parsed.trace_number).toBe('016440')
    expect(parsed.approval_code).toBe('JY3DBL')
    expect(formatReceiptItemPrices(parsed.items)).toBe('')
  })

  it('recognizes sale amount printed below the amount label on separate OCR lines', () => {
    const parsed = parseReceiptText([
      'maya',
      'MCDO 964 CORDOVASOK1',
      'MERCHANT ID 123',
      'PAYMENT CHANNEL QR Ph',
      'TRANS. TYPE SALE',
      'REF. NO.',
      'EBFA21B9AFF9',
      'APPR. CODE',
      'JY3DBL',
      'DATE/TIME 2026/12/03 00:24:26',
      'APPROVED',
      'SALE AMOUNT',
      'P177.00',
      'CONSUMER COPY',
    ].join('\n'))
    expect(parsed.merchant_name).toBe('MCDO 964 CORDOVASOK1')
    expect(parsed.reference_number).toBe('EBFA21B9AFF9')
    expect(parsed.approval_code).toBe('JY3DBL')
    expect(parsed.total).toBe(177)
    expect(parsed.suggestedCategory).toBe('Food & Water')
    expect(parsed.items).toHaveLength(0)
  })

  it('does not assign the payer a Maya wallet when the slip only says QR Ph', () => {
    const parsed = parseReceiptText(mayaTerminalReceipt)
    expect(parsed.bank_name).toBe('Maya')
    expect(parsed.payment_method).toBe('')
  })

  it('does not extract reference, terminal or model IDs as purchased products', () => {
    const parsed = parseReceiptText(mayaTerminalReceipt)
    expect(parsed.items).toEqual([])
    expect(formatReceiptItemPrices(parsed.items)).toBe('')
  })
})

describe('GCash payment screenshot recognition', () => {
  const exampleConfirmation = [
    'Payment',
    'MCDO 964 CORDOVASOK1',
    'Paid via GCash',
    'Amount 177.00',
    'Total ₱ 177.00',
    'Your payment was successfully processed. You may present',
    'reference number below as your proof of payment.',
    'Date Dec 03, 2026 12:24 AM',
    'Reference No. 544876638',
    'QRPH Invoice No. 191188',
    'Merry GCash',
    'TikTok Shop',
    'Get ₱20 OFF',
    'No minimum spend',
    'Pay Online With GCash',
    'Download',
    'Share',
  ].join('\n')

  it('reads the visible GCash confirmation details without taking a promotional offer as a purchase', () => {
    const receipt = parseReceiptText(exampleConfirmation)

    expect(receipt.merchant_name).toBe('MCDO 964 CORDOVASOK1')
    expect(receipt.bank_name).toBe('GCash')
    expect(receipt.payment_method).toBe('E-wallet')
    expect(receipt.suggestedCategory).toBe('Food & Water')
    expect(receipt.total).toBe(177)
    expect(receipt.receipt_date).toBe('2026-12-03')
    expect(receipt.transaction_status).toBe('Successful')
    expect(receipt.receipt_type).toBe('payment')
    expect(receipt.reference_number).toBe('544876638')
    expect(receipt.invoice_number).toBe('191188')
    expect(formatReceiptItemPrices(receipt.items)).toBe('')
  })

  it('retains the paid-to merchant even if a different known store is advertised below', () => {
    const receipt = parseReceiptText([
      'Payment',
      'MCDO 964 CORDOVASOK1',
      'Paid via GCash',
      'Total ₱ 177.00',
      'Payment Successfully Processed',
      'Reference No. 544876638',
      'Promotional offer from WATSONS',
    ].join('\n'))
    expect(receipt.merchant_name).toBe('MCDO 964 CORDOVASOK1')
    expect(receipt.suggestedCategory).toBe('Food & Water')
  })

  it('recognizes reference and invoice numbers on lines after their labels', () => {
    const receipt = parseReceiptText([
      'Payment',
      'MCDO 964 CORDOVASOK1',
      'Paid via GCash',
      'Total ₱177.00',
      'Payment Successful',
      'Reference No.',
      '544876638',
      'QRPH Invoice No.',
      '191188',
    ].join('\n'))
    expect(receipt.reference_number).toBe('544876638')
    expect(receipt.invoice_number).toBe('191188')
  })

  it('reads invoice and reference fields from structured completed-payment QR data', () => {
    const receipt = parseReceiptQR(JSON.stringify({
      merchant: 'MCDO 964 CORDOVASOK1',
      bank: 'GCash',
      amount: 177,
      status: 'SUCCESS',
      transactionId: 'ref12345',
      qrph_invoice_no: 'inv12345',
    }))
    expect(receipt.reference_number).toBe('ref12345')
    expect(receipt.invoice_number).toBe('inv12345')
    expect(receipt.bank_name).toBe('GCash')
    expect(receipt.suggestedCategory).toBe('Food & Water')
  })
})

describe('QR payment merchant and provider separation', () => {
  it('detects the actual store separately from GCash on an OCR payment confirmation', () => {
    const parsed = parseReceiptText([
      'GCash',
      'Payment Successful',
      'Paid to: THE SM STORE',
      'Amount Paid: PHP 500.00',
      'Reference No: 123456789',
      '2026-11-17',
    ].join('\n'))

    expect(parsed.merchant_name).toBe('THE SM STORE')
    expect(parsed.bank_name).toBe('GCash')
    expect(parsed.payment_method).toBe('E-wallet')
    expect(parsed.suggestedCategory).toBe('Shopping')
  })

  it('detects a person paid using MariBank without treating the bank as recipient', () => {
    const parsed = parseReceiptText([
      'MariBank',
      'Transfer Successful',
      'Recipient Name: Maria Santos',
      'Amount Paid: PHP 250.00',
      'Reference No: TX123456',
      '2026-12-02',
    ].join('\n'))

    expect(parsed.merchant_name).toBe('Maria Santos')
    expect(parsed.bank_name).toBe('MariBank')
    expect(parsed.payment_method).toBe('Bank transfer')
  })

  it('does not invent a merchant from the GCash or MariBank app logo', () => {
    for (const provider of ['GCash', 'MariBank']) {
      const parsed = parseReceiptText([
        provider,
        'Payment Successful',
        'Amount Paid: PHP 100.00',
        'Reference No: ABC123',
        '2026-12-02',
      ].join('\n'))
      expect(parsed.merchant_name).toBe('')
      expect(parsed.bank_name).toBe(provider)
    }
  })

  it('reads structured QR wallet and merchant separately', () => {
    const parsed = parseReceiptQR(JSON.stringify({
      wallet: 'GCash',
      merchant: 'Jollibee',
      paymentMethod: 'GCash',
      amount: 250,
      status: 'SUCCESS',
      transactionId: 'abc123',
    }))
    expect(parsed.merchant_name).toBe('Jollibee')
    expect(parsed.bank_name).toBe('GCash')
    expect(parsed.payment_method).toBe('E-wallet')
    expect(parsed.suggestedCategory).toBe('Food & Water')
  })

  it('reads structured QR bank and recipient separately', () => {
    const parsed = parseReceiptQR(JSON.stringify({
      bank: 'MariBank',
      recipientName: 'Juan Dela Cruz',
      amount: 100,
      status: 'SUCCESS',
      transactionId: 'abc123',
    }))
    expect(parsed.merchant_name).toBe('Juan Dela Cruz')
    expect(parsed.bank_name).toBe('MariBank')
    expect(parsed.payment_method).toBe('Bank transfer')
    expect(parsed.suggestedCategory).toBe('Others')
  })

  it('does not treat GCash as the merchant in QR data when a recipient is provided', () => {
    const parsed = parseReceiptQR(JSON.stringify({
      merchant: 'GCash',
      recipient: 'Jollibee',
      bank: 'GCash',
      amount: 250,
      status: 'SUCCESS',
    }))
    expect(parsed.merchant_name).toBe('Jollibee')
    expect(parsed.bank_name).toBe('GCash')
  })

  it('does not infer a wallet provider from a business that contains a provider brand word', () => {
    const parsed = parseReceiptQR(JSON.stringify({
      merchant: "Maya's Bakery",
      amount: 120,
      status: 'SUCCESS',
    }))
    expect(parsed.merchant_name).toBe("Maya's Bakery")
    expect(parsed.bank_name).toBe('')
    expect(parsed.payment_method).toBe('')
    expect(parsed.suggestedCategory).toBe('Food & Water')
  })

  it('leaves merchant unknown when only the payment bank is embedded', () => {
    const parsed = parseReceiptQR(JSON.stringify({
      bank: 'BDO',
      amount: 200,
      status: 'SUCCESS',
      transactionId: 'ref123',
    }))
    expect(parsed.merchant_name).toBe('')
    expect(parsed.bank_name).toBe('BDO Unibank')
  })

  it('handles nested recipient and wallet names without mixing up their roles', () => {
    const parsed = parseReceiptQR(JSON.stringify({
      recipient: { name: 'Maria Santos' },
      wallet: { name: 'Maya' },
      amount: 89,
      status: 'SUCCESS',
      transactionId: 'abc123',
    }))
    expect(parsed.merchant_name).toBe('Maria Santos')
    expect(parsed.bank_name).toBe('Maya')
    expect(parsed.payment_method).toBe('E-wallet')
  })
})

describe('QR payment receipt category detection', () => {
  it('classifies an unfamiliar merchant using QR Ph MCC tag 52', () => {
    const field = (tag: string, value: string) =>
      tag + String(value.length).padStart(2, '0') + value
    const qr = [
      field('00', '01'),
      field('52', '5912'),
      field('53', '608'),
      field('54', '125.50'),
      field('58', 'PH'),
      field('59', 'ABC COMPANY'),
      field('63', 'ABCD'),
    ].join('')

    const parsed = parseReceiptQR(qr)
    expect(parsed.merchant_name).toBe('ABC COMPANY')
    expect(parsed.suggestedCategory).toBe('Medicine')
    expect(parsed.total).toBe(125.5)
    expect(parsed.receipt_type).toBe('merchant')
  })

  it('uses QR merchant category codes for grocery, dining, utilities and transit', () => {
    for (const [mcc, category] of [
      ['5411', 'Food & Water'],
      ['5812', 'Food & Water'],
      ['4900', 'Bills & Utilities'],
      ['4121', 'Transportation'],
      ['7832', 'Entertainment'],
      ['6513', 'Rent'],
    ]) {
      const parsed = parseReceiptQR(JSON.stringify({
        merchant: 'ABC COMPANY', merchant_category_code: mcc, amount: 25,
      }))
      expect(parsed.suggestedCategory).toBe(category)
    }
  })

  it('reads explicit QR category labels when an MCC is unavailable', () => {
    expect(parseReceiptQR(JSON.stringify({
      merchant: 'ABC COMPANY', merchant_category: 'Restaurant', amount: 45,
    })).suggestedCategory).toBe('Food & Water')
    expect(parseReceiptQR(JSON.stringify({
      merchant: 'ABC COMPANY', merchant_type: 'Pharmacy', amount: 70,
    })).suggestedCategory).toBe('Medicine')
    expect(parseReceiptQR(JSON.stringify({
      merchant: 'ABC COMPANY', category: 'Fashion', amount: 50,
    })).suggestedCategory).toBe('Shopping')
  })

  it('uses the merchant business name when the QR has no category field', () => {
    const parsed = parseReceiptQR(JSON.stringify({
      merchant: 'The Neighborhood Pharmacy', amount: 200,
      bank: 'BPI', status: 'SUCCESS',
    }))
    expect(parsed.suggestedCategory).toBe('Medicine')
    expect(parsed.merchant_name).toBe('The Neighborhood Pharmacy')
  })

  it('does not guess an expense category from the payment provider alone', () => {
    const parsed = parseReceiptQR(JSON.stringify({
      merchant: 'ABC COMPANY',
      bank: 'GCash',
      status: 'SUCCESS',
      amount: 150,
    }))
    expect(parsed.suggestedCategory).toBe('Others')
  })

  it('does not overrule a known merchant with an unknown MCC', () => {
    const parsed = parseReceiptQR(JSON.stringify({
      merchant: 'A Neighborhood Restaurant', mcc: '0000', amount: 85,
    }))
    expect(parsed.suggestedCategory).toBe('Food & Water')
  })
})

describe('receipt item-only details', () => {
  it('shows medicine product names instead of the whole receipt text', () => {
    const parsed = parseReceiptText([
      'MERCURY DRUG',
      'SALES INVOICE',
      'DATE: 2026-12-02',
      'BIOGESIC 15.00',
      'NEOZEP 30.00',
      'TOTAL PHP 45.00',
      'CASH 50.00',
      'CHANGE 5.00',
    ].join('\n'))
    expect(formatReceiptItemPrices(parsed.items)).toBe('BIOGESIC — ₱15.00\nNEOZEP — ₱30.00')
    expect(formatReceiptItemPrices(parsed.items)).not.toMatch(/CASH|TOTAL|DATE|MERCURY/i)
  })

  it('recognizes separate quantity, product, and price OCR rows', () => {
    const parsed = parseReceiptText([
      'OFFICIAL RECEIPT',
      'BIOGESIC 500MG',
      '2 PCS',
      '30.00',
      'NEOZEP',
      '20.00',
      'TOTAL 50.00',
    ].join('\n'))
    expect(formatReceiptItemPrices(parsed.items)).toContain('BIOGESIC 500MG — ₱30.00')
    expect(formatReceiptItemPrices(parsed.items)).toContain('NEOZEP — ₱20.00')
  })

  it('formats structured QR line-item names without transaction metadata', () => {
    const draft = parseReceiptQR(JSON.stringify({
      merchant: 'Pharmacy',
      total: 55,
      status: 'SUCCESS',
      items: [
        { name: 'Biogesic', price: 15 },
        { name: 'Neozep', price: 40 },
      ],
    }))
    expect(formatReceiptItemPrices(draft.items)).toBe('Biogesic — ₱15.00\nNeozep — ₱40.00')
  })

  it('ignores payment summary labels as item names', () => {
    const receipt = parseReceiptText([
      'GCash',
      'PAYMENT SUCCESSFUL',
      'Amount Paid: PHP 500.00',
      'Reference No: 123456',
      '2026-12-02',
    ].join('\n'))
    expect(receipt.items).toEqual([])
    expect(formatReceiptItemPrices(receipt.items)).toBe('')
  })

  it('keeps the pharmacy merchant separate from a single-word product', () => {
    const parsed = parseReceiptText([
      'MERCURY DRUG',
      'BIOGESIC 15.00',
      'NEOZEP 30.00',
      'TOTAL PHP 45.00',
    ].join('\n'))

    expect(formatReceiptItemPrices(parsed.items)).toBe(
      'BIOGESIC — ₱15.00\nNEOZEP — ₱30.00',
    )
  })

  it('keeps actual medicine product names but not amount-paid rows', () => {
    const receipt = parseReceiptText([
      'MERCURY DRUG',
      'BIOGESIC 15.00',
      'NEOZEP 30.00',
      'TOTAL PHP 45.00',
      'Amount Paid: PHP 50.00',
      'CHANGE 5.00',
    ].join('\n'))
    expect(formatReceiptItemPrices(receipt.items)).toBe('BIOGESIC — ₱15.00\nNEOZEP — ₱30.00')
  })

  it('rejects the ORDER X @ column heading as an item', () => {
    const draft = parseReceiptText([
      'PHARMACY SALES INVOICE',
      'ORDER X @',
      '225.00',
      'TOTAL 225.00',
      'CASH',
    ].join('\n'))
    expect(formatReceiptItemPrices(draft.items)).toBe('')
  })

  it('extracts quantities from two-price product rows without keeping their prices', () => {
    const draft = parseReceiptText([
      'MERCURY DRUG',
      'ORDER X @',
      'BIOGESIC 2 PCS 15.00 30.00',
      'NEOZEP 3 20.00 60.00',
      'TOTAL 90.00',
    ].join('\n'))
    expect(formatReceiptItemPrices(draft.items)).toBe('BIOGESIC — ₱30.00\nNEOZEP — ₱60.00')
  })

  it('extracts quantities written before names or with an x suffix', () => {
    const draft = parseReceiptText([
      'MERCURY DRUG',
      '2 BIOGESIC 30.00',
      'NEOZEP x3 60.00',
      'TOTAL 90.00',
    ].join('\n'))
    expect(formatReceiptItemPrices(draft.items)).toBe('BIOGESIC — ₱30.00\nNEOZEP — ₱60.00')
  })

  it('shows structured QR quantities and excludes item prices', () => {
    const draft = parseReceiptQR(JSON.stringify({
      merchant: 'Pharmacy',
      amount: 150,
      status: 'SUCCESS',
      items: [
        { name: 'Biogesic', quantity: 2, price: 15, line_total: 30 },
        { name: 'Neozep', quantity: 3, price: 40, line_total: 120 },
      ],
    }))
    expect(formatReceiptItemPrices(draft.items)).toBe('Biogesic — ₱30.00\nNeozep — ₱120.00')
  })

  it('extracts products with whole-peso prices from OCR', () => {
    const parsed = parseReceiptText([
      'MERCURY DRUG',
      'SALES INVOICE',
      'BIOGESIC 15',
      'NEOZEP 30',
      'TOTAL 45.00',
      'CASH 50.00',
    ].join('\n'))
    expect(formatReceiptItemPrices(parsed.items)).toBe('BIOGESIC — ₱15.00\nNEOZEP — ₱30.00')
  })

  it('extracts product names when OCR places the price on the next line', () => {
    const parsed = parseReceiptText([
      'MERCURY DRUG',
      'OFFICIAL RECEIPT',
      'BIOGESIC',
      '15',
      'NEOZEP',
      '30',
      'TOTAL 45.00',
    ].join('\n'))
    expect(formatReceiptItemPrices(parsed.items)).toBe('BIOGESIC — ₱15.00\nNEOZEP — ₱30.00')
  })

  it('never fills products from a total amount or order header', () => {
    const parsed = parseReceiptText('MERCURY DRUG\nORDER X @\n225\nTOTAL 225.00\nCASH')
    expect(formatReceiptItemPrices(parsed.items)).toBe('')
  })

  it('extracts the photographed Golden Roast Chicken invoice without metadata noise', () => {
    const ocrText = [
      'GOLDEN ROAST CHICKEN INC.',
      'Operated by: GOLDEN ROAST CHICKEN INC.',
      'VAT REG TIN 209-447-234-016',
      'CITY TIME SQUARE MANTAWI INTERNATIONAL DRIVE',
      'S/N: KIC14025J15010',
      'MIN: 26060313345742903',
      'PTU No: FP062026-080-0611636-00016',
      'Date Issued: 06/04/2026',
      'SALES INVOICE',
      'Nov 10 2026 (Tue)',
      'TM#0012 INV#00007616',
      '* CLAIM# 8 *',
      'P.BLLY R.SOLO 180.00V',
      '1 ORDER x @ 180.00',
      'CUCUMBER GLASS 45.00V',
      '1 ORDER x @ 45.00',
      'TOTAL 225.00',
      'CASH 500.00',
      'CHANGE 275.00',
      'VATable Sales 200.89',
      'VAT Amount 24.11',
    ].join('\n')

    const parsed = parseReceiptText(ocrText)
    expect(parsed.total).toBe(225)
    expect(formatReceiptItemPrices(parsed.items)).toBe(
      'P.BLLY R.SOLO — ₱180.00\nCUCUMBER GLASS — ₱45.00',
    )
    expect(formatReceiptItemPrices(parsed.items)).not.toMatch(/MIN|CLAIM|ORDER|TIN|VAT|CASH|RDER/)
  })

  it('extracts restaurant item prices printed on separate OCR lines with VAT suffixes', () => {
    const parsed = parseReceiptText([
      'GOLDEN ROAST CHICKEN',
      'SALES INVOICE',
      'CLAIM# 8',
      'P.BLLY R.SOLO',
      '180.00V',
      '1 ORDER x @ 180.00',
      'CUCUMBER GLASS',
      '45.00V',
      '1 ORDER x @ 45.00',
      'TOTAL 225.00',
    ].join('\n'))

    expect(formatReceiptItemPrices(parsed.items)).toBe(
      'P.BLLY R.SOLO — ₱180.00\nCUCUMBER GLASS — ₱45.00',
    )
  })

  it('does not treat receipt header IDs or partial ORDER labels as products', () => {
    const parsed = parseReceiptText([
      'MIN: 26060313345742903',
      'S/N: KIC14025J15010',
      'SALES INVOICE',
      'Nov 10 2026',
      'CLAIM# 8',
      'RDER 180.00',
      'TOTAL 225.00',
    ].join('\n'))

    expect(formatReceiptItemPrices(parsed.items)).toBe('')
  })

  it('recovers both items when OCR merges ORDER breakdowns into product rows', () => {
    const receipt = parseReceiptText([
      'GOLDEN ROAST CHICKEN INC.',
      'SALES INVOICE',
      'P.BLLY R.SOLO 180.00V 1 ORDER x @ 180.00',
      'CUCUMBER GLASS 45.00V 1 ORDER x @ 45.00',
      'TOTAL 225.00',
    ].join('\n'))

    expect(formatReceiptItemPrices(receipt.items)).toBe(
      'P.BLLY R.SOLO — ₱180.00\nCUCUMBER GLASS — ₱45.00',
    )
  })

  it('recovers both items when OCR combines separate rows into a single line', () => {
    const receipt = parseReceiptText([
      'GOLDEN ROAST CHICKEN INC.',
      'SALES INVOICE',
      'P.BLLY R.SOLO 180.00V CUCUMBER GLASS 45.00V',
      'TOTAL 225.00',
    ].join('\n'))

    expect(formatReceiptItemPrices(receipt.items)).toBe(
      'P.BLLY R.SOLO — ₱180.00\nCUCUMBER GLASS — ₱45.00',
    )
  })

  it('recovers a product name split across OCR lines', () => {
    const receipt = parseReceiptText([
      'GOLDEN ROAST CHICKEN INC.',
      'SALES INVOICE',
      'P.BLLY R.SOLO 180.00V',
      '1 ORDER x @ 180.00',
      'CUCUMBER',
      'GLASS 45.00V',
      '1 ORDER x @ 45.00',
      'TOTAL 225.00',
    ].join('\n'))

    expect(formatReceiptItemPrices(receipt.items)).toBe(
      'P.BLLY R.SOLO — ₱180.00\nCUCUMBER GLASS — ₱45.00',
    )
  })

  it('does not display stale OCR IDs as purchased items', () => {
    expect(formatReceiptItemPrices([
      { item_name: 'RDER', quantity: 1, unit_price: 180, line_total: 180 },
      { item_name: 'MIN', quantity: 1, unit_price: null, line_total: 26060313345742903 },
      { item_name: 'CLAIM#', quantity: 1, unit_price: 8, line_total: 8 },
    ])).toBe('')
  })

  it('leaves Receipt Details blank when the scan contains no product names', () => {
    const draft = parseReceiptText('GCash\nPAYMENT SUCCESSFUL\nAmount Paid: PHP 500.00\nReference No: 123456\n2026-12-02')
    expect(formatReceiptItemPrices(draft.items)).toBe('')
  })
})
