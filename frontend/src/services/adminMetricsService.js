import { base } from "./base"

/* `to` is inclusive. Figures a window cannot honestly move -- head-counts, the
   catalog, live billing -- come back whole-platform whatever is asked for, and
   the response's `window` names which those are. */
export function getPlatformMetrics({ from, to } = {}) {
  const params = new URLSearchParams()
  if (from) params.set("from", from)
  if (to) params.set("to", to)
  const query = params.toString()
  return base(`admin/metrics${query ? `?${query}` : ""}`)
}

export function getUserPresence(period = "week") {
  return base(`admin/presence?period=${encodeURIComponent(period)}`)
}

export function sendPresenceHeartbeat() {
  return base("presence/heartbeat")
}
