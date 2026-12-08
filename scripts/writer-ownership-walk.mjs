import assert from 'node:assert/strict'
import { setTimeout } from 'node:timers/promises'
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const channel = process.env.PLAYWRIGHT_CHANNEL
const browser = await chromium.launch(channel === undefined ? {} : { channel })
try {
  // A fresh context keeps this smoke test separate from the teacher's browser data.
  const context = await browser.newContext()
  const first = await context.newPage()
  const second = await context.newPage()
  for (let attempt = 0; ; attempt += 1) {
    try {
      await first.goto(url)
      break
    } catch (cause) {
      if (attempt === 20) throw cause
      await setTimeout(250)
    }
  }
  await first.getByRole('heading', { name: 'Welcome to Greatbook' }).waitFor()
  await second.goto(url)
  await second.getByText('Waiting to open this gradebook').waitFor()
  assert.equal(await second.getByRole('button', { name: 'Start a new gradebook' }).count(), 0)
  const held = await second.evaluate(async () => (await navigator.locks.query()).held)
  assert.equal(held.filter((lock) => lock.name === 'greatbook:working-copy:writer').length, 1)
  await first.close()
  await second.getByRole('heading', { name: 'Welcome to Greatbook' }).waitFor()
  await second.reload()
  await second.getByRole('heading', { name: 'Welcome to Greatbook' }).waitFor()
  console.log('Writer ownership passed: secondary window blocked, handoff and reload succeeded.')
} finally {
  await browser.close()
}
