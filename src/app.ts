import express from 'express'
import { fileURLToPath } from 'node:url'
import { resolveMedicineArtwork } from './helpers/medicine-artwork.js'
import { errorHandler, notFound, uploadError } from './middlewares/error.middleware.js'
import { requestLog } from './middlewares/request-log.middleware.js'
import { securityHeaders } from './middlewares/security.middleware.js'
import router from './routes/index.js'

export const app = express()
app.disable('x-powered-by')
app.set('view engine', 'pug')
app.set('views', fileURLToPath(new URL('./views/', import.meta.url)))
app.locals.medicineArtwork = resolveMedicineArtwork
app.use(securityHeaders)
app.use(requestLog)
app.use(express.urlencoded({ extended: false, limit: '64kb' }))
app.use(express.json({ limit: '64kb' }))
app.use(express.static(fileURLToPath(new URL('./public/', import.meta.url))))
app.use(router)
app.use(notFound)
app.use(uploadError)
app.use(errorHandler)
