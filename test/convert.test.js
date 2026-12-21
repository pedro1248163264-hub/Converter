'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { canCopyStreams, catalog, convert, detect, engines, format } = require('../convert')

const available = detect()

test('offers only valid conversions backed by installed engines', () => {
  assert.equal(format('jpeg'), 'jpg')
  assert.equal(format('constructor'), 'constructor')
  assert.equal(engines('mp3', 'mp4'), null)
  assert.deepEqual(engines('pdf', 'epub'), ['pdftotext', 'pandoc'])
  assert.equal(engines('mp4', 'mp4'), null)
  assert.deepEqual(engines('mp4', 'mp3'), ['ffmpeg'])
  assert.equal(canCopyStreams('mp4', [
    { codec_type: 'video', codec_name: 'h264' },
    { codec_type: 'audio', codec_name: 'aac' },
  ]), true)
  assert.equal(canCopyStreams('webm', [
    { codec_type: 'video', codec_name: 'h264' },
    { codec_type: 'audio', codec_name: 'aac' },
  ]), false)
  assert.equal(canCopyStreams('mp4', [
    { codec_type: 'video', codec_name: 'vp9' },
  ]), false)
  assert.deepEqual(catalog({}), {})
  assert.deepEqual(catalog({ pdftotext: true }), { pdf: ['txt'] })
})

const inTemp = (fn) => async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'vira-test-'))
  try { await fn(dir) } finally { await fs.rm(dir, { force: true, recursive: true }) }
}

test('converts a WAV file to MP3', { skip: !available.ffmpeg }, inTemp(async dir => {
  const samples = 4000
  const wav = Buffer.alloc(44 + samples * 2)
  wav.write('RIFF', 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(16000, 28)
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34)
  wav.write('data', 36); wav.writeUInt32LE(samples * 2, 40)
  await fs.writeFile(path.join(dir, 'source.wav'), wav)
  const data = await fs.readFile(await convert(dir, 'wav', 'mp3'))
  assert.equal(data.toString('ascii', 0, 3), 'ID3')
}))

test('converts HTML to EPUB and reads its text back', { skip: !available.pandoc }, inTemp(async dir => {
  await fs.writeFile(path.join(dir, 'source.html'), '<h1>Conversão real</h1><p>Exemplo Vira.</p>')
  const epub = await convert(dir, 'html', 'epub')
  await fs.copyFile(epub, path.join(dir, 'source.epub'))
  const output = await fs.readFile(await convert(dir, 'epub', 'txt'), 'utf8')
  assert.match(output, /Exemplo Vira/)
}))

test('creates a readable PDF and extracts its text', { skip: !(available.pandoc && available.typst && available.pdftotext) }, inTemp(async dir => {
  await fs.writeFile(path.join(dir, 'source.html'), '<p>Um documento em PDF.</p>')
  const pdf = await convert(dir, 'html', 'pdf')
  await fs.copyFile(pdf, path.join(dir, 'source.pdf'))
  const output = await fs.readFile(await convert(dir, 'pdf', 'txt'), 'utf8')
  assert.match(output, /Um documento em PDF/)
  const html = await fs.readFile(await convert(dir, 'pdf', 'html'), 'utf8')
  assert.match(html, /Um documento em PDF/)
  const epub = await convert(dir, 'pdf', 'epub')
  await fs.copyFile(epub, path.join(dir, 'source.epub'))
  const epubText = await fs.readFile(await convert(dir, 'epub', 'txt'), 'utf8')
  assert.match(epubText, /Um documento em PDF/)
}))
