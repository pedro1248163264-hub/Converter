'use strict'

const express = require('express')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { aliases, catalog, convert, detect, format, groups, limit, problem, types } = require('./convert')

function createApp(available = detect()) {
  const app = express()
  const pairs = catalog(available)
  let active = 0
  app.disable('x-powered-by')
  app.set('view engine', 'ejs')
  app.set('views', path.join(__dirname, 'views'))
  app.use((_req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff')
    next()
  })
  // `public/index.html` is the GitHub Pages build; Render must render the
  // server-backed EJS catalog at `/` so PDF, audio, and video stay available.
  app.use(express.static(path.join(__dirname, 'public'), { index: false }))
  app.get('/', (_req, res) => res.render('vira', { groups, pairs, types, aliases }))
  app.get('/api/health', (_req, res) => res.json({ status: 'ready', tools: available }))

  app.post('/api/convert', (req, res, next) => {
    const from = format(String(req.query.from || '').toLowerCase())
    const to = format(String(req.query.to || '').toLowerCase())
    const quality = String(req.query.quality || 'alta')
    if (!['minima', 'alta', 'maxima'].includes(quality)) return next(problem(400, 'Qualidade inválida.'))
    if (!Object.hasOwn(pairs, from) || !pairs[from].includes(to)) return next(problem(400, 'Este par de formatos não está disponível.'))
    if (!req.is('application/octet-stream') || req.headers['content-encoding'] && req.headers['content-encoding'] !== 'identity') {
      return next(problem(415, 'Envie um arquivo para converter.'))
    }
    if (active >= 2) return next(problem(429, 'Há outras conversões em andamento. Tente novamente em instantes.'))
    active++
    let dir
    let released = false
    const controller = new AbortController()
    const release = () => {
      if (released) return
      released = true
      active--
    }
    res.once('close', () => { if (!res.writableFinished) controller.abort() })
    const parse = express.raw({ type: 'application/octet-stream', limit, inflate: false })
    parse(req, res, async (err) => {
      try {
        if (err) throw err
        if (controller.signal.aborted) return
        if (!req.body?.length) throw problem(400, 'O arquivo está vazio.')
        dir = await fs.mkdtemp(path.join(os.tmpdir(), 'vira-'))
        await fs.writeFile(path.join(dir, `source.${from}`), req.body)
        req.body = undefined
        const file = await convert(dir, from, to, controller.signal, quality, available)
        if (controller.signal.aborted) return
        await new Promise((resolve, reject) => {
          res.set('Cache-Control', 'no-store')
          if (to === 'html') res.set('Content-Security-Policy', "default-src 'none'; sandbox")
          res.download(file, `convertido.${to}`, { acceptRanges: false }, (error) => error ? reject(error) : resolve())
        })
      } catch (error) {
        if (!controller.signal.aborted) next(error)
      } finally {
        if (dir) await fs.rm(dir, { force: true, recursive: true }).catch(() => {})
        release()
      }
    })
  })
  app.use((_req, res) => res.status(404).json({ error: 'Página não encontrada.' }))
  app.use((error, _req, res, next) => {
    if (res.headersSent) return next(error)
    const status = error.status || 500
    res.status(status).json({ error: status === 413 ? 'O arquivo excede o limite de 50 MB.' :
      status === 500 ? 'Ocorreu um erro ao converter o arquivo.' : error.message })
  })
  return app
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000
  createApp().listen(port, () => console.log(`Vira. — http://localhost:${port}`))
}
module.exports = { createApp }
