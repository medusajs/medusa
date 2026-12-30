const UNITS = [
  ["d", 24 * 60 * 60],
  ["h", 60 * 60],
  ["m", 60],
  ["s", 1],
] as const

/**
 * A duration in its two largest units, such as `1h 5m`.
 */
export const formatWait = (ms: number) => {
  let seconds = Math.max(0, Math.round(ms / 1000))
  const parts: string[] = []
  for (const [unit, size] of UNITS) {
    const amount = Math.floor(seconds / size)
    seconds %= size
    if (amount) {
      parts.push(`${amount}${unit}`)
    } else if (parts.length) {
      break
    }
    if (parts.length === 2) {
      break
    }
  }
  return parts.join(" ") || "0s"
}
