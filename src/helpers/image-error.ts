export function isImageError(error: unknown): error is Error {
  return (
    error instanceof Error && (error.message.startsWith('Vui lòng chọn ảnh') || error.message.startsWith('Ảnh tải lên'))
  )
}
