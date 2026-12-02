import { describe, expect, it } from '@jest/globals'
import {
  rebuildReceiptTextFromDetections,
  recoverReceiptItemsFromDetections,
  type ReceiptWordDetection,
} from '@/services/receiptDetections'
import { formatReceiptItemPrices, parseReceiptText } from '@/services/receiptParser'

function ocrWord(text: string, x: number, y: number): ReceiptWordDetection {
  return {
    text_prediction: { text },
    bounding_box: {
      points: [
        { x, y },
        { x: x + 0.07, y },
        { x: x + 0.07, y: y + 0.01 },
        { x, y: y + 0.01 },
      ],
    },
  }
}

const twoItemDetections = [
  ocrWord('GOLDEN', 0.1, 0.1),
  ocrWord('ROAST', 0.2, 0.1),
  ocrWord('SALES', 0.1, 0.16),
  ocrWord('INVOICE', 0.2, 0.16),
  ocrWord('P.BLLY', 0.1, 0.2),
  ocrWord('R.SOLO', 0.2, 0.2),
  ocrWord('180.00V', 0.6, 0.2),
  ocrWord('1', 0.1, 0.23),
  ocrWord('ORDER', 0.2, 0.23),
  ocrWord('x', 0.3, 0.23),
  ocrWord('@', 0.4, 0.23),
  ocrWord('180.00', 0.6, 0.23),
  ocrWord('CUCUMBER', 0.1, 0.25),
  ocrWord('GLASS', 0.25, 0.25),
  ocrWord('45.00V', 0.6, 0.25),
  ocrWord('1', 0.1, 0.28),
  ocrWord('ORDER', 0.2, 0.28),
  ocrWord('x', 0.3, 0.28),
  ocrWord('@', 0.4, 0.28),
  ocrWord('45.00', 0.6, 0.28),
  ocrWord('TOTAL', 0.1, 0.33),
  ocrWord('225.00', 0.6, 0.33),
]

describe('receipt OCR positional recovery', () => {
  it('reassembles the separate item rows from word bounding boxes', () => {
    const text = rebuildReceiptTextFromDetections(twoItemDetections)
    expect(text).toContain('P.BLLY R.SOLO 180.00V')
    expect(text).toContain('CUCUMBER GLASS 45.00V')
    expect(text).not.toContain('180.00V CUCUMBER')
  })

  it('recovers the missing second item when the first OCR layout included only one', () => {
    const original = parseReceiptText([
      'GOLDEN ROAST CHICKEN',
      'SALES INVOICE',
      'P.BLLY R.SOLO 180.00V',
      'TOTAL 225.00',
    ].join('\n'))

    const recovered = recoverReceiptItemsFromDetections(
      original.items, twoItemDetections, 225,
    )

    expect(formatReceiptItemPrices(recovered)).toBe(
      'P.BLLY R.SOLO — ₱180.00\nCUCUMBER GLASS — ₱45.00',
    )
  })

  it('does not replace real items with an alternate layout that exceeds the total', () => {
    const original = parseReceiptText('BIOGESIC 15.00\nTOTAL 15.00')
    const recovered = recoverReceiptItemsFromDetections(
      original.items, twoItemDetections, 15,
    )
    expect(recovered).toEqual(original.items)
  })

  it('does not invent products if the OCR provider omitted positioning', () => {
    const original = parseReceiptText('CUCUMBER GLASS 45.00\nTOTAL 225.00')
    const recovered = recoverReceiptItemsFromDetections(
      original.items,
      [{ text_prediction: { text: 'UNKNOWN PRODUCT' } }],
      225,
    )
    expect(recovered).toEqual(original.items)
  })
})
