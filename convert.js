'use strict'

const { spawn, spawnSync } = require('node:child_process')
const fs = require('node:fs/promises')
const path = require('node:path')
const { availableParallelism } = require('node:os')

const limit = 50 * 1024 * 1024
const threads = Math.max(2, Math.min(4, availableParallelism()))
const groups = [
  { id: 'docs', title: 'Documentos', icon: 'file', description: 'Textos, ebooks e PDFs para ler, editar e compartilhar.', examples: [['html','pdf'], ['epub','docx'], ['pdf','docx']] },
  { id: 'images', title: 'Imagens', icon: 'image', description: 'Formatos para a web, compartilhamento ou edição.', examples: [['png','webp'], ['jpg','png'], ['webp','jpg']] },
  { id: 'audio', title: 'Áudio', icon: 'audio', description: 'Troque o formato de músicas, gravações e podcasts.', examples: [['wav','mp3'], ['flac','mp3'], ['m4a','wav']] },
  { id: 'video', title: 'Vídeo', icon: 'video', description: 'Mude o formato do vídeo ou extraia apenas o áudio.', examples: [['mp4','mp3'], ['mov','mp4'], ['mkv','webm']] },
]
const docs = { html: 'html', epub: 'epub', docx: 'docx', md: 'commonmark', txt: 'plain', pdf: 'pdf' }
const images = { png: 'png_pipe', jpg: 'jpeg_pipe', webp: 'webp_pipe', bmp: 'bmp_pipe', tiff: 'tiff_pipe', gif: 'gif' }
const audio = { mp3: 'mp3', wav: 'wav', flac: 'flac', m4a: 'mov', ogg: 'ogg', aac: 'aac' }
const video = { mp4: 'mov', mov: 'mov', mkv: 'matroska', webm: 'matroska', avi: 'avi' }
const aliases = { htm: 'html', jpeg: 'jpg', tif: 'tiff', markdown: 'md', oga: 'ogg' }
const owns = (object, key) => Object.hasOwn(object, key)
const format = (name) => owns(aliases, name) ? aliases[name] : name
const types = Object.fromEntries([docs, images, audio, video].flatMap((table, i) => Object.keys(table).map(ext => [ext, groups[i].id])))
const mediaOutput = {
  png: ['-c:v', 'png'], jpg: ['-c:v', 'mjpeg', '-q:v', '2'], webp: ['-c:v', 'libwebp', '-quality', '85'], bmp: ['-c:v', 'bmp'], tiff: ['-c:v', 'tiff'],
  mp3: ['-c:a', 'libmp3lame', '-q:a', '2'], wav: ['-c:a', 'pcm_s16le'], flac: ['-c:a', 'flac'], m4a: ['-c:a', 'aac', '-b:a', '192k'], ogg: ['-c:a', 'libopus', '-b:a', '128k'], aac: ['-c:a', 'aac', '-b:a', '192k'],
  mp4: ['-c:v', 'libx264', '-preset', 'fast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-movflags', '+faststart'],
  webm: ['-c:v', 'libvpx-vp9', '-deadline', 'realtime', '-cpu-used', '5', '-pix_fmt', 'yuv420p', '-c:a', 'libopus'],
  mkv: ['-c:v', 'libx264', '-preset', 'fast', '-pix_fmt', 'yuv420p', '-c:a', 'aac'],
}
const programs = { ffmpeg: '-version', ffprobe: '-version', pandoc: '--version', pdftotext: '-v', pdftoppm: '-v', tesseract: '--version', typst: '--version' }
function detect() {
  return Object.fromEntries(Object.entries(programs).map(([program, flag]) => [program, spawnSync(program, [flag], { timeout: 4000, stdio: 'ignore' }).status === 0]))
}

function engines(from, to) {
  if (!owns(types, from) || !owns(types, to) || from === to) return null
  if (from === 'pdf') {
    if (to === 'txt') return ['pdftotext']
    if (['html', 'epub', 'docx', 'md'].includes(to)) return ['pdftotext', 'pandoc']
    if (to === 'png' || to === 'jpg') return ['pdftoppm']
    return null
  }
  if (owns(docs, from) && owns(docs, to)) return to === 'pdf' ? ['pandoc', 'typst'] : ['pandoc']
  if (!owns(mediaOutput, to)) return null
  if (owns(images, from) && owns(images, to)) return ['ffmpeg']
  if ((owns(video, from) || owns(audio, from)) && owns(audio, to)) return ['ffmpeg']
  if (owns(video, from) && owns(video, to)) return ['ffmpeg']
  return null
}

