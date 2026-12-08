import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'
const svg = readFileSync(process.argv[2], 'utf8')
const size = Number(process.argv[3] ?? 256)
const b = await chromium.launch()
const p = await b.newPage({ viewport: { width: size, height: size } })
await p.setContent(
  `<style>html,body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`,
)
await p.screenshot({ path: process.argv[4] })
await b.close()
