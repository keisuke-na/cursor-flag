import type { Rule } from '@/types'
import { matchesUrl } from '@/match'
import { resolveColors, toHsl } from '@/color'

let label: HTMLDivElement | null = null
let style: HTMLStyleElement | null = null
let errorCounterEl: HTMLDivElement | null = null
const errorCounts = { js: 0, ne: 0 }

window.addEventListener('message', (e) => {
  if (e.data?.type === 'cursor-flag-error') {
    const kind = e.data.kind as 'js' | 'ne'
    errorCounts[kind]++
    updateErrorCounter()
  }
})

function errorColor(count: number): string {
  if (count === 0) return '#4caf50'
  if (count <= 3) return '#ff9800'
  return '#f44336'
}

function updateErrorCounter() {
  if (!errorCounterEl) return
  const spans = errorCounterEl.querySelectorAll('span')
  const entries = [
    { label: 'JS', count: errorCounts.js },
    { label: 'NE', count: errorCounts.ne },
  ]
  entries.forEach((e, i) => {
    spans[i].textContent = `${e.label}:${e.count}`
    spans[i].style.color = errorColor(e.count)
  })
}

function createErrorCounter(): HTMLDivElement {
  const counter = document.createElement('div')
  Object.assign(counter.style, {
    fontSize: '10px',
    fontFamily: 'monospace',
    fontWeight: 'bold',
    display: 'flex',
    gap: '6px',
    justifyContent: 'center',
    marginBottom: '2px',
  })
  for (const label of ['JS:0', 'NE:0']) {
    const s = document.createElement('span')
    s.textContent = label
    s.style.color = '#4caf50'
    counter.appendChild(s)
  }
  return counter
}

function createLabel(rule: Rule) {
  const { text, blink, heartbeat, errorCounter } = rule
  const { bg, fg } = resolveColors(rule)
  if (!style) {
    style = document.createElement('style')
    style.textContent = `@keyframes cursor-flag-blink { 0%,100%{visibility:visible} 50%{visibility:hidden} } @keyframes cursor-flag-heartbeat { 0%,100%{transform:scale(1)} 14%{transform:scale(1.15)} 28%{transform:scale(1)} 42%{transform:scale(1.1)} 56%{transform:scale(1)} }`
    document.documentElement.appendChild(style)
  }

  const wrapper = document.createElement('div')
  Object.assign(wrapper.style, {
    position: 'fixed',
    pointerEvents: 'none',
    zIndex: '2147483647',
    display: 'none',
  })

  if (errorCounter) {
    errorCounterEl = createErrorCounter()
    wrapper.appendChild(errorCounterEl)
    updateErrorCounter()
  }

  const el = document.createElement('div')
  const span = document.createElement('span')
  span.style.display = 'inline-block'
  span.textContent = text
  const animations: string[] = []
  if (blink) animations.push('cursor-flag-blink 0.6s step-end infinite')
  if (heartbeat) animations.push('cursor-flag-heartbeat 1.7s ease-in-out infinite')
  if (animations.length) span.style.animation = animations.join(', ')
  el.appendChild(span)
  Object.assign(el.style, {
    background: toHsl(bg, 0.9),
    color: toHsl(fg),
    padding: '4px 8px',
    borderRadius: '4px',
    fontSize: '13px',
    fontWeight: 'bold',
    whiteSpace: 'nowrap',
    fontFamily: 'sans-serif',
  })
  wrapper.appendChild(el)
  document.documentElement.appendChild(wrapper)
  return wrapper
}

const LABEL_OFFSET = 28
const TRAIL_COUNT = 5
const TRAIL_SPACING_FRAMES = 5
let trailEls: HTMLDivElement[] = []
let trailHistory: { x: number; y: number }[] = []
let trailFrame = 0
const mouse = { x: 0, y: 0 }