function catalog(available) {
  return Object.fromEntries(Object.keys(types).map(from => [from, Object.keys(types).filter(to => engines(from, to)?.every(engine => available[engine]))]).filter(([, targets]) => targets.length))
}

function problem(status, message) {
  return Object.assign(new Error(message), { status })
}

function pandocDocument(text) {
  const blocks = text.replace(/\r\n?/g, '\n').split(/\n{2,}/).filter(Boolean)
    .map(para => ({ t: 'Para', c: [{ t: 'Str', c: para }] }))
  return JSON.stringify({ 'pandoc-api-version': [1, 23, 1], meta: {}, blocks })
}

function run(command, args, { cwd, signal, env }) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(problem(499, 'Convers\u00e3o cancelada.'))
    const child = spawn(command, args, { cwd, stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true, env: env ? { ...process.env, ...env } : process.env })
    const stop = () => child.kill('SIGKILL')
    let stderr = ''
    let spawnFailed = false
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', chunk => {
      if (stderr.length < 4096) stderr += chunk.slice(0, 4096 - stderr.length)
    })
    signal?.addEventListener('abort', stop, { once: true })
    child.once('error', error => {
      spawnFailed = true
      signal?.removeEventListener('abort', stop)
      console.error('[converter] spawn failed', { command, message: error.message })
      reject(problem(503, 'Conversor indispon\u00edvel no servidor.'))
    })
    child.once('close', code => {
      if (spawnFailed) return
      signal?.removeEventListener('abort', stop)
      if (signal?.aborted) reject(problem(499, 'Convers\u00e3o cancelada.'))
      else if (code !== 0) {
        console.error('[converter] command failed', { command, code, stderr: stderr.trim() })
        reject(problem(422, 'N\u00e3o foi poss\u00edvel ler ou converter este arquivo. Confira o formato e tente outro arquivo.'))
      } else resolve()
    })
  })
}

function probeStreams(cwd, input, signal) {
  return new Promise(resolve => {
    if (signal?.aborted) return resolve(null)
    const child = spawn('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name', '-of', 'json', input], {
      cwd, stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true,
    })
    let output = ''
    let failed = false
    const stop = () => { failed = true; child.kill('SIGKILL') }
    signal?.addEventListener('abort', stop, { once: true })
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', chunk => {
      if (output.length + chunk.length > 1024 * 1024) return stop()
      output += chunk
    })
    child.once('error', () => { failed = true })
    child.once('close', code => {
      signal?.removeEventListener('abort', stop)
      if (failed || signal?.aborted || code !== 0) return resolve(null)
      try { resolve(JSON.parse(output).streams || []) } catch { resolve(null) }
    })
  })
}

function canCopyStreams(to, streams) {
  if (!streams) return false
  const videoStream = streams.find(stream => stream.codec_type === 'video')
  const audioStream = streams.find(stream => stream.codec_type === 'audio')
  const videoCodecs = {
    mp4: ['h264', 'hevc', 'av1', 'mpeg4'],
    mov: ['h264', 'hevc', 'av1', 'mpeg4', 'prores', 'mjpeg', 'dnxhd'],
    mkv: null,
    webm: ['vp8', 'vp9', 'av1'],
  }
  const audioCodecs = {
    mp4: ['aac', 'mp3', 'alac', 'ac3', 'eac3', 'opus'],
    mov: ['aac', 'mp3', 'alac', 'ac3', 'pcm_s16le', 'pcm_s24le'],
    mkv: null,
    webm: ['opus', 'vorbis'],
  }
  if (owns(videoCodecs, to)) {
    if (!videoStream || videoCodecs[to] && !videoCodecs[to].includes(videoStream.codec_name)) return false
    if (audioStream && audioCodecs[to] && !audioCodecs[to].includes(audioStream.codec_name)) return false
    return true
  }
  const audioOnlyCodecs = {
    mp3: ['mp3'], wav: ['pcm_s16le'], flac: ['flac'], m4a: ['aac'],
    ogg: ['opus', 'vorbis'], aac: ['aac'],
  }
  return owns(audioOnlyCodecs, to) && Boolean(audioStream) && audioOnlyCodecs[to].includes(audioStream.codec_name)
}

