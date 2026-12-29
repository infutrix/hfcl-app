/**
 * QA dashboard choices kept in localStorage per tester, so they survive a
 * logout and login on the same machine (logout only removes the token).
 */

export type TestMode = "AI" | "MANUAL"

export type AppliedFilter = {
  attribute1_value?: string
  attribute2_value?: string
}

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Storage full or blocked: the choice just isn't remembered.
  }
}

const modeKey = (userId: number) => `hfcl.qa.mode.${userId}`
const otdrKey = (userId: number) => `hfcl.qa.otdr.${userId}`
const filterKey = (userId: number, sessionId: number) => `hfcl.qa.filter.${userId}.${sessionId}`

export function readTestMode(userId: number): TestMode {
  return read<TestMode>(modeKey(userId)) === "MANUAL" ? "MANUAL" : "AI"
}

export function writeTestMode(userId: number, mode: TestMode) {
  write(modeKey(userId), mode)
}

/** The OTDR device id the tester picked last, as the Select's string value. */
export function readLastOtdr(userId: number): string | null {
  return read<string>(otdrKey(userId))
}

export function writeLastOtdr(userId: number, otdrId: string) {
  write(otdrKey(userId), otdrId)
}

/** Last filter the tester applied in this testing session (one session per batch). */
export function readAppliedFilter(userId: number, sessionId: number): AppliedFilter | null {
  const value = read<AppliedFilter>(filterKey(userId, sessionId))
  return value && typeof value === "object" ? value : null
}

export function writeAppliedFilter(userId: number, sessionId: number, filter: AppliedFilter) {
  write(filterKey(userId, sessionId), filter)
}
