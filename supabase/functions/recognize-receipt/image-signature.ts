const JPEG_SIGNATURE = [0xff, 0xd8, 0xff];
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export function detectReceiptMime(bytes: Uint8Array, declaredType: string) {
  const detectedType = JPEG_SIGNATURE.every((byte, index) => bytes[index] === byte)
    ? "image/jpeg"
    : PNG_SIGNATURE.every((byte, index) => bytes[index] === byte)
    ? "image/png"
    : null;
  const declared = declaredType.toLowerCase();
  return !declared || declared === "application/octet-stream" || declared === detectedType
    ? detectedType
    : null;
}
