import type { Rule } from '@/types'
import { resolveColors, toHsl } from '@/color'
import { matchPatternToRegex, matchesUrl } from '@/match'

const searchInput = document.querySelector<HTMLInputElement>('#search')!
const rulesContainer = document.querySelector<HTMLDivElement>('#rules')!
const addButton = document.querySelector<HTMLButtonElement>('#add')!
const exportButton = document.querySelector<HTMLButtonElement>('#export')!
const importButton = document.querySelector<HTMLButtonElement>('#import')!

const emptyState = document.querySelector<HTMLDivElement>('#empty-state')!
const editorForm = document.querySelector<HTMLDivElement>('#editor-form')!
const patternInput = document.querySelector<HTMLInputElement>('#field-pattern')!
const textInput = document.querySelector<HTMLInputElement>('#field-text')!
const pageTextInput = document.querySelector<HTMLInputElement>('#field-page-text')!
const autoInput = document.querySelector<HTMLInputElement>('#field-auto')!
const autoSwatch = document.querySelector<HTMLSpanElement>('#auto-swatch')!
const colorInput = document.querySelector<HTMLInputElement>('#field-color')!
const blinkInput = document.querySelector<HTMLInputElement>('#field-blink')!
const heartbeatInput = document.querySelector<HTMLInputElement>('#field-heartbeat')!
const trailInput = document.querySelector<HTMLInputElement>('#field-trail')!
const errorCounterInput = document.querySelector<HTMLInputElement>('#field-error-counter')!
const deleteButton = document.querySelector<HTMLButtonElement>('#delete-rule')!

let rules: Rule[] = []
let selectedIndex: number | null = null
let activeTabUrl: string | undefined

function suggestPatternFromUrl(url: string | undefined): string {
  if (!url) return ''
  try {
    const u = new URL(url)
    return `${u.protocol}//${u.host}/*`
  } catch {
    return ''
  }
}

function isValidRegex(source: string): boolean {
  try {
    new RegExp(source)
    return true
  } catch {
    return false
  }
}

function validateEditorInputs() {
  const patternVal = patternInput.value.trim()
  const patternOk = patternVal === '' || matchPatternToRegex(patternVal) !== null
  patternInput.classList.toggle('field-input--invalid', !patternOk)

  const pageTextVal = pageTextInput.value.trim()
  const pageTextOk = pageTextVal === '' || isValidRegex(pageTextVal)
  pageTextInput.classList.toggle('field-input--invalid', !pageTextOk)
}

function updateAutoSwatch(text: string) {
  const { bg } = resolveColors({ text })
  autoSwatch.style.background = toHsl(bg)
}

function save() {
  const validRules = rules.filter(
    (r) =>
      r.pattern &&
      r.text &&
      matchPatternToRegex(r.pattern) !== null &&
      (r.pageText === undefined || isValidRegex(r.pageText)),
  )
  chrome.storage.sync.set({ rules: validRules })
}

function findActiveRuleIndex(): number {
  if (!activeTabUrl) return -1
  return rules.findIndex((r) => r.pattern && matchesUrl(r.pattern, activeTabUrl!))
}

function renderList() {
  const query = searchInput.value.trim().toLowerCase()
  const activeIndex = findActiveRuleIndex()
  rulesContainer.innerHTML = ''

  rules.forEach((rule, index) => {
    if (query) {
      const hay = `${rule.text} ${rule.pattern} ${rule.pageText ?? ''}`.toLowerCase()
      if (!hay.includes(query)) return
    }

    const item = document.createElement('div')
    item.className = 'rule-item'
    if (index === selectedIndex) item.classList.add('rule-item--selected')

    const dot = document.createElement('span')
    dot.className = 'rule-dot'
    dot.style.background = toHsl(resolveColors(rule).bg)

    const info = document.createElement('div')
    info.className = 'rule-info'

    const labelRow = document.createElement('div')
    labelRow.className = 'rule-label-row'

    const labelEl = document.createElement('span')
    labelEl.className = 'rule-label'
    labelEl.textContent = rule.text || '(No label)'
    labelRow.appendChild(labelEl)

    if (index === activeIndex) {
      const tag = document.createElement('span')
      tag.className = 'rule-active-tag'
      tag.textContent = 'Active'
      labelRow.appendChild(tag)
    }

    const patternEl = document.createElement('div')
    patternEl.className = 'rule-pattern'
    patternEl.textContent = rule.pattern || '(No pattern)'

    info.append(labelRow, patternEl)
    item.append(dot, info)

    item.addEventListener('click', () => {
      selectedIndex = index
      renderList()
      renderEditor()
    })

    rulesContainer.appendChild(item)
  })
}

