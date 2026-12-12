import type { ErrorRequestHandler, RequestHandler } from 'express'
import multer from 'multer'
import { isImageError } from '../helpers/image-error.js'

export const notFound: RequestHandler = (_req, res) => {
  res.status(404).render('not-found', { title: 'Không tìm thấy trang | Kusuriso' })
}

export const uploadError: ErrorRequestHandler = (error: unknown, _req, res, next) => {
  if (error instanceof multer.MulterError) {
    res.status(400).send(error.code === 'LIMIT_FILE_SIZE'
      ? 'Ảnh tải lên tối đa 4 MB.'
      : 'Không thể nhận tệp ảnh này.')
    return
  }
  if (isImageError(error)) {
    res.status(400).send(error.message)
    return
  }
  next(error)
}

export const errorHandler: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
  console.error(JSON.stringify({ timestamp: new Date().toISOString(), level: 'error', request_id: res.locals.requestId,
    error: error instanceof Error ? error.stack : String(error) }))
  res.status(500).send('Đã có lỗi xảy ra. Vui lòng thử lại sau.')
}
