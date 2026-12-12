import { fileURLToPath } from 'node:url'
import type { ErrorRequestHandler, Request, RequestHandler } from 'express'
import multer from 'multer'
import pug from 'pug'
import { isImageError } from '../helpers/image-error.js'
import { logger } from './request-log.middleware.js'

const errorPageTemplate = `extends layout.pug

block content
\tmain.page-main.not-found-main
\t\tspan.not-found-code 500
\t\th1 Đã có lỗi xảy ra
\t\tp.intro-note Hệ thống gặp sự cố khi xử lý yêu cầu. Vui lòng thử lại sau.
\t\tif requestId
\t\t\tp.intro-note Mã yêu cầu: #{requestId}
\t\ta.button.button-primary(href="/") Về thư viện thuốc
`

let compiledErrorPage: pug.compileTemplate | undefined

function renderErrorPage(locals: { title: string; isAdmin: boolean; pageType: string; requestId?: string }): string {
  if (!compiledErrorPage) {
    compiledErrorPage = pug.compile(errorPageTemplate, {
      filename: fileURLToPath(new URL('../views/error.pug', import.meta.url)),
    })
  }
  return compiledErrorPage(locals)
}

function isApiRequest(req: Request): boolean {
  return req.path === '/api' || req.path.startsWith('/api/')
}

function getRequestId(res: Parameters<RequestHandler>[1]): string | undefined {
  return typeof res.locals.requestId === 'string' ? res.locals.requestId : undefined
}

export const notFound: RequestHandler = (req, res) => {
  const requestId = getRequestId(res)
  if (isApiRequest(req)) {
    res.status(404).json({ error: 'Không tìm thấy tài nguyên.', requestId })
    return
  }
  res.status(404).render('not-found', {
    title: 'Không tìm thấy trang | Kusuriso',
    requestId,
  })
}

export const uploadError: ErrorRequestHandler = (error: unknown, req, res, next) => {
  const requestId = getRequestId(res)
  if (error instanceof multer.MulterError) {
    const message = error.code === 'LIMIT_FILE_SIZE' ? 'Ảnh tải lên tối đa 4 MB.' : 'Không thể nhận tệp ảnh này.'
    if (isApiRequest(req)) {
      res.status(400).json({ error: message, requestId })
      return
    }
    res.status(400).send(message)
    return
  }
  if (isImageError(error)) {
    if (isApiRequest(req)) {
      res.status(400).json({ error: error.message, requestId })
      return
    }
    res.status(400).send(error.message)
    return
  }
  next(error)
}

export const errorHandler: ErrorRequestHandler = (error: unknown, req, res, next) => {
  const requestId = getRequestId(res)
  logger.error(
    {
      requestId,
      method: req.method,
      path: req.path,
      err: error instanceof Error ? error : new Error(String(error)),
    },
    'unhandled request error',
  )

  if (res.headersSent) {
    next(error)
    return
  }

  if (isApiRequest(req)) {
    res.status(500).json({ error: 'Đã có lỗi xảy ra. Vui lòng thử lại sau.', requestId })
    return
  }

  try {
    const html = renderErrorPage({
      title: 'Lỗi hệ thống | Kusuriso',
      isAdmin: Boolean(res.locals.isAdmin),
      pageType: 'error',
      requestId,
    })
    res.status(500).type('html').send(html)
  } catch (renderError) {
    logger.error({ requestId, err: renderError }, 'failed to render SSR error page')
    res.status(500).send('Đã có lỗi xảy ra. Vui lòng thử lại sau.')
  }
}
