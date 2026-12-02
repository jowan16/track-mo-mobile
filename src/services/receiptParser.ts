export type ParsedReceiptItem = {
  item_name: string
  quantity: number
  unit_price: number | null
  line_total: number | null
}

export type ParsedReceipt = {
  merchant_name: string
  receipt_date: string
  subtotal: number | null
  tax: number | null
  total: number | null
  items: ParsedReceiptItem[]
  suggestedCategory: string
  payment_method: string
  bank_name?: string
  reference_number?: string
  invoice_number?: string
  payment_channel?: string
  transaction_type?: string
  trace_number?: string
  approval_code?: string
  transaction_status?: 'Successful' | 'Pending' | 'Failed' | ''
  receipt_type?: 'payment' | 'merchant'
}

const detectPaymentProvider = (text: string) => {
  const providers: { name: string; pattern: RegExp }[] = [
    { name: 'GCash', pattern: /\bGCASH\b/i },
    { name: 'Maya', pattern: /\bMAYA\b|\bPAYMAYA\b/i },
    { name: 'GrabPay', pattern: /\bGRAB\s?PAY\b/i },
    { name: 'ShopeePay', pattern: /\bSHOPEE\s?PAY\b/i },
    { name: 'BDO Pay', pattern: /\bBDO\s+PAY\b/i },
    { name: 'BDO Unibank', pattern: /\bBDO(?:\s+UNIBANK)?\b/i },
    { name: 'BPI', pattern: /\bBPI\b|BANK OF THE PHILIPPINE ISLANDS/i },
    { name: 'Metrobank', pattern: /\bMETROBANK\b|METROPOLITAN BANK AND TRUST/i },
    { name: 'Land Bank of the Philippines', pattern: /\bLANDBANK\b|LAND BANK OF THE PHILIPPINES/i },
    { name: 'PNB', pattern: /\bPNB\b|PHILIPPINE NATIONAL BANK/i },
    { name: 'UnionBank', pattern: /\bUNION\s?BANK\b/i },
    { name: 'RCBC', pattern: /\bRCBC\b|RIZAL COMMERCIAL BANKING/i },
    { name: 'Security Bank', pattern: /\bSECURITY BANK\b/i },
    { name: 'China Bank', pattern: /\bCHINA BANK\b|CHINA BANKING CORPORATION/i },
    { name: 'EastWest Bank', pattern: /\bEASTWEST(?: BANK)?\b/i },
    { name: 'GoTyme Bank', pattern: /\bGOTYME(?: BANK)?\b/i },
    { name: 'PSBank', pattern: /\bPSBANK\b|PHILIPPINE SAVINGS BANK/i },
    { name: 'Asia United Bank', pattern: /\bAUB\b|ASIA UNITED BANK/i },
    { name: 'DBP', pattern: /\bDBP\b|DEVELOPMENT BANK OF THE PHILIPPINES/i },
    { name: 'Bank of Commerce', pattern: /\bBANK OF COMMERCE\b/i },
    { name: 'Maybank', pattern: /\bMAYBANK\b/i },
    { name: 'HSBC', pattern: /\bHSBC\b/i },
    { name: 'Citi', pattern: /\bCITIBANK\b|\bCITI\b/i },
    { name: 'MariBank', pattern: /\bMARI\s?BANK\b/i },
    { name: 'SeaBank', pattern: /\bSEA\s?BANK\b/i },
    { name: 'CIMB Bank', pattern: /\bCIMB(?: BANK)?\b/i },
    { name: 'Tonik Bank', pattern: /\bTONIK(?: BANK)?\b/i },
  ]
  return providers.find(({ pattern }) => pattern.test(text))?.name ?? ''
}

const detectTransactionStatus = (text: string): 'Successful' | 'Pending' | 'Failed' | '' => {
  if (/\b(failed|declined|rejected|unsuccessful|cancelled|canceled|reversed)\b/i.test(text)) return 'Failed'
  if (/\b(pending|processing|in progress|awaiting confirmation)\b/i.test(text)) return 'Pending'
  if (/\b(success|successful|successfully|completed|paid successfully|payment received|payment sent|transfer successful|transaction complete|approved)\b/i.test(text)) return 'Successful'
  return ''
}

const cleanLine = (value: string) =>
  value.replace(/[|¦]/g, ' ').replace(/\s+/g, ' ').trim()

const money = (value: string): number | null => {
  const cleaned = value.replace(/[₱$€£,\s]/g, '').replace(/[Oo](?=\d)/g, '0').replace(/[Il](?=\d)/g, '1').replace(/[A-Za-z]+$/g, '')
  const parsed = Number(cleaned)
  return Number.isFinite(parsed) ? parsed : null
}

const amountTokens = (line: string) => {
  if (/[-+]?\s*\d+(?:\.\d+)?\s*%/.test(line)) return []
  const pattern = /(?:₱|PHP\s*|P\s*)?(\d[\d,]*\.\d{2})(?=[A-Za-z]|\b)/gi
  return [...line.matchAll(pattern)].map((match) => ({
    raw: match[1],
    index: match.index ?? 0,
  }))
}

const toIsoDate = (yearValue: string, monthValue: string, dayValue: string) => {
  const shortYear = Number(yearValue)
  const year = yearValue.length === 2 ? (shortYear <= 79 ? 2000 + shortYear : 1900 + shortYear) : shortYear
  const month = Number(monthValue)
  const day = Number(dayValue)
  const date = new Date(year, month - 1, day)
  if (month < 1 || month > 12 || day < 1 || day > 31 || date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return ''
  return String(year).padStart(4, '0') + '-' + String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0')
}

const dateFromText = (text: string) => {
  const iso = text.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/)
  if (iso) return toIsoDate(iso[1], iso[2], iso[3])
  const numeric = text.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2}|\d{2})\b/)
  if (numeric) return toIsoDate(numeric[3], numeric[1], numeric[2])
  const months: Record<string, string> = { JAN:'01', FEB:'02', MAR:'03', APR:'04', MAY:'05', JUN:'06', JUL:'07', AUG:'08', SEP:'09', OCT:'10', NOV:'11', DEC:'12' }
  const named = text.match(/\b(JANUARY|FEBRUARY|MARCH|APRIL|MAY|JUNE|JULY|AUGUST|SEPTEMBER|OCTOBER|NOVEMBER|DECEMBER|JAN|FEB|MAR|APR|JUN|JUL|AUG|SEP|OCT|NOV|DEC)\s+(\d{1,2}),?\s+(20\d{2}|\d{2})\b/i)
  return named ? toIsoDate(named[3], months[named[1].slice(0, 3).toUpperCase()], named[2]) : ''
}

// Financial providers are not automatically the store or person paid.
const isPaymentProviderName = (name: string) => {
  const normalized = name.toLowerCase().replace(/[^a-z0-9]/g, '')
  return new Set([
    'gcash', 'maya', 'paymaya', 'grabpay', 'shopeepay',
    'bdopay', 'bdo', 'bdounibank', 'bpi', 'bankofthephilippineislands',
    'metrobank', 'landbank', 'landbankofthephilippines', 'pnb',
    'unionbank', 'rcbc', 'securitybank', 'chinabank',
    'eastwestbank', 'gotyme', 'gotymebank', 'psbank', 'aub',
    'bankofcommerce', 'dbp', 'maybank', 'hsbc', 'citibank', 'citi',
    'maribank', 'seabank', 'cimb', 'cimbbank', 'tonik', 'tonikbank',
  ]).has(normalized)
}

