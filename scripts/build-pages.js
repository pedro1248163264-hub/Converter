'use strict'

const fs = require('node:fs/promises')
const path = require('node:path')
const ejs = require('ejs')
const { aliases, groups, types } = require('../convert')

const browser = new Set(['png', 'jpg', 'webp', 'svg', 'txt', 'md', 'html'])
const pairs = Object.fromEntries([...browser].map(from => [from, [...browser].filter(to => to !== from &&
  ((['png', 'jpg', 'webp'].includes(from) && ['png', 'jpg', 'webp'].includes(to)) ||
   (from === 'svg' && ['png', 'jpg', 'webp'].includes(to)) ||
   (['txt', 'md', 'html'].includes(from) && ['txt', 'md', 'html'].includes(to))))]))
async function main() {
  const html = await ejs.renderFile(path.join(__dirname, '../views/vira.ejs'), { groups, pairs, types, aliases })
  await fs.writeFile(path.join(__dirname, '../public/index.html'), html.replace(' data-server="1"', ''), 'utf8')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
