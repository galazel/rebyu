/*
 * The years a report can be pulled for.
 *
 * Offering a fixed five years back invited empty reports: REBYU holds no
 * records before it went live, so "2022" could only ever produce a document
 * full of zeros. The list runs from the first year with records to the current
 * one instead, so every year offered can actually answer.
 */

/** The first year REBYU holds any records for. Nothing before this is offered. */
export const FIRST_YEAR_WITH_DATA = 2026

/** "1 January – 31 December 2026" from a pair of ISO days. */
export function periodLabel(from, to) {
  if (!from && !to) return "All time"
  const day = (iso) => {
    const date = new Date(`${iso}T00:00:00`)
    return Number.isNaN(date.getTime())
      ? iso
      : date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })
  }
  if (!from) return `Up to ${day(to)}`
  if (!to) return `${day(from)} onwards`
  const sameYear = from.slice(0, 4) === to.slice(0, 4)
  return `${sameYear ? day(from).replace(/ \d{4}$/, "") : day(from)} – ${day(to)}`
}

/**
 * The period list an export button takes: the view on screen, each year that
 * has records, newest first, then the whole record.
 *
 * `current` is the range the page is showing, so "Current view" exports exactly
 * what the reader is looking at.
 */
export function reportPeriodOptions({ from = undefined, to = undefined } = {}) {
  const thisYear = new Date().getFullYear()
  const first = Math.min(FIRST_YEAR_WITH_DATA, thisYear)
  const years = []
  for (let year = thisYear; year >= first; year -= 1) {
    years.push({
      value: String(year),
      label: String(year),
      reportLabel: periodLabel(`${year}-01-01`, `${year}-12-31`),
      from: `${year}-01-01`,
      to: `${year}-12-31`,
    })
  }
  return [
    { value: "current", label: "Current view", from, to, reportLabel: periodLabel(from, to) },
    ...years,
    { value: "all", label: "All time", from: undefined, to: undefined, reportLabel: "All time" },
  ]
}