// Payment confirmations may print their reference and QRPH invoice numbers
// without a colon, sometimes on the next OCR row.
const paymentIdsFromLines = (lines: string[]) => {
  const referenceLabel = /^(?:reference\s*(?:no\.?|number|#|id)?|ref\.?\s*(?:no\.?|number|#|id)?|transaction\s*(?:id|no\.?|reference))\s*[:#.-]?\s*([A-Za-z0-9-]{4,})?\s*$/i
  const invoiceLabel = /^(?:(?:QR\s*PH|QRPH)\s*(?:invoice|inv)\s*(?:no\.?|number|#)?|(?:invoice|receipt)\s*(?:no\.?|number|#|id)?)\s*[:#.-]?\s*([A-Za-z0-9-]{4,})?\s*$/i
  let reference_number = ''
  let invoice_number = ''

  for (let i = 0; i < lines.length; i += 1) {
    const line = cleanLine(lines[i])
    const reference = referenceLabel.exec(line)
    const invoice = invoiceLabel.exec(line)
    if (!reference && !invoice) continue
    const inline = (reference ?? invoice)?.[1] ?? ''
    const next = cleanLine(lines[i + 1] ?? '')
    const value = inline || (/^[A-Za-z0-9-]{4,}$/.test(next) ? next : '')
    if (!value) continue
    if (reference && !reference_number) reference_number = value
    if (invoice && !invoice_number) invoice_number = value
  }

  return { reference_number, invoice_number }
}

const merchantFromLines = (lines: string[]) => {
  const usableMerchant = (value: string) => {
    const name = cleanLine(value).replace(/^[\s:#-]+/, '').trim()
    if (name.length < 3 || name.length > 100 || (name.match(/[A-Za-z]/g) ?? []).length < 3) return ''
    if (isPaymentProviderName(name)) return ''
    if (/^(?:payment|transaction|transfer|send|sent|received|successful|completed|approved|status|reference|ref|amount|total|date|time|account|bank|wallet|receipt|invoice|cash|change|balance|fee)\b/i.test(name)) return ''
    if (/\b\d{6,}\b/.test(name)) return ''
    return name
  }

  // Prefer explicit payees on mobile banking / e-wallet receipt screenshots.
  // "MERCHANT ID", "STORE CODE", etc. identify terminals/accounts, not the
  // business name. Never treat the text after those labels as a payee.
  const payeeLabel = /^(?:merchant(?:\s+name)?|store(?:\s+name)?|business(?:\s+name)?|seller(?:\s+name)?|recipient(?:\s+name)?|receiver(?:\s+name)?|beneficiary(?:\s+name)?|payee(?:\s+name)?|paid\s+to|sent\s+to|transfer(?:red)?\s+to|pay(?:ment)?\s+to)\b\s*[:#-]?\s*(.*)$/i
  const payeeMetadataLabel = /^(?:merchant|store|business|seller|recipient|receiver|beneficiary|payee)\s+(?:id|no\.?|number|code|reference|account|terminal|type|category|address)\b/i
  for (let i = 0; i < lines.length; i += 1) {
    const labelLine = cleanLine(lines[i])
    if (payeeMetadataLabel.test(labelLine)) continue
    const labeled = labelLine.match(payeeLabel)
    if (!labeled) continue
    const onSameLine = usableMerchant(labeled[1])
    if (onSameLine) return onSameLine
    const following = usableMerchant(lines[i + 1] ?? '')
    if (following) return following
  }

  // POS terminal slips place the merchant near the top (below the
  // provider logo), before the terminal/merchant identifiers.
  const terminalMetadataIndex = lines.findIndex((line) =>
    /^(?:MERCHANT\s*(?:ID|NO\.?|NUMBER)|TERMINAL\s*(?:ID|NO\.?|NUMBER)|PAYMENT\s+CHANNEL|TRANS\.?\s*TYPE)\b/i.test(line),
  )
  if (terminalMetadataIndex > 0) {
    for (let i = 0; i < Math.min(terminalMetadataIndex, 8); i += 1) {
      const name = usableMerchant(lines[i])
      if (name && !/\b(?:barangay|brgy|street|road|address|province|city|cebu)\b/i.test(name)) return name
    }
  }

  // The payee on a GCash payment confirmation usually appears directly
  // above "Paid via GCash". A later promotional banner is not the merchant.
  const paidViaIndex = lines.findIndex((line) =>
    /^paid\s+via\s+(?:gcash|maya|paymaya|grabpay|shopeepay|[a-z][a-z ]+bank)\b/i.test(line),
  )
  if (paidViaIndex > 0) {
    for (let i = paidViaIndex - 1; i >= Math.max(0, paidViaIndex - 3); i -= 1) {
      const candidate = usableMerchant(lines[i])
      if (candidate) return candidate
    }
  }

  const header = lines.slice(0, 18).join(' ')
  const known = header.match(/\b(la\s+nueva\s+pharmacy|watsons|mercury\s+drug|rose\s+pharmacy|southstar\s+drug|generika|the\s+generic\s+pharmacy|tgp|medexpress|sm\s+(?:supermarket|hypermarket|store)|puregold|robinsons(?:\s+supermarket)?|gaisano|7[\s-]?eleven|alfamart|savemore|metro\s+supermarket|rustan'?s|jollibee|mcdonald'?s|mang\s+inasal|chowking|cebuana|lbc)\b/i)
  if (known) return known[0].replace(/\s+/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())

  const ignored = /\b(receipt|invoice|sales|serial|tin|cashier|terminal|date|time|address|transaction|customer|thank|bir|pos|gcash|maya|paymaya|maribank|seabank|bdo|bpi|metrobank|landbank|unionbank|rcbc|gotyme|cimb|tonik|reference|payment|transfer|successful|completed|approved|account)\b/i
  return lines.slice(0, 8).map(cleanLine).find((line) =>
    line.length <= 70 && !ignored.test(line) && usableMerchant(line),
  ) ?? ''
}


const extractItems = (rawLines: string[]): ParsedReceiptItem[] => {
  // Word-level OCR can join the restaurant's "1 ORDER x @ ..." breakdown
  // to a product, or join two VAT-suffixed product rows together.
  // Normalize only the parsing copy; preserve original OCR for auditing.
  const trailingOrder = /\s+\d{1,3}\s+O(?:RDER|RD|RDER)?\s*[xX×]\s*@\s*(?:₱\s*|PHP\s*|P\s*)?\d[\d,]*(?:\.\d{1,2})?[VET]?\s*$/i
  const joinedProducts = /(\d[\d,]*\.\d{2}[VET])\s+(?=[A-Z][A-Z0-9. ]{2,}\s+\d[\d,]*\.\d{2}[VET]?)/gi
  const lines = rawLines.flatMap((line) =>
    line.replace(trailingOrder, '').replace(joinedProducts, '$1\n')
      .split('\n').map(cleanLine).filter(Boolean),
  )
  const items: ParsedReceiptItem[] = []
  const seen = new Set<string>()
  const ignored = /\b(sub\s*total|subtotal|grand\s+total|total\s+due|amount\s+due|net\s+total|total\s+amount|total|amount|paid|vat|tax|change|cash|tendered|discount|receipt|invoice|cashier|terminal|date|time|address|phone|thank\s+you|balance|payment|tin|vatable|senior|pwd|approval|reference|auth\s+code|card\s+no|transaction|serial|min#|\bmin\b|claim|rder|ptu|tin|s\/n|inv#|tm#|effectivity|issued|order(?:\s+(?:no\.?|number|id|x))?|qty|quantity|unit\s+price|price\s+each|description|item\s*name|product\s*name|barcode|sku)\b/i
  const isPercent = (line: string) => /^[-+]?\s*\d+(?:\.\d+)?\s*%$/.test(line)
  const isQuantity = (line: string) => /^\d+(?:\.\d+)?\s*(?:PCS?|PIECES?|EA|EACH|UNIT|UNITS)?$/i.test(line)

  // Quantity can be printed before or after a product name, and OCR can
  // merge receipt columns into a single line (e.g. "BIOGESIC 2 15.00").
  const parseItemLabel = (label: string, fallbackQuantity = 1) => {
    let name = cleanLine(label).replace(/\s+[xX×]\s*@\s*$/i, '').trim()
    let quantity = fallbackQuantity

    const prefix = name.match(/^(\d{1,3})\s*(?:[xX×]\s*)?([A-Za-z].*)$/)
    if (prefix && Number(prefix[1]) > 0 && Number(prefix[1]) <= 100) {
      if (fallbackQuantity === 1) quantity = Number(prefix[1])
      name = prefix[2]
    }

    const suffix = name.match(/^(.+?)\s+(?:[xX×]\s*)?(\d{1,3})\s*(?:PCS?|PIECES?|EA|EACH|UNITS?|PACKS?)?\s*(?:[xX×@])?$/i)
    if (suffix && Number(suffix[2]) > 0 && Number(suffix[2]) <= 100) {
      if (fallbackQuantity === 1) quantity = Number(suffix[2])
      name = suffix[1]
    }

    return {
      name: cleanLine(name).replace(/^[\d.,\s]+/, '').replace(/[-:\s]+$/g, '').trim(),
      quantity,
    }
  }

  const isLikelyItemName = (value: string) => {
    const candidate = cleanLine(value)
    const letters = candidate.match(/[A-Za-z]/g) ?? []
    const digits = candidate.match(/\d/g) ?? []
    if (candidate.length < 3 || letters.length < 3 || letters.length < digits.length) return false
    if (ignored.test(candidate)) return false
    if (/^(?:order|quantity|qty|item|description|price|unit|product|x\s*@)(?:\s|:|#|$)/i.test(candidate)) return false
    if (/^(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)[A-Z]*\s+\d{1,2}$/i.test(candidate)) return false
    if (/\b\d{1,2}:\d{2}(?::\d{2})?\b|\b(?:AM|PM)\b/i.test(candidate)) return false
    if (/\b\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?\b/.test(candidate)) return false
    if (/^[-+\d.,\s:]+$/.test(candidate)) return false
    return true
  }

  const add = (nameValue: string, quantity: number, priceLine: string) => {
    const { name, quantity: itemQuantity } = parseItemLabel(nameValue, quantity)
    if (!isLikelyItemName(name)) return
    const prices = amountTokens(priceLine)
    if (prices.length < 2) return
    const unit = money(prices[0].raw)
    const printed = money(prices[prices.length - 1].raw)
    if (unit === null || printed === null || unit <= 0 || printed <= 0 || itemQuantity <= 0 || itemQuantity > 100) return
    const calculated = Math.round(unit * itemQuantity * 100) / 100
    const lineTotal = Math.abs(calculated - printed) <= 0.05 ? calculated : printed
    const key = name.toLowerCase() + '|' + lineTotal.toFixed(2)
    if (seen.has(key)) return
    seen.add(key)
    items.push({ item_name: name.slice(0, 200), quantity: itemQuantity, unit_price: unit, line_total: lineTotal })
  }

  // First pass: pharmacy/POS layout where quantity is its own OCR line and
  // the following line contains unit price and extended price.
  for (let i = 0; i < lines.length; i += 1) {
    if (!isQuantity(lines[i]) || isPercent(lines[i])) continue
    let nameIndex = i - 1
    while (nameIndex >= 0 && (isPercent(lines[nameIndex]) || isQuantity(lines[nameIndex]))) nameIndex -= 1
    let priceIndex = i + 1
    while (priceIndex < lines.length && isPercent(lines[priceIndex])) priceIndex += 1
    if (nameIndex >= 0 && priceIndex < lines.length && amountTokens(lines[priceIndex]).length >= 2) {
      add(lines[nameIndex], Number(lines[i].match(/^\d+(?:\.\d+)?/)?.[0] ?? 1), lines[priceIndex])
    }
  }

  // Second pass: OCR may put the product name and quantity together, or may
  // separate the product name from a row containing two prices.
  for (let i = 0; i < lines.length; i += 1) {
    const current = lines[i]
    if (ignored.test(current) || isPercent(current)) continue
    const inline = current.match(/^(.+?)\s+(\d+(?:\.\d+)?)\s*(?:PCS?|PIECES?|EA|EACH)\s*$/i)
    if (inline) {
      let priceIndex = i + 1
      while (priceIndex < lines.length && isPercent(lines[priceIndex])) priceIndex += 1
      if (priceIndex < lines.length) add(inline[1], Number(inline[2]), lines[priceIndex])
    }

    if (amountTokens(current).length >= 2) {
      const prices = amountTokens(current)
      const prefix = current.slice(0, prices[0].index).trim()
      let name = prefix
      if (name.length < 3 || (name.match(/[A-Za-z]/g) ?? []).length < 3) {
        for (let back = i - 1; back >= Math.max(0, i - 4); back -= 1) {
          if (isPercent(lines[back]) || isQuantity(lines[back]) || !isLikelyItemName(lines[back])) continue
          name = lines[back]
          break
        }
      }
      add(name, 1, current)
    }
  }

  // Third pass: common thermal/pharmacy receipts print just one price per
  // product, rather than both unit and extended prices. Capture only lines
  // with a plausible product name AND an explicit printed price.
  const addSinglePriceItem = (nameValue: string, priceValue: string, quantity = 1) => {
    const { name, quantity: itemQuantity } = parseItemLabel(nameValue, quantity)

    if (!isLikelyItemName(name) || amountTokens(name).length) return

    const lineTotal = money(priceValue)
    if (lineTotal === null || lineTotal <= 0 || lineTotal > 9999999.99 || itemQuantity <= 0 || itemQuantity > 100) return

    // Avoid duplicates already extracted by the two-price passes.
    if (items.some((item) => item.item_name.toLowerCase() === name.toLowerCase())) return
    items.push({
      item_name: name.slice(0, 200),
      quantity: itemQuantity,
      unit_price: itemQuantity === 1 ? lineTotal : null,
      line_total: lineTotal,
    })
  }

  const totalLine = lines.findIndex((line) => /^\s*(?:GRAND\s+TOTAL|TOTAL(?:\s+DUE)?|AMOUNT\s+DUE|NET\s+TOTAL|AMOUNT\s+PAID)\b/i.test(line))
  const invoiceHeading = lines.findIndex((line) => /\b(?:SALES\s+INVOICE|OFFICIAL\s+RECEIPT|TAX\s+INVOICE)\b/i.test(line))
  const firstItemLine = invoiceHeading < 0 ? 0 : invoiceHeading + 1
  const merchantHeader = cleanLine(merchantFromLines(lines)).toLowerCase()
  const combineSplitName = (index: number, label: string): string => {
    const name = cleanLine(label)
    // Some OCR reads CUCUMBER / GLASS 45.00V on separate lines.
    // Only join a short single-word suffix with an unpriced preceding label.
    if (index <= firstItemLine || !/^[A-Za-z]{3,12}$/.test(name)) return name
    const preceding = lines[index - 1] ?? ''
    // Merchant headers often sit directly above the first purchased item.
    // Never append the merchant to a genuine item name.
    if (cleanLine(preceding).toLowerCase() === merchantHeader ||
        !isLikelyItemName(preceding) || amountTokens(preceding).length > 0 ||
        /\d/.test(preceding)) return name
    return `${preceding} ${name}`
  }
  for (let i = firstItemLine; i < lines.length; i += 1) {
    if (totalLine >= 0 && i > totalLine) break
    const line = lines[i]
    if (ignored.test(line) || isPercent(line)) continue

    if (amountTokens(line).length === 1) {
      const sameLine = line.match(/^(.+?)\s+(?:₱\s*|PHP\s*|P\s*)?(\d[\d,]*\.\d{2})\s*[VET]?\s*$/i)
      if (sameLine) {
        addSinglePriceItem(combineSplitName(i, sameLine[1]), sameLine[2])
        continue
      }

      const priceOnly = line.match(/^(?:₱\s*|PHP\s*|P\s*)?(\d[\d,]*\.\d{2})\s*[VET]?\s*$/i)
      if (priceOnly) {
        let nameIndex = i - 1
        let quantity = 1
        if (nameIndex >= 0 && isQuantity(lines[nameIndex])) {
          quantity = Number(lines[nameIndex].match(/^\d+(?:\.\d+)?/)?.[0] ?? 1)
          nameIndex -= 1
        }
        if (nameIndex >= 0) addSinglePriceItem(lines[nameIndex], priceOnly[1], quantity)
      }
    }
  }

  // Fourth pass: some OCR providers return integer prices (e.g. 15 instead
  // of 15.00), or break an item name and its price onto separate lines.
  // Accept only real product labels next to an explicit amount, never headers.
  const isProductLabel = (label: string) => {
    const cleaned = cleanLine(label)
    return isLikelyItemName(cleaned) && cleaned.toLowerCase() !== merchantHeader
  }
  const plainPrice = /^(?:₱\s*|PHP\s*|P\s*)?(\d[\d,]*(?:\.\d{1,2})?)$/i
  const productAndPrice = /^(.+?)\s+(?:₱\s*|PHP\s*|P\s*)?(\d[\d,]*(?:\.\d{1,2})?)$/i

  for (let i = firstItemLine; i < lines.length; i += 1) {
    if (totalLine >= 0 && i >= totalLine) break
    const current = lines[i]
    if (ignored.test(current) || isPercent(current)) continue

    const inline = current.match(productAndPrice)
    if (inline && amountTokens(current).length === 0 && isProductLabel(inline[1])) {
      addSinglePriceItem(combineSplitName(i, inline[1]), inline[2])
      continue
    }

    const standalone = current.match(plainPrice)
    if (!standalone || i === 0 || amountTokens(current).length !== 0) continue
    const prior = lines[i - 1]
    let quantity = 1
    let nameIndex = i - 1
    if (isQuantity(prior)) {
      quantity = Number(prior.match(/^\d+(?:\.\d+)?/)?.[0] ?? 1)
      nameIndex -= 1
    }
    if (nameIndex >= 0 && isProductLabel(lines[nameIndex])) {
      addSinglePriceItem(lines[nameIndex], standalone[1], quantity)
    }
  }

  // Do not invent product names or prices when OCR failed to recognize them.
  return items
}

/** Show only detected products and their printed prices in Receipt Details. */
export function formatReceiptItemPrices(items: ParsedReceiptItem[]): string {
  const seen = new Set<string>()
  const lines: string[] = []

  for (const item of items) {
    const name = cleanLine(item.item_name || '')
    const price = item.line_total ?? item.unit_price
    // Never turn order headings or unpriced OCR text into purchased items.
    if (
      !name || name.length > 200 ||
      /^(?:order|rder|claim|minor?|ptu|tin|inv|tm|s\/n|quantity|qty|item|description|price|unit|product|total|amount|payment|cash|change)(?:\s|:|#|@|$)/i.test(name) ||
      typeof price !== 'number' || !Number.isFinite(price) || price <= 0 || price > 9999999.99
    ) continue

    const key = name.toLowerCase() + '|' + price.toFixed(2)
    if (seen.has(key)) continue
    seen.add(key)

    const printedPrice = price.toLocaleString('en-PH', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
    lines.push(name + ' — ₱' + printedPrice)
  }
  return lines.join('\n').slice(0, 10000)
}

const totalFromReceiptLines = (lines: string[]) => {
  // Only a printed receipt-total label can populate the Receipt Total field.
  // Never substitute an item price or a sum of extracted item prices.
  const labels = [
    /\bGRAND\s+TOTAL\b/i,
    /\b(?:AMOUNT|TOTAL)\s+PAID\b/i,
    /\bPAYMENT\s+AMOUNT\b/i,
    /\bTRANSACTION\s+AMOUNT\b/i,
    /\bTOTAL\s+DUE\b/i,
    /\bAMOUNT\s+DUE\b/i,
    /\bBALANCE\s+DUE\b/i,
    /\bNET\s+TOTAL\b/i,
    /\bTOTAL\s+AMOUNT\b/i,
    /\bTOTAL\b/i,
    // Standalone QR Ph / POS terminal slips often use this instead of TOTAL.
    /\bSALE\s+AMOUNT\b/i,
    /\bPURCHASE\s+AMOUNT\b/i,
  ]

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]
    if (/\bSUB\s*TOTAL\b/i.test(line)) continue

    for (const label of labels) {
      const match = label.exec(line)
      if (!match) continue

      const afterLabel = line.slice((match.index ?? 0) + match[0].length)
      const sameLineAmounts = amountTokens(afterLabel)
      if (sameLineAmounts.length > 0) {
        const value = money(sameLineAmounts[0].raw)
        if (value !== null && value > 0) return value
      }

      // Some receipt OCR layouts put the total amount on the next line.
      // Accept only a single amount on that line to avoid mistaking item rows
      // containing unit price + line price for the receipt total.
      for (let next = i + 1; next <= Math.min(i + 2, lines.length - 1); next += 1) {
        if (/\b(?:CASH|CHANGE|TENDERED|VAT|TAX|SUB\s*TOTAL)\b/i.test(lines[next])) break
        const nextAmounts = amountTokens(lines[next])
        if (nextAmounts.length === 1) {
          const value = money(nextAmounts[0].raw)
          if (value !== null && value > 0) return value
        }
        if (nextAmounts.length > 1) break
      }
    }
  }

  return null
}

export const parseReceiptText = (text: string): ParsedReceipt => {
  const full = text.replace(/\r/g, '\n')
  const lines = full.split('\n').map(cleanLine).filter(Boolean)
  const merchant_name = merchantFromLines(lines)
  const receipt_date = dateFromText(full)
  const { reference_number, invoice_number } = paymentIdsFromLines(lines)
  // A QR Ph payment-channel label identifies the interoperable QR rail.
  // It does not disclose whether the payer used GCash, Maya, or a bank app.
  const isQrPhTerminal = /\bQR\s*PH\b|\bQRPH\b/i.test(full) &&
    /\b(?:PAYMENT\s+CHANNEL|TERMINAL\s+ID|MERCHANT\s+ID|TRANS\.?\s*TYPE)\b/i.test(full)
  const payment_channel = isQrPhTerminal ? 'QR Ph' : ''
  const transaction_type = /\b(?:TRANS\.?\s*TYPE|TRANSACTION\s+TYPE)\s*[:=-]?\s*(SALE|PURCHASE|REFUND|VOID)\b/i.exec(full)?.[1]?.toUpperCase() ?? ''
  const terminalValue = (pattern: RegExp): string => {
    for (let i = 0; i < lines.length; i += 1) {
      const match = pattern.exec(lines[i])
      if (!match) continue
      const after = lines[i].slice(match.index + match[0].length).match(/^\s*[:#.-]*\s*([A-Za-z0-9-]{4,})/i)?.[1]
      if (after) return after
      const following = cleanLine(lines[i + 1] ?? '')
      if (/^[A-Za-z0-9-]{4,}$/.test(following)) return following
    }
    return ''
  }
  const trace_number = terminalValue(/\bTRACE\s*(?:NO\.?|NUMBER|#)\b/i)
  const approval_code = terminalValue(/\b(?:APPR\.?\s*CODE|APPROVAL\s+CODE|AUTH\.?\s*CODE)\b/i)
  // Payment-terminal confirmations are not itemized purchases. Their
  // batch, trace, reference, and approval codes must never become items.
  const items = isQrPhTerminal ? [] : extractItems(lines)
  const total = totalFromReceiptLines(lines)
  const bank_name = detectPaymentProvider(full)
  const transaction_status = detectTransactionStatus(full)
  const payment_method =
    isQrPhTerminal ? '' // The customer's funding app is not printed on this slip.
    : /\b(GCASH|MAYA|PAYMAYA|E-WALLET)\b/i.test(full) ? 'E-wallet'
    : /\b(VISA|MASTERCARD|MASTER CARD|DEBIT|CREDIT)\b/i.test(full) ? 'Card'
    : /\b(BANK TRANSFER|ONLINE TRANSFER)\b/i.test(full) ? 'Bank transfer'
    : /\b(CASH|CHANGE|TENDERED)\b/i.test(full) ? 'Cash'
    : bank_name ? (/GCash|Maya/i.test(bank_name) ? 'E-wallet' : 'Bank transfer')
    : ''

  // Successful payment screenshots may have unrelated ads below the proof.
  // Infer the category from the recipient and product rows, not promotions.
  const isPaymentConfirmation = (
    (/\bpaid\s+via\b/i.test(full) && /\bpayment\b/i.test(full)) ||
    (isQrPhTerminal && transaction_type === 'SALE')
  ) && transaction_status === 'Successful'
  const categoryText = (
    merchant_name + ' ' + items.map((item) => item.item_name).join(' ') +
    (isPaymentConfirmation ? '' : ' ' + full)
  ).toLowerCase()

  // Score the complete OCR text instead of stopping at the first broad
  // keyword. This avoids words such as "ticket" or "store" overriding the
  // actual products and merchant on a receipt.
  const categoryRules: { name: string; patterns: RegExp[]; merchantPatterns?: RegExp[] }[] = [
    {
      name: 'Medicine',
      patterns: [
        /\b(pharmacy|drugstore|drug\s+store|medicine|medicines|medical|pharmaceutical|tablet|tablets|capsule|capsules|prescription|vitamins|paracetamol|biogesic|neozep|medication)\b/gi,
      ],
      merchantPatterns: [/\b(watsons|mercury\s+drug|southstar\s+drug|generika|tgp|rose\s+pharmacy|medexpress|la\s+nueva)\b/gi],
    },
    {
      name: 'Rent',
      patterns: [
        /\b(rent|rental|landlord|lease|apartment\s+rent|house\s+rent|boarding\s+house|dormitory\s+fee|monthly\s+rent)\b/gi,
      ],
    },
    {
      name: 'Bills & Utilities',
      patterns: [
        /\b(electricity|electric\s+bill|water\s+bill|utility\s+bill|utilities|internet\s+bill|broadband|wifi\s+bill|telephone\s+bill|converge|pldt|globe\s+at\s+home|maynilad|manila\s+water|meralco|bill\s+payment)\b/gi,
      ],
    },
    {
      name: 'Transportation',
      patterns: [
        /\b(gasoline|diesel|fuel|jeepney|jeep|bus\s+fare|bus\s+ticket|train\s+ticket|airline\s+ticket|flight\s+ticket|taxi|grab\s+ride|angkas|joyride|tricycle|fare|toll|parking\s+fee|transport|commute|petron|shell|caltex|seaoil|phoenix\s+petroleum)\b/gi,
      ],
    },
    {
      name: 'Shopping',
      patterns: [
        /\b(clothing|apparel|shirt|shirts|pants|jeans|shoes|sneakers|dress|blouse|jacket|fashion|department\s+store|uniqlo|penshoppe|bench|h\s*&\s*m|zara|mr\s*diy|national\s+book\s+store|school\s+supplies|notebook|stationery|hardware|appliance|shopping)\b/gi,
      ],
      merchantPatterns: [/\b(sm\s+store|uniqlo|penshoppe|bench|mr\s*\.?\s*diy|h\s*&\s*m|zara|national\s+book\s+store)\b/gi],
    },
    {
      name: 'Entertainment',
      patterns: [
        /\b(cinema|movie|movies|film|concert|amusement|theme\s+park|arcade|bowling|karaoke|netflix|spotify|disney\+|youtube\s+premium|subscription|video\s+game|gaming|entertainment)\b/gi,
      ],
      merchantPatterns: [/\b(cinema\s+.*|sm\s+cinema|ayala\s+cinemas|ticketnet|ticketworld)\b/gi],
    },
    {
      name: 'Food & Water',
      patterns: [
        /\b(supermarket|grocery|groceries|sari[- ]?sari|puregold|savemore|alfamart|robinsons\s+(?:supermarket|easy)|metro\s+supermarket|gaisano|bottled\s+water|drinking\s+water|water\s+gallon|purified\s+water|rice|milk|milo|bread|eggs|vegetable|vegetables|meat|pork|beef|chicken|fish|seafood|fruit|fruits|noodles|instant\s+noodles|canned\s+goods|grocery\s+items|market|restaurant|cafe|coffee|fast\s+food|foodpanda|grabfood|jollibee|mcdonald'?s?|mcdo|mang\s+inasal|chowking|greenwich|kfc|pizza\s+hut|burger\s+king|wendy'?s|potato\s+corner|7[- ]?eleven|ministop|lawson|food|meal|snack|bakery|panaderia|carinderia|canteen|milk\s+tea|milkshake|soft\s+drink|coke|pepsi|nestle|nido|milo|piattos|skyflakes|fita|oishi)\b/gi,
      ],
      merchantPatterns: [/\b(jollibee|mcdonald'?s?|mcdo|mang\s+inasal|chowking|greenwich|kfc|pizza\s+hut|burger\s+king|puregold|savemore|alfamart|robinsons\s+supermarket|metro\s+supermarket|gaisano|7[- ]?eleven|lawson)\b/gi],
    },
  ]

  const countMatches = (text: string, patterns: RegExp[]) =>
    patterns.reduce((total, pattern) => total + [...text.matchAll(pattern)].length, 0)

  const scoredCategories = categoryRules.map((rule) => ({
    name: rule.name,
    // Merchant names are stronger evidence than generic words elsewhere
    // in the receipt (for example, a supermarket selling school supplies).
    score:
      countMatches(merchant_name.toLowerCase(), rule.merchantPatterns ?? []) * 12 +
      countMatches(categoryText, rule.patterns) * 2,
  }))

  const bestCategory = scoredCategories
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)[0]

  const suggestedCategory = bestCategory?.name ?? 'Others'

  const hasPaymentEvidence = Boolean(transaction_status || /\b(payment confirmation|payment receipt|transaction receipt|reference (?:no|number|id))\b/i.test(full))
  const receipt_type: 'payment' | 'merchant' = hasPaymentEvidence ? 'payment' : 'merchant'

  return { merchant_name, receipt_date, subtotal: null, tax: null, total, items, suggestedCategory, payment_method, bank_name, reference_number, invoice_number, payment_channel, transaction_type, trace_number, approval_code, transaction_status, receipt_type }
}


/**
 * Read structured receipt data embedded directly in a QR code.
 * Supports JSON objects, URL query parameters, and plain-text QR payloads.
 * A URL is never fetched; only values encoded inside the QR itself are read.
 */
export const parseReceiptQR = (payload: string): ParsedReceipt => {
  const raw = String(payload ?? '').trim()
  const fallback = parseReceiptText(raw)
  const entries: [string, unknown][] = []

  const collect = (value: unknown, prefix = '') => {
    if (value === null || value === undefined) return
    if (Array.isArray(value)) {
      if (prefix && ['items', 'lineitems', 'products', 'purchaseditems'].includes(prefix)) {
        entries.push([prefix, value])
      } else {
        value.forEach((item, index) => collect(item, prefix ? prefix + '.' + index : String(index)))
      }
      return
    }
    if (typeof value === 'object') {
      Object.entries(value as Record<string, unknown>).forEach(([key, child]) => {
        const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, '')
        const nestedName = normalized === 'name' &&
          ['merchant', 'recipient', 'receiver', 'beneficiary', 'payee', 'bank', 'wallet', 'provider'].includes(prefix)
          ? prefix + 'name'
          : normalized || prefix
        collect(child, nestedName)
      })
      return
    }
    entries.push([prefix.toLowerCase().replace(/[^a-z0-9]/g, ''), value])
  }

  const readStructured = (value: string) => {
    try {
      collect(JSON.parse(value))
      return true
    } catch {
      return false
    }
  }

  const structured = readStructured(raw)
  // QR Ph uses the EMVCo tag-length-value payload format. It can identify
  // merchant and requested amount, but it does not prove that a payment cleared
  // or reveal which bank the customer used.
  if (!structured && /^\d{8,}/.test(raw)) {
    const emvEntries: [string, unknown][] = []
    let offset = 0
    while (offset + 4 <= raw.length) {
      const tag = raw.slice(offset, offset + 2)
      const lengthText = raw.slice(offset + 2, offset + 4)
      if (!/^\d{2}$/.test(tag) || !/^\d{2}$/.test(lengthText)) break
      const length = Number(lengthText)
      const valueStart = offset + 4
      const valueEnd = valueStart + length
      if (valueEnd > raw.length) break
      const value = raw.slice(valueStart, valueEnd)
      if (tag === '54') emvEntries.push(['amount', value])
      if (tag === '59') emvEntries.push(['merchantname', value])
      if (tag === '52') emvEntries.push(['merchantcategorycode', value])
      if (tag === '53') emvEntries.push(['currency', value])
      if (tag === '58') emvEntries.push(['country', value])
      if (tag === '62') {
        let nestedOffset = 0
        while (nestedOffset + 4 <= value.length) {
          const nestedTag = value.slice(nestedOffset, nestedOffset + 2)
          const nestedLengthText = value.slice(nestedOffset + 2, nestedOffset + 4)
          if (!/^\d{2}$/.test(nestedTag) || !/^\d{2}$/.test(nestedLengthText)) break
          const nestedLength = Number(nestedLengthText)
          const nestedStart = nestedOffset + 4
          const nestedEnd = nestedStart + nestedLength
          if (nestedEnd > value.length) break
          const nestedValue = value.slice(nestedStart, nestedEnd)
          if (nestedTag === '01') emvEntries.push(['billnumber', nestedValue])
          if (nestedTag === '05') emvEntries.push(['referencelabel', nestedValue])
          nestedOffset = nestedEnd
        }
      }
      offset = valueEnd
      if (tag === '63') break
    }
    entries.push(...emvEntries)
  }
  if (!structured && !/^https?:\/\//i.test(raw)) {
    raw.split(/\r?\n/).forEach((line) => {
      const pair = line.match(/^\s*([^:=|]{2,40})\s*[:=|]\s*(.*?)\s*$/)
      if (!pair) return
      const key = pair[1].toLowerCase().replace(/[^a-z0-9]/g, '')
      if (key) entries.push([key, pair[2]])
    })
  }
  if (!structured && /^https?:\/\//i.test(raw)) {
    try {
      const url = new URL(raw)
      url.searchParams.forEach((value, key) => {
        const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, '')
        if (/^(data|payload|receipt|details|transaction)$/i.test(normalized)) {
          if (readStructured(value)) return
        }
        entries.push([normalized, value])
      })
    } catch {
      // Keep plain-text parsing as a fallback for malformed URLs.
    }
  }

  const valuesFor = (keys: string[]) => entries
    .filter(([key, value]) => keys.includes(key) && value !== '')
    .map(([, value]) => value)

  const firstText = (keys: string[]) => {
    const value = valuesFor(keys).find((item) => typeof item === 'string' || typeof item === 'number')
    return value === undefined ? '' : String(value).trim()
  }

  const firstMoney = (keys: string[]) => {
    for (const value of valuesFor(keys)) {
      const normalized = String(value).replace(/,/g, '').match(/-?\d+(?:\.\d{1,2})?/)
      if (!normalized) continue
      const amount = Number(normalized[0])
      if (Number.isFinite(amount) && amount > 0 && amount <= 9999999.99) return amount
    }
    return null
  }

  const normalizeDate = (value: string) => {
    if (!value) return ''
    const direct = value.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/)
    if (direct) return toIsoDate(direct[1], direct[2], direct[3])
    const numeric = value.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2}|\d{2})\b/)
    if (numeric) return toIsoDate(numeric[3], numeric[1], numeric[2])
    const parsed = dateFromText(value)
    return parsed
  }

  // Do not treat the bank/payment app's logo as a store or a person paid.
  // Structured QR payloads must provide an actual merchant or payee field;
  // their raw JSON cannot serve as a fallback merchant name.
  const fallbackMerchant = structured || /^https?:\/\//i.test(raw) || /^\d{8,}/.test(raw)
    ? ''
    : fallback.merchant_name
  const merchantCandidates = [
    firstText(['merchantname', 'merchant', 'businessname', 'storename', 'store', 'sellername', 'seller', 'vendor', 'companyname', 'establishment']),
    firstText(['recipientname', 'recipient', 'receivername', 'receiver',
      'beneficiaryname', 'beneficiary', 'payeename', 'payee',
      'paidto', 'sentto', 'transferto', 'paymentto']),
    fallbackMerchant,
  ]
  const merchant_name = merchantCandidates.find((value) =>
    value.length >= 3 && !isPaymentProviderName(value) &&
    !/^(?:payment|transaction|transfer|successful|completed|status|amount|reference)\b/i.test(value),
  ) ?? ''

  const total =
    firstMoney(['grandtotal', 'totalamount', 'totaldue', 'amountdue', 'nettotal', 'payableamount', 'transactionamount', 'total', 'amount']) ??
    fallback.total

  const receipt_date = normalizeDate(
    firstText(['receiptdate', 'transactiondate', 'issuedate', 'invoicedate', 'date', 'datetime', 'timestamp']),
  ) || fallback.receipt_date
  const reference_number = firstText([
    'transactionid', 'transactionreference', 'transactionref',
    'referenceno', 'referencenumber', 'referenceid', 'reference',
    'paymentreference', 'paymentreferenceno', 'rrn', 'traceid',
  ]) || fallback.reference_number || ''
  const invoice_number = firstText([
    'qrphinvoiceno', 'qrphinvoicenumber', 'qrphinvoice',
    'invoiceno', 'invoicenumber', 'invoiceid',
    'receiptnumber', 'receiptno',
  ]) || fallback.invoice_number || ''

  const itemPayload = valuesFor(['items', 'lineitems', 'products', 'purchaseditems']).find(Array.isArray)
  const items: ParsedReceiptItem[] = Array.isArray(itemPayload)
    ? itemPayload.flatMap((item): ParsedReceiptItem[] => {
        if (!item || typeof item !== 'object') return []
        const record = item as Record<string, unknown>
        const name = String(record.name ?? record.item_name ?? record.description ?? record.product ?? '').trim()
        if (!name) return []
        const quantity = Number(record.quantity ?? record.qty ?? 1)
        const unit = Number(record.unit_price ?? record.unitPrice ?? record.price ?? NaN)
        const line = Number(record.line_total ?? record.lineTotal ?? record.amount ?? NaN)
        return [{
          item_name: name.slice(0, 200),
          quantity: Number.isFinite(quantity) && quantity > 0 ? quantity : 1,
          unit_price: Number.isFinite(unit) && unit > 0 ? unit : null,
          line_total: Number.isFinite(line) && line > 0 ? line : null,
        }]
      })
    : fallback.items

  const normalizeBankName = (value: string) => {
    const normalized = value.toLowerCase().replace(/[^a-z0-9]/g, '')
    const banks: { name: string; aliases: string[] }[] = [
      { name: 'GCash', aliases: ['gcash', 'gexchange', 'gexchangeinc'] },
      { name: 'Maya', aliases: ['maya', 'paymaya', 'mayaphilippines', 'mayaphilippinesinc'] },
      { name: 'GrabPay', aliases: ['grabpay', 'grabpayphilippines'] },
      { name: 'ShopeePay', aliases: ['shopeepay', 'shopeepayphilippines'] },
      { name: 'BDO Unibank', aliases: ['bdo', 'bdounibank', 'bdounibankinc'] },
      { name: 'BPI', aliases: ['bpi', 'bankofthephilippineislands'] },
      { name: 'Metrobank', aliases: ['metrobank', 'metropolitanbankandtrustcompany'] },
      { name: 'Land Bank of the Philippines', aliases: ['landbank', 'landbankofthephilippines', 'lbp'] },
      { name: 'PNB', aliases: ['pnb', 'philippinenationalbank'] },
      { name: 'UnionBank', aliases: ['unionbank', 'unionbankofthephilippines'] },
      { name: 'RCBC', aliases: ['rcbc', 'rizalcommercialbankingcorporation'] },
      { name: 'Security Bank', aliases: ['securitybank', 'securitybankcorporation'] },
      { name: 'China Bank', aliases: ['chinabank', 'chinabankingcorporation', 'cbc'] },
      { name: 'EastWest Bank', aliases: ['eastwest', 'eastwestbank', 'eastwestbankcorporation'] },
      { name: 'GoTyme Bank', aliases: ['gotyme', 'gotymebank'] },
      { name: 'PSBank', aliases: ['psbank', 'philippinesavingsbank'] },
      { name: 'Asia United Bank', aliases: ['aub', 'asiaunitedbank'] },
      { name: 'Bank of Commerce', aliases: ['bankofcommerce', 'bankofcom'] },
      { name: 'DBP', aliases: ['dbp', 'developmentbankofthephilippines'] },
      { name: 'Maybank', aliases: ['maybank', 'maybankphilippines'] },
      { name: 'HSBC', aliases: ['hsbc', 'hongkongandshanghaibankingcorporation'] },
      { name: 'Citi', aliases: ['citi', 'citibank'] },
      { name: 'MariBank', aliases: ['maribank', 'maribankinc', 'maribankphilippines'] },
      { name: 'SeaBank', aliases: ['seabank', 'seabankphilippines'] },
      { name: 'CIMB Bank', aliases: ['cimb', 'cimbbank', 'cimbbankphilippines'] },
      { name: 'Tonik Bank', aliases: ['tonik', 'tonikbank'] },
    ]
    return banks.find((bank) => bank.aliases.includes(normalized))?.name ?? value.trim()
  }

  // A wallet used to make the payment is more useful here than the
  // destination/recipient bank that may also appear in a transfer receipt.
  const walletProvider = firstText([
    'paymentprovider', 'paymentapp', 'wallet', 'walletname',
    'ewallet', 'ewalletprovider', 'providername',
  ])
  const explicitBank = walletProvider || firstText([
    'bankname', 'bank', 'issuerbank', 'issuername', 'issuingbank',
    'financialinstitution', 'institutionname', 'participantname',
    'bankinstitution', 'senderbank', 'sourcebank',
    'recipientbank', 'recipientbankname', 'beneficiarybank',
  ])
  const bank_name = explicitBank
    ? normalizeBankName(explicitBank)
    // Merchant names in structured QR data (e.g. "Maya's Bakery") must
    // not be mistaken for the wallet or bank used by the customer.
    : structured || /^https?:\/\//i.test(raw) || /^\d{8,}/.test(raw)
      ? ''
      : detectPaymentProvider(raw)

  const paymentMethodValue = firstText([
    'paymentmethod', 'paymenttype', 'tendertype',
  ]).toLowerCase()
  const payment_method =
    /^(?:cash|cash payment)$/.test(paymentMethodValue) ? 'Cash'
    : /gcash|maya|paymaya|grabpay|shopeepay|e.?wallet/i.test(paymentMethodValue) ? 'E-wallet'
    : /visa|master|debit|credit|card/i.test(paymentMethodValue) ? 'Card'
    : /bank|transfer|instapay|pesonet/i.test(paymentMethodValue) ? 'Bank transfer'
    : /^(?:GCash|Maya|GrabPay|ShopeePay)$/i.test(bank_name) ? 'E-wallet'
    : bank_name ? 'Bank transfer'
    // Structured QR payloads may contain a merchant called "Maya's Bakery".
    // Do not infer the payment method from that unrelated business name.
    : (structured || /^https?:\/\//i.test(raw) || /^\d{8,}/.test(raw))
      ? ''
      : fallback.payment_method

  // QR Ph / EMVCo tag 52 and structured QR payment receipts can include
  // merchant category information even if the receipt has no item list.
  // Do not infer the purchase category from the bank or payment-app name.
  const merchantCategoryCode = firstText([
    'merchantcategorycode', 'merchantcategoryid', 'mcc', 'mcccode',
  ])
  const mccToExpenseCategory: Record<string, string> = {
    // Grocers, food merchants and restaurants
    '5411': 'Food & Water', '5422': 'Food & Water',
    '5441': 'Food & Water', '5451': 'Food & Water',
    '5462': 'Food & Water', '5499': 'Food & Water',
    '5811': 'Food & Water', '5812': 'Food & Water',
    '5813': 'Food & Water', '5814': 'Food & Water',
    // Drugstores and healthcare
    '5912': 'Medicine', '8011': 'Medicine',
    '8021': 'Medicine', '8041': 'Medicine',
    '8042': 'Medicine', '8043': 'Medicine',
    '8049': 'Medicine', '8062': 'Medicine',
    '8099': 'Medicine',
    // General retail
    '5300': 'Shopping', '5310': 'Shopping',
    '5311': 'Shopping', '5331': 'Shopping',
    '5399': 'Shopping', '5611': 'Shopping',
    '5621': 'Shopping', '5631': 'Shopping',
    '5641': 'Shopping', '5651': 'Shopping',
    '5661': 'Shopping', '5691': 'Shopping',
    '5699': 'Shopping', '5732': 'Shopping',
    '5941': 'Shopping', '5942': 'Shopping',
    '5943': 'Shopping',
    // Commuting, transport and fuel
    '4111': 'Transportation', '4112': 'Transportation',
    '4121': 'Transportation', '4131': 'Transportation',
    '4789': 'Transportation', '5541': 'Transportation',
    '5542': 'Transportation', '7523': 'Transportation',
    // Utility bills
    '4814': 'Bills & Utilities', '4900': 'Bills & Utilities',
    // Cinemas, leisure and recreation
    '7832': 'Entertainment', '7911': 'Entertainment',
    '7922': 'Entertainment', '7932': 'Entertainment',
    '7941': 'Entertainment', '7994': 'Entertainment',
    '7996': 'Entertainment',
    // Rental agents
    '6513': 'Rent',
  }

  const explicitCategoryText = firstText([
    'expensecategory', 'purchasecategory',
    'merchantcategory', 'merchantcategoryname',
    'businesscategory', 'businesscategoryname',
    'category', 'categoryname', 'categorylabel',
    'merchanttype', 'businesstype', 'storetype', 'industry',
  ])

  const classifyCategoryText = (value: string): string => {
    const label = value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
    if (!label) return 'Others'
    if (/\b(pharmacy|pharmaceutical|medicine|medicines|health|healthcare|medical|drugstore)\b/.test(label)) return 'Medicine'
    if (/\b(food|water|grocery|groceries|dining|restaurant|restaurants|cafe|cafeteria|bakery|fast food|supermarket|beverages)\b/.test(label)) return 'Food & Water'
    if (/\b(utilities|utility|electricity|internet|telecom|bill payment|bills)\b/.test(label)) return 'Bills & Utilities'
    if (/\b(transport|transportation|commute|taxi|fuel|gas station|petroleum|travel)\b/.test(label)) return 'Transportation'
    if (/\b(entertainment|cinema|movies|gaming|leisure|recreation)\b/.test(label)) return 'Entertainment'
    if (/\b(rent|rental|housing|landlord|lease)\b/.test(label)) return 'Rent'
    if (/\b(shopping|shop|retail|clothing|fashion|apparel|department store|general merchandise)\b/.test(label)) return 'Shopping'
    return 'Others'
  }

  // Names and purchased items are useful evidence; an opaque QR string and
  // the payment provider alone are not evidence of what was purchased.
  const categoryFromMerchant = parseReceiptText([
    merchant_name,
    ...items.map((item) => item.item_name),
  ].join('\n')).suggestedCategory

  const suggestedCategory =
    mccToExpenseCategory[merchantCategoryCode] ??
    (() => {
      const explicit = classifyCategoryText(explicitCategoryText)
      if (explicit !== 'Others') return explicit
      if (categoryFromMerchant !== 'Others') return categoryFromMerchant
      // Preserve text-receipt classification for QR payloads that themselves
      // contain a printed receipt, but not for opaque bank payment URLs.
      return /^https?:\/\//i.test(raw) || /^\d{8,}/.test(raw)
        ? 'Others'
        : fallback.suggestedCategory
    })()

  // Only classify a QR as a bank/payment confirmation when transaction evidence
  // is present. A merchant's QR code used to receive payment remains a merchant.
  const referenceValue = firstText([
    'transactionid', 'transactionreference', 'referencenumber', 'referenceid',
    'rrn', 'retrievalreferencenumber', 'approvalcode', 'authcode', 'traceid',
    'paymentreference', 'transferid',
  ])
  const statusValue = firstText(['paymentstatus', 'transactionstatus', 'status']).toLowerCase()
  const explicitStatus: ParsedReceipt['transaction_status'] = /^(success|successful|completed|complete|paid|approved|settled)$/i.test(statusValue) ? 'Successful'
    : /^(pending|processing|in progress)$/i.test(statusValue) ? 'Pending'
    : /^(failed|declined|rejected|cancelled|canceled|reversed)$/i.test(statusValue) ? 'Failed'
    : ''
  const transaction_status = explicitStatus || detectTransactionStatus(raw)
  const hasPaymentConfirmationText = /\b(?:payment successful|payment completed|transaction successful|transaction completed|transfer successful|transfer completed|payment receipt|transaction receipt)\b/i.test(raw)
  const hasBankAndTransactionDetails = Boolean(bank_name && (referenceValue || (total !== null && receipt_date)))
  const receipt_type: 'payment' | 'merchant' =
    Boolean(transaction_status) || hasPaymentConfirmationText || hasBankAndTransactionDetails
      ? 'payment'
      : 'merchant'

  return {
    merchant_name,
    receipt_date,
    subtotal: firstMoney(['subtotal', 'netamount']) ?? fallback.subtotal,
    tax: firstMoney(['tax', 'vat', 'taxamount', 'vatamount']) ?? fallback.tax,
    total,
    items: items.length ? items : fallback.items,
    suggestedCategory,
    payment_method,
    // bank_name has already been resolved from explicit provider fields,
    // or carefully from an unstructured payment receipt. Avoid rescanning
    // the entire QR payload for brand words inside the merchant name.
    bank_name,
    reference_number,
    invoice_number,
    transaction_status,
    receipt_type,
  }
}