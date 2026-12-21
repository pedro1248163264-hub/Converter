'use strict'

const { spawn } = require('node:child_process')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { convert, detect } = require('../convert')

function execute(command, args, cwd, capture = false) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'inherit'] })
    const chunks = []
    if (capture) child.stdout.on('data', chunk => chunks.push(chunk))
    else child.stdout.resume()
    child.once('error', reject)
    child.once('close', code => code === 0
      ? resolve(capture ? Buffer.concat(chunks).toString('utf8') : undefined)
      : reject(new Error(`${command} encerrou com código ${code}.`)))
  })
}

async function decodedHashes(file, stream, cwd) {
  const data = await execute('ffmpeg', [
    '-nostdin', '-v', 'error', '-i', file, '-map', `0:${stream}:0`, '-f', 'framemd5', '-',
  ], cwd, true)
  return data.split(/\r?\n/).filter(line => line && !line.startsWith('#')).map(line => line.split(',').at(-1).trim())
}

function median(values) {
  return [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]
}

async function timed(callback) {
  const start = process.hrtime.bigint()
  await callback()
  return Number(process.hrtime.bigint() - start) / 1e9
}

async function main() {
  const available = detect()
  if (!available.ffmpeg || !available.ffprobe) throw new Error('Instale FFmpeg e ffprobe antes de executar o benchmark.')
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'vira-benchmark-'))
  try {
    const source = path.join(cwd, 'source.mp4')
    await execute('ffmpeg', [
      '-nostdin', '-hide_banner', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=30:duration=12',
      '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=12',
      '-c:v', 'libx264', '-preset', 'fast', '-crf', '20', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '192k', '-shortest', source,
    ], cwd)

    const oldPath = path.join(cwd, 'old-conversion.mkv')
    const oldRuns = []
    const newRuns = []
    for (let i = 0; i < 3; i++) {
      await fs.rm(oldPath, { force: true })
      await fs.rm(path.join(cwd, 'converted.mkv'), { force: true })
      oldRuns.push(await timed(() => execute('ffmpeg', [
        '-nostdin', '-hide_banner', '-v', 'error', '-i', source,
        '-map_metadata', '-1', '-map_chapters', '-1', '-map', '0:v:0', '-map', '0:a:0?',
        '-c:v', 'libx264', '-preset', 'fast', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', oldPath,
      ], cwd)))
      newRuns.push(await timed(() => convert(cwd, 'mp4', 'mkv', undefined, 'alta', available)))
    }

    const sourceVideo = await decodedHashes(source, 'v', cwd)
    const sourceAudio = await decodedHashes(source, 'a', cwd)
    const copiedVideo = await decodedHashes(path.join(cwd, 'converted.mkv'), 'v', cwd)
    const copiedAudio = await decodedHashes(path.join(cwd, 'converted.mkv'), 'a', cwd)
    if (JSON.stringify(sourceVideo) !== JSON.stringify(copiedVideo) || JSON.stringify(sourceAudio) !== JSON.stringify(copiedAudio)) {
      throw new Error('O resultado acelerado não preservou exatamente os quadros e amostras de áudio.')
    }

    const oldSeconds = median(oldRuns)
    const newSeconds = median(newRuns)
    console.log(JSON.stringify({
      case: 'MP4 H.264/AAC para MKV',
      baselineMedianSeconds: Number(oldSeconds.toFixed(3)),
      optimizedMedianSeconds: Number(newSeconds.toFixed(3)),
      speedup: Number((oldSeconds / newSeconds).toFixed(2)),
      decodedAudioAndVideoMatch: true,
      runs: 3,
    }, null, 2))
  } finally {
    await fs.rm(cwd, { recursive: true, force: true })
  }
}

main().catch(error => {
  console.error(error.message)
  process.exitCode = 1
})
