export interface Rule {
  pattern: string
  text: string
  pageText?: string
  color?: string
  blink: boolean
  heartbeat: boolean
  trail?: boolean
  errorCounter: boolean
}