function createTrail(rule: Rule) {
  if (!label) return
  for (let i = 0; i < TRAIL_COUNT; i++) {
    const ghost = label.cloneNode(true) as HTMLDivElement
    // Keep the counter's height so the ghost aligns with the label, but hide its stale counts.
    if (rule.errorCounter) (ghost.firstElementChild as HTMLElement).style.visibility = 'hidden'
    Object.assign(ghost.style, {
      display: 'none',
      left: '0',
      top: '0',
      zIndex: '2147483646',
      opacity: String(0.4 * (1 - i / TRAIL_COUNT)),
    })
    document.documentElement.appendChild(ghost)
    trailEls.push(ghost)
  }
}

function removeTrail() {
  cancelAnimationFrame(trailFrame)
  trailFrame = 0
  trailEls.forEach((el) => el.remove())
  trailEls = []
  trailHistory = []
}

function stepTrail() {
  trailHistory.unshift({ ...mouse })
  const maxLength = TRAIL_COUNT * TRAIL_SPACING_FRAMES + 1
  if (trailHistory.length > maxLength) trailHistory.length = maxLength

  const settled =
    trailHistory.length === maxLength && trailHistory.every((p) => p.x === mouse.x && p.y === mouse.y)
  trailEls.forEach((el, i) => {
    if (settled) {
      el.style.display = 'none'
      return
    }
    const p = trailHistory[Math.min((i + 1) * TRAIL_SPACING_FRAMES, trailHistory.length - 1)]
    el.style.display = 'block'
    el.style.transform = `translate(${p.x + LABEL_OFFSET}px, ${p.y + LABEL_OFFSET}px)`
  })
  trailFrame = settled ? 0 : requestAnimationFrame(stepTrail)
}

function onMouseMove(e: MouseEvent) {
  if (!label) return
  mouse.x = e.clientX
  mouse.y = e.clientY
  label.style.display = 'block'
  label.style.transform = `translate(${e.clientX + LABEL_OFFSET}px, ${e.clientY + LABEL_OFFSET}px)`
  label.style.left = '0'
  label.style.top = '0'
  if (trailEls.length && !trailFrame) trailFrame = requestAnimationFrame(stepTrail)
}

const PAGE_TEXT_DEBOUNCE_MS = 500
let observer: MutationObserver | null = null
let debounceTimer: number | undefined

function toRegex(source: string): RegExp | null {
  try {
    return new RegExp(source)
  } catch {
    return null
  }
}

function showLabel(rule: Rule) {
  removeLabel()
  label = createLabel(rule)
  if (rule.trail) createTrail(rule)
  document.addEventListener('mousemove', onMouseMove)
}

function removeLabel() {
  removeTrail()
  if (label) {
    label.remove()
    label = null
    errorCounterEl = null
    document.removeEventListener('mousemove', onMouseMove)
  }
}

function stopObserving() {
  observer?.disconnect()
  observer = null
  clearTimeout(debounceTimer)
}

function watchPageText(textRules: { rule: Rule; re: RegExp }[]) {
  const tryMatch = (): boolean => {
    const pageText = document.body?.innerText ?? ''
    const hit = textRules.find(({ re }) => re.test(pageText))
    if (!hit) return false
    stopObserving()
    showLabel(hit.rule)
    return true
  }

  if (tryMatch()) return true

  observer = new MutationObserver(() => {
    clearTimeout(debounceTimer)
    debounceTimer = window.setTimeout(tryMatch, PAGE_TEXT_DEBOUNCE_MS)
  })
  observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true })
  return false
}

function init() {
  chrome.storage.sync.get('rules', (result: { rules?: Rule[] }) => {
    const candidates = (result.rules ?? []).filter((r) => matchesUrl(r.pattern, location.href))
    if (!candidates.length) return

    const textRules = candidates
      .filter((r) => r.pageText)
      .map((rule) => ({ rule, re: toRegex(rule.pageText!) }))
      .filter((x): x is { rule: Rule; re: RegExp } => x.re !== null)
    const plainRule = candidates.find((r) => !r.pageText)

    if (textRules.length && watchPageText(textRules)) return
    if (plainRule) showLabel(plainRule)
  })
}

chrome.storage.onChanged.addListener(() => {
  stopObserving()
  removeLabel()
  if (style) {
    style.remove()
    style = null
  }
  init()
})

init()