let ocrRunning = false
async function convert(cwd, from, to, signal, quality = 'alta', available = detect()) {
  const tool = engines(from, to)?.[0]
  if (!tool) throw problem(400, 'Combinação de formatos inválida.')
  const input = `source.${from}`
  const output = `converted.${to}`
  const options = { cwd, signal }
  if (tool === 'ffmpeg') {
    const isImage = owns(images, from)
    const isAudio = owns(audio, to)
    const baseArgs = [
      '-nostdin', '-hide_banner', '-v', 'error', '-protocol_whitelist', 'file',
      '-max_pixels', '40000000', '-threads', String(threads), '-f', images[from] || audio[from] || video[from], '-i', input,
      '-map_metadata', '-1', '-map_chapters', '-1', '-threads', String(threads),
      ...(isImage ? ['-map', '0:v:0', '-frames:v', '1', '-update', '1'] : isAudio ? ['-map', '0:a:0', '-vn'] : ['-map', '0:v:0', '-map', '0:a:0?']),
    ]
    let copied = false
    const mayCopy = owns(video, from) && ((owns(video, to) && to !== 'avi') || owns(audio, to)) ||
      from === 'm4a' && to === 'aac' || from === 'aac' && to === 'm4a'
    if (available.ffprobe && mayCopy) {
      const streams = await probeStreams(cwd, input, signal)
      if (canCopyStreams(to, streams)) {
        try {
          await run('ffmpeg', [...baseArgs, '-c', 'copy', '-fs', String(limit * 3 + 1), output], options)
          copied = true
        } catch (error) {
          if (error.status !== 422) throw error
        }
        if (!copied) await fs.rm(path.join(cwd, output), { force: true })
      }
    }
    if (!copied) await run('ffmpeg', [...baseArgs, ...qualityArgs(to, quality), '-fs', String(limit * 3 + 1), output], options)
  } else if (tool === 'pdftotext') {
    const textFile = 'extracted.txt'
    await run(tool, ['-layout', '-enc', 'UTF-8', input, textFile], options)
    const extracted = await fs.readFile(path.join(cwd, textFile), 'utf8')
    const pages = extracted.replace(/\r/g, '').split('\f')
    while (pages.length > 1 && !pages.at(-1).trim()) pages.pop()
    const imagePages = pages.flatMap((text, index) => text.trim() ? [] : [index + 1])
    if (imagePages.length) {
      if (!available.tesseract) throw problem(503, 'Este PDF parece escaneado, mas o OCR não está instalado no servidor.')
      if (ocrRunning) throw problem(429, 'Outra conversão está usando o OCR. Tente novamente em instantes.')
      ocrRunning = true
      try {
        const batches = []
        for (const page of imagePages) {
          let batch = batches.at(-1)
          if (!batch || page !== batch.pages.at(-1) + 1 || batch.pages.length === 8) {
            batch = { pages: [] }
            batches.push(batch)
          }
          batch.pages.push(page)
        }
        let nextBatch = 0
        const workers = Math.min(2, Math.max(1, availableParallelism()), batches.length)
        const results = await Promise.allSettled(Array.from({ length: workers }, async () => {
          while (nextBatch < batches.length) {
            const batch = batches[nextBatch++]
            const runPrefix = `ocr-run-${nextBatch}`
            const [first, last] = [batch.pages[0], batch.pages.at(-1)]
            await run('pdftoppm', [
              '-f', String(first), '-l', String(last), '-scale-to', '2200', '-gray', '-png',
              ...(first === last ? ['-singlefile'] : []), input, runPrefix,
            ], options)
            const rendered = new Map()
            if (first !== last) {
              const pattern = new RegExp(`^${runPrefix}-(\\d+)\\.png$`)
              for (const name of await fs.readdir(cwd)) {
                const match = name.match(pattern)
                if (match) rendered.set(Number(match[1]), name)
              }
            }
            for (const page of batch.pages) {
              const prefix = `ocr-page-${page}`
              const image = first === last ? `${runPrefix}.png` : rendered.get(page)
              if (!image) {
                console.error('[converter] Poppler output missing', { page, runPrefix, renderedPages: [...rendered.keys()] })
                throw problem(422, `Poppler n\u00e3o gerou imagem da p\u00e1gina ${page}.`)
              }
              await run('tesseract', [image, prefix, '-l', 'por+eng', '--oem', '1', '--psm', '3'], { ...options, env: { OMP_THREAD_LIMIT: '1' } })
              pages[page - 1] = (await fs.readFile(path.join(cwd, `${prefix}.txt`), 'utf8')).trim()
              await fs.rm(path.join(cwd, image), { force: true })
              await fs.rm(path.join(cwd, `${prefix}.txt`), { force: true })
            }
          }
        }))
        const failed = results.find(result => result.status === 'rejected')
        if (failed) throw failed.reason
      } finally {
        ocrRunning = false
      }
    }
    const text = pages.join('\n\n').trim()
    if (!text) throw problem(422, 'Não foi possível reconhecer texto neste PDF. Tente um arquivo mais nítido.')
    await fs.writeFile(path.join(cwd, textFile), text)
    if (to === 'txt') await fs.copyFile(path.join(cwd, textFile), path.join(cwd, output))
    if (to !== 'txt') {
      const source = 'extracted.json'
      await fs.writeFile(path.join(cwd, source), pandocDocument(text))
      const args = ['--sandbox', '--from', 'json', '--to', docs[to], '--wrap=none']
      if (to === 'html') args.push('--standalone', '--metadata', 'title=Documento extraído do PDF')
      await run('pandoc', [...args, '-o', output, source], options)
    }
  } else if (tool === 'pdftoppm') {
    await run(tool, ['-f', '1', '-l', '1', '-scale-to', '2000', '-singlefile', to === 'jpg' ? '-jpeg' : '-png', input, 'converted'], options)
  } else {
    let source = input
    let reader = docs[from]
    if (from === 'txt') {
      const text = await fs.readFile(path.join(cwd, input), 'utf8')
      source = 'source.json'
      reader = 'json'
      await fs.writeFile(path.join(cwd, source), pandocDocument(text))
    }
    const args = ['--sandbox', '--from', reader, '--to', to === 'pdf' ? 'plain' : docs[to], '--wrap=none']
    if (to === 'html') args.push('--standalone', '--metadata', 'title=Documento')
    await run(tool, [...args, '-o', to === 'pdf' ? 'content.txt' : output, source], options)
    if (to === 'pdf') {
      await fs.writeFile(path.join(cwd, 'document.typ'), '#set page(paper: "a4", margin: 2.4cm)\n#set text(size: 11pt)\n#for line in read("content.txt").split("\\n") { line; linebreak() }\n')
      await run('typst', ['compile', '--root', '.', 'document.typ', output], options)
    }
  }
  const file = path.join(cwd, output)
  const stat = await fs.stat(file).catch(() => null)
  if (!stat?.size) throw problem(422, 'O arquivo convertido está vazio.')
  if (stat.size >= limit * 3) throw problem(422, 'O resultado excedeu o limite de tamanho.')
  return file
}

