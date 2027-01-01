// Run with the Vite dev server on port 5173. Requires Chromium and ImageMagick.
import { chromium } from 'playwright'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
const browser = await chromium.launch({
  executablePath: existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined,
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 840, height: 600 } })
  page.on('pageerror', console.error)
  page.on('console', (m) => {
    if (['warning', 'error'].includes(m.type())) console.log(m.text().slice(0, 400))
  })
  await page.goto('http://localhost:5173/tools/capture.html')
  await page.waitForFunction(() => window.ready)
  const snap = async (name, save = false) => {
    const data = await page.screenshot({ omitBackground: true })
    if (save) {
      mkdirSync('public/moves', { recursive: true })
      execFileSync(
        'convert',
        ['png:-', '-resize', '600x', '-quality', '90', 'public/moves/' + name + '.webp'],
        { input: data },
      )
    } else {
      mkdirSync('../scratch', { recursive: true })
      execFileSync(
        'convert',
        ['png:-', '-background', '#f3e7d8', '-alpha', 'remove', '../scratch/' + name + '.png'],
        { input: data },
      )
    }
  }
  if (process.argv.includes('--portrait')) {
    for (const front of [true, false]) {
      await page.evaluate((f) => window.portrait(f), front)
      await snap(front ? 'face' : 'profile')
    }
  } else {
    const exercises = await page.evaluate(async () => (await import('/src/exercises.ts')).exercises)
    for (const exercise of exercises) {
      await page.evaluate(async (e) => {
        const { draw } = await import('/src/engine/draw.ts')
        draw(window.studio, e, e.previewPhase, e.cameraPreset, innerWidth, innerHeight, true)
      }, exercise)
      await snap(exercise.id, !process.argv.includes('--check'))
    }
  }
} finally {
  await browser.close()
}
