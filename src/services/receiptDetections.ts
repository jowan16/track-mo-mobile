import { parseReceiptText, type ParsedReceiptItem } from '@/services/receiptParser'

export type ReceiptWordDetection = {
  text_prediction?: { text?: string; confidence?: number }
  bounding_box?: unknown
}

type WordBox = {
  text: string
  x: number
  y: number
  height: number
}

type Row = {
  y: number
  height: number
  words: WordBox[]
}

/**
 * Rebuild receipt lines independently of the server's first OCR grouping.
 * Some receipts print consecutive items so close together that OCR merges
 * adjacent product lines. A tighter spatial grouping can recover them.
 *
 * Returns an empty string when the provider did not supply usable positions.
 */
export function rebuildReceiptTextFromDetections(detections: ReceiptWordDetection[]): string {
  const words: WordBox[] = []

  for (const detection of detections) {
    const text = detection.text_prediction?.text?.trim()
    if (!text || !detection.bounding_box || typeof detection.bounding_box !== 'object') continue

    const box = detection.bounding_box as { points?: Array<{ x?: number; y?: number }> }
    if (!Array.isArray(box.points)) continue

    const points = box.points.filter(
      (p) => p && Number.isFinite(p.x) && Number.isFinite(p.y),
    )
    if (points.length < 2) continue

    const left = Math.min(...points.map((p) => p.x as number))
    const ys = points.map((p) => p.y as number)
    const height = Math.max(...ys) - Math.min(...ys)
    if (height <= 0) continue

    words.push({
      text,
      x: left,
      y: (Math.min(...ys) + Math.max(...ys)) / 2,
      height,
    })
  }

  if (words.length === 0) return ''

  const heights = words.map((word) => word.height).sort((a, b) => a - b)
  const medianHeight = heights[Math.floor(heights.length / 2)]
  // This is deliberately tighter than the edge function's 0.75× line
  // tolerance. Use relative coordinates, whether normalized or pixel-based.
  const tolerance = medianHeight * 0.42
  const rows: Row[] = []

  for (const word of words.sort((a, b) => a.y - b.y || a.x - b.x)) {
    const match = rows.find(
      (row) => Math.abs(row.y - word.y) <= Math.max(tolerance, Math.min(row.height, word.height) * 0.42),
    )

    if (match) {
      match.words.push(word)
      match.y = match.words.reduce((sum, w) => sum + w.y, 0) / match.words.length
    } else {
      rows.push({ y: word.y, height: word.height, words: [word] })
    }
  }

  return rows
    .sort((a, b) => a.y - b.y)
    .map((row) => row.words.sort((a, b) => a.x - b.x).map((word) => word.text).join(' '))
    .join('\n')
}

/**
 * Prefer the positional OCR interpretation only if it recovers more real
 * product lines AND its item total is closer to the printed receipt total.
 * Never use a price discrepancy alone to invent another product.
 */
export function recoverReceiptItemsFromDetections(
  originalItems: ParsedReceiptItem[],
  detections: ReceiptWordDetection[],
  receiptTotal: number | null,
): ParsedReceiptItem[] {
  const rebuiltText = rebuildReceiptTextFromDetections(detections)
  if (!rebuiltText.trim() || !receiptTotal || receiptTotal <= 0) return originalItems

  const alternateItems = parseReceiptText(rebuiltText).items
  const valid = (items: ParsedReceiptItem[]) => items.filter(
    (item) =>
      Boolean(item.item_name?.trim()) &&
      typeof item.line_total === 'number' &&
      Number.isFinite(item.line_total) &&
      item.line_total > 0,
  )

  const original = valid(originalItems)
  const alternate = valid(alternateItems)
  if (alternate.length <= original.length) return originalItems

  const sum = (items: ParsedReceiptItem[]) =>
    items.reduce((acc, item) => acc + (item.line_total ?? 0), 0)

  const originalGap = Math.abs(receiptTotal - sum(original))
  const alternateSum = sum(alternate)
  const alternateGap = Math.abs(receiptTotal - alternateSum)
  // Tolerate small tax/rounding differences but not an inflated item list.
  if (
    alternateSum <= receiptTotal * 1.05 &&
    alternateGap + 0.01 < originalGap
  ) {
    return alternateItems
  }

  return originalItems
}