function qualityArgs(to, quality) {
  const level = { minima: 0, alta: 1, maxima: 2 }[quality] ?? 1
  const table = {
    jpg: [['-q:v', '10'], ['-q:v', '2'], ['-q:v', '1']],
    webp: [['-quality', '35'], ['-quality', '85'], ['-lossless', '1']],
    mp3: [['-b:a', '96k'], ['-q:a', '2'], ['-b:a', '320k']],
    m4a: [['-b:a', '96k'], ['-b:a', '192k'], ['-b:a', '320k']],
    ogg: [['-b:a', '64k'], ['-b:a', '128k'], ['-b:a', '256k']],
    aac: [['-b:a', '96k'], ['-b:a', '192k'], ['-b:a', '320k']],
    mp4: [['-crf', '30', '-preset', 'veryfast'], ['-crf', '20', '-preset', 'fast'], ['-crf', '14', '-preset', 'fast']],
    mkv: [['-crf', '30', '-preset', 'veryfast'], ['-crf', '20', '-preset', 'fast'], ['-crf', '14', '-preset', 'fast']],
    webm: [['-b:v', '0', '-crf', '36', '-cpu-used', '5'], ['-b:v', '0', '-crf', '30', '-cpu-used', '5'], ['-b:v', '0', '-crf', '18', '-cpu-used', '5']],
  }
  const args = [...mediaOutput[to]]
  if (table[to]) {
    const replaced = new Set(['-q:v', '-quality', '-lossless', '-q:a', '-b:a', '-crf', '-preset', '-cpu-used'])
    const codecArgs = []
    for (let i = 0; i < args.length; i++) {
      if (replaced.has(args[i])) { i++; continue }
      codecArgs.push(args[i])
    }
    return [...codecArgs, ...table[to][level]]
  }
  return args
}

module.exports = { aliases, canCopyStreams, catalog, convert, detect, engines, format, groups, limit, problem, qualityArgs, types }
