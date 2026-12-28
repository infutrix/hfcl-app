/**
 * Loss-reading checks against a cable profile's attenuation limits. Mirrors the main server's
 * wavelength-range.util.ts: a reading is in range when min <= value <= max, and a missing limit
 * does not constrain that side.
 */

export type ReadingStatus = "in_range" | "out_of_range" | "no_limit" | "not_tested"

type Limit = { min: number | null; max: number | null }

type WavelengthConfigLike = { wavelength: number; min_attenuation: string; max_attenuation: string }
type ReadingLike = { wavelength_nm: string; measured_value: string }

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null
  const text = String(value).trim()
  if (!text) return null
  const n = Number(text)
  return Number.isFinite(n) ? n : null
}

/** Limits keyed by wavelength in nm. */
export function buildLimits(configs: WavelengthConfigLike[] | undefined): Map<number, Limit> {
  const limits = new Map<number, Limit>()
  for (const c of configs ?? []) {
    limits.set(c.wavelength, { min: toNumber(c.min_attenuation), max: toNumber(c.max_attenuation) })
  }
  return limits
}

export function readingStatus(reading: ReadingLike, limits: Map<number, Limit>): ReadingStatus {
  const value = toNumber(reading.measured_value)
  if (value === null) return "not_tested"
  const limit = limits.get(parseInt(reading.wavelength_nm))
  if (!limit || (limit.min === null && limit.max === null)) return "no_limit"
  const aboveMin = limit.min === null || value >= limit.min
  const belowMax = limit.max === null || value <= limit.max
  return aboveMin && belowMax ? "in_range" : "out_of_range"
}

/**
 * True when every wavelength the profile tests has a reading on this fiber and all of them are in
 * range: the fiber has passed and must not be tested again.
 */
export function isFiberPassed(readings: ReadingLike[] | undefined, limits: Map<number, Limit>): boolean {
  if (limits.size === 0) return false
  const inRange = new Set<number>()
  for (const r of readings ?? []) {
    const status = readingStatus(r, limits)
    if (status === "out_of_range") return false
    if (status === "in_range") inRange.add(parseInt(r.wavelength_nm))
  }
  return [...limits.keys()].every((nm) => inRange.has(nm))
}
