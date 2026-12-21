'use strict'

const { pairs, aliases } = JSON.parse(document.querySelector('#catalog').textContent)
const get = (id) => document.getElementById(id)
const form = get('conversion-form')
const input = get('file-input')
const drop = get('drop-zone')
const source = get('source')
const target = get('target')
const submit = get('submit')
const feedback = get('feedback')
const download = get('download')
const quality = get('quality')
const cancel = get('cancel')
const remove = get('remove')
const shortcuts = [...document.querySelectorAll('.chip')]
const serverMode = Boolean(document.querySelector('#catalog').dataset.server)
let selected = null
let preset = null
let resultUrl = null
let job = null

// Periodic lightweight request keeps an open Render tab active between user actions.
if (serverMode) {
  const ping = () => {
    if (document.visibilityState === 'visible') fetch('/api/health', { cache: 'no-store', keepalive: true }).catch(() => {})
  }
  setInterval(ping, 10 * 60 * 1000)
  document.addEventListener('visibilitychange', ping)
}

function say(message = '', tone = '') {
  feedback.hidden = !message
  feedback.textContent = message
  feedback.dataset.tone = tone
}

function resetResult() {
  if (resultUrl) URL.revokeObjectURL(resultUrl)
  resultUrl = null
  download.hidden = true
  download.removeAttribute('href')
}

function sync() {
  drop.hidden = Boolean(selected)
  get('file-row').hidden = !selected
  source.value = (selected?.from || preset?.from)?.toUpperCase() || 'Detectado pelo arquivo'
  target.disabled = !selected || Boolean(job)
  submit.disabled = !selected || !target.value || Boolean(job)
  remove.disabled = Boolean(job)
  drop.disabled = Boolean(job)
  cancel.hidden = !job
  for (const button of shortcuts) button.disabled = Boolean(job)
  if (selected) {
    get('file-name').textContent = selected.file.name
    const size = selected.file.size
    get('file-size').textContent = size < 1024 ? `${size} B` : size < 1048576 ?
      `${(size / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} KB` :
      `${(size / 1048576).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`
  }
}

function setOptions() {
  const targets = selected ? pairs[selected.from] : []
  const empty = preset ? `Destino: ${preset.to.toUpperCase()}` : 'Selecione um arquivo'
  const options = selected ? targets.map(to => new Option(to.toUpperCase(), to)) : [new Option(empty, '')]
  target.replaceChildren(...options)
  if (selected && preset?.from === selected.from && targets.includes(preset.to)) target.value = preset.to
  sync()
}

function showNote() {
  if (!selected) return
  if (target.value === 'pdf') say('O PDF preserva o texto, mas não o layout nem as imagens do original.')
  else if (selected.from === 'pdf' && ['docx', 'epub', 'html', 'md'].includes(target.value)) say('Extrai o texto e aplica OCR em páginas escaneadas (português + inglês). Layout, imagens e tabelas podem se perder; OCR limitado a 20 páginas escaneadas.')
  else if (selected.from === 'pdf' && target.value === 'txt') say('Extrai texto e aplica OCR em páginas escaneadas (português + inglês), até 20 páginas escaneadas por conversão.')
  else if (selected.from === 'pdf') say('Apenas a primeira página será convertida em imagem.')
  else if (selected.from === 'gif') say('Apenas o primeiro quadro será convertido.')
  else say()
}

function choose(file) {
  if (!file || job) return
  resetResult()
  const raw = file.name.includes('.') ? file.name.split('.').pop().toLowerCase() : ''
  const from = Object.hasOwn(aliases, raw) ? aliases[raw] : raw
  if (!Object.hasOwn(pairs, from) || !file.size || file.size > 50 * 1024 * 1024) {
    say(!file.size ? 'O arquivo está vazio.' : file.size > 50 * 1024 * 1024 ? 'Escolha um arquivo de até 50 MB.' : 'Formato não disponível. Escolha outro arquivo ou confira os exemplos abaixo.', 'error')
    return
  }
  if (preset?.from !== from) preset = null
  selected = { file, from }
  setOptions()
  showNote()
  target.focus()
}

const endings = [...new Set([...Object.keys(pairs), ...Object.keys(aliases).filter(alias => Object.hasOwn(pairs, aliases[alias]))])]
input.accept = endings.map(ext => `.${ext}`).join(',')
drop.addEventListener('click', () => input.click())
input.addEventListener('change', () => { choose(input.files[0]); input.value = '' })
drop.addEventListener('dragover', event => { event.preventDefault(); drop.classList.add('is-over') })
drop.addEventListener('dragleave', () => drop.classList.remove('is-over'))
drop.addEventListener('drop', event => {
  event.preventDefault()
  drop.classList.remove('is-over')
  if (event.dataTransfer.files.length > 1) return say('Solte apenas um arquivo por vez.', 'error')
  choose(event.dataTransfer.files[0])
})
remove.addEventListener('click', () => {
  selected = null
  preset = null
  get('drop-label').textContent = 'Arraste seu arquivo até aqui'
  input.accept = endings.map(ext => `.${ext}`).join(',')
  resetResult()
  setOptions()
  say()
  drop.focus()
})
target.addEventListener('change', () => { resetResult(); showNote(); sync() })
for (const button of shortcuts) button.addEventListener('click', () => {
  preset = { from: button.dataset.from, to: button.dataset.to }
  if (selected?.from !== preset.from) selected = null
  resetResult()
  setOptions()
  if (selected) {
    target.focus()
    showNote()
  } else {
    get('drop-label').textContent = `Escolha um arquivo ${preset.from.toUpperCase()}`
    input.accept = endings.filter(ext => (aliases[ext] || ext) === preset.from).map(ext => `.${ext}`).join(',')
    say(`Conversão selecionada: ${preset.from.toUpperCase()} → ${preset.to.toUpperCase()}.`)
    drop.focus()
  }
})
cancel.addEventListener('click', () => job?.abort())
form.addEventListener('submit', async (event) => {
  event.preventDefault()
  if (!selected || job || !target.value) return
  resetResult()
  const { file, from } = selected
  const to = target.value
  job = new AbortController()
  sync()
  cancel.focus()
  say('Convertendo no seu dispositivo…')
  try {
    if (location.protocol === 'file:' || !serverMode) {
      const blob = await convertInBrowser(file, from, to, quality.value)
      resultUrl = URL.createObjectURL(blob)
      download.href = resultUrl
      download.download = `${file.name.slice(0, file.name.lastIndexOf('.')) || 'convertido'}.${to}`
      download.hidden = false
      say('Conversão concluída no seu dispositivo. Seu arquivo está pronto para baixar.', 'success')
      download.focus()
      job = null
      sync()
      return
    }
    say('Enviando arquivo para conversão…')
    const response = await fetch(`/api/convert?${new URLSearchParams({ from, to, quality: quality.value })}`, {
      method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file, signal: job.signal,
    })
    if (!response.ok) {
      const details = await response.json().catch(() => null)
      throw new Error(details?.error || 'O servidor não concluiu a conversão. Tente novamente.')
    }
    say('Baixando o resultado…')
    const blob = await response.blob()
    resultUrl = URL.createObjectURL(blob)
    download.href = resultUrl
    download.download = `${file.name.slice(0, file.name.lastIndexOf('.')) || 'convertido'}.${to}`
    download.hidden = false
    say('Conversão concluída. Seu arquivo está pronto para baixar.', 'success')
    download.focus()
  } catch (error) {
    say(job.signal.aborted ? 'Conversão cancelada.' : error instanceof TypeError ? 'Não foi possível conectar ao servidor.' : error.message, job.signal.aborted ? '' : 'error')
  } finally {
    job = null
    sync()
    if (!resultUrl) submit.focus()
  }
})

async function convertInBrowser(file, from, to, level) {
  if (['png', 'jpg', 'webp', 'svg'].includes(from) && ['png', 'jpg', 'webp'].includes(to)) {
    const bitmap = await createImageBitmap(file)
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width; canvas.height = bitmap.height
    const context = canvas.getContext('2d')
    if (to === 'jpg') { context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height) }
    context.drawImage(bitmap, 0, 0)
    bitmap.close()
    const type = ({ jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', bmp: 'image/bmp' })[to]
    const q = { minima: .45, alta: .88, maxima: 1 }[level]
    const blob = await new Promise(resolve => canvas.toBlob(resolve, type, q))
    if (!blob) throw new Error(`Este navegador não consegue gerar ${to.toUpperCase()}.`)
    return blob
  }
  if (['txt', 'md', 'html'].includes(from) && ['txt', 'md', 'html'].includes(to)) {
    const text = await file.text()
    if (to === 'txt') return new Blob([text.replace(/<[^>]*>/g, '')], { type: 'text/plain;charset=utf-8' })
    if (to === 'html') return new Blob([from === 'html' ? text : `<main><pre>${escapeHtml(text)}</pre></main>`], { type: 'text/html;charset=utf-8' })
    return new Blob([from === 'html' ? text.replace(/<[^>]*>/g, '') : text], { type: 'text/markdown;charset=utf-8' })
  }
  throw new Error('Este formato precisa do servidor Vira; no GitHub Pages, use imagens e arquivos de texto.')
}
function escapeHtml(value) { return value.replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c]) }