function renderEditor() {
  if (selectedIndex === null || !rules[selectedIndex]) {
    emptyState.hidden = false
    editorForm.hidden = true
    return
  }

  emptyState.hidden = true
  editorForm.hidden = false

  const rule = rules[selectedIndex]
  patternInput.value = rule.pattern
  textInput.value = rule.text
  pageTextInput.value = rule.pageText ?? ''
  autoInput.checked = !rule.color
  colorInput.value = rule.color ?? '#888888'
  colorInput.disabled = !rule.color
  blinkInput.checked = rule.blink
  heartbeatInput.checked = rule.heartbeat
  trailInput.checked = rule.trail ?? false
  errorCounterInput.checked = rule.errorCounter

  updateAutoSwatch(rule.text)
  validateEditorInputs()
}

function updateSelectedRuleFromEditor() {
  if (selectedIndex === null || !rules[selectedIndex]) return

  rules[selectedIndex] = {
    pattern: patternInput.value.trim(),
    text: textInput.value.trim(),
    pageText: pageTextInput.value.trim() || undefined,
    color: autoInput.checked ? undefined : colorInput.value,
    blink: blinkInput.checked,
    heartbeat: heartbeatInput.checked,
    trail: trailInput.checked,
    errorCounter: errorCounterInput.checked,
  }

  updateAutoSwatch(rules[selectedIndex].text)
  validateEditorInputs()
  renderList()
  save()
}

searchInput.addEventListener('input', renderList)

patternInput.addEventListener('input', updateSelectedRuleFromEditor)
textInput.addEventListener('input', updateSelectedRuleFromEditor)
pageTextInput.addEventListener('input', updateSelectedRuleFromEditor)
autoInput.addEventListener('change', () => {
  colorInput.disabled = autoInput.checked
  updateSelectedRuleFromEditor()
})
colorInput.addEventListener('input', updateSelectedRuleFromEditor)
blinkInput.addEventListener('change', updateSelectedRuleFromEditor)
heartbeatInput.addEventListener('change', updateSelectedRuleFromEditor)
trailInput.addEventListener('change', updateSelectedRuleFromEditor)
errorCounterInput.addEventListener('change', updateSelectedRuleFromEditor)

deleteButton.addEventListener('click', () => {
  if (selectedIndex === null) return
  rules.splice(selectedIndex, 1)
  if (rules.length === 0) {
    selectedIndex = null
  } else if (selectedIndex >= rules.length) {
    selectedIndex = rules.length - 1
  }
  renderList()
  renderEditor()
  save()
})

addButton.addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  activeTabUrl = tab?.url
  const pattern = suggestPatternFromUrl(tab?.url)
  rules.push({
    pattern,
    text: '',
    blink: false,
    heartbeat: false,
    trail: false,
    errorCounter: false,
  })
  selectedIndex = rules.length - 1
  searchInput.value = ''
  renderList()
  renderEditor()
  if (pattern) {
    textInput.focus()
  } else {
    patternInput.focus()
  }
})

exportButton.addEventListener('click', () => {
  chrome.storage.sync.get('rules', (result: { rules?: Rule[] }) => {
    const blob = new Blob([JSON.stringify(result.rules ?? [], null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'cursor-flag-rules.json'
    a.click()
    URL.revokeObjectURL(a.href)
  })
})

importButton.addEventListener('click', () => {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = '.json'
  input.addEventListener('change', () => {
    const file = input.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      const imported: Rule[] = JSON.parse(reader.result as string)
      chrome.storage.sync.get('rules', (result: { rules?: Rule[] }) => {
        const merged = [...(result.rules ?? []), ...imported]
        chrome.storage.sync.set({ rules: merged }, () => {
          rules = merged
          if (selectedIndex === null && rules.length > 0) selectedIndex = 0
          renderList()
          renderEditor()
        })
      })
    }
    reader.readAsText(file)
  })
  input.click()
})

async function init() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  activeTabUrl = tab?.url

  chrome.storage.sync.get('rules', (result: { rules?: Rule[] }) => {
    rules = result.rules ?? []
    const activeIndex = findActiveRuleIndex()
    if (activeIndex !== -1) {
      selectedIndex = activeIndex
    } else if (rules.length > 0) {
      selectedIndex = 0
    } else {
      selectedIndex = null
    }
    renderList()
    renderEditor()
    const selectedEl = rulesContainer.querySelector('.rule-item--selected')
    selectedEl?.scrollIntoView({ block: 'nearest' })
  })
}

init()
