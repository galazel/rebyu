/*
 * The formal, printable version of an export.
 *
 * Every export in REBYU is already a list of blocks ({ title, columns, rows }).
 * This renders those same blocks as an official document -- letterhead, report
 * details, numbered sections, and a certification block to sign -- and hands it
 * to the browser's print dialog, where "Save as PDF" produces the file.
 *
 * Printing rather than writing a PDF by hand is deliberate: the page is real
 * HTML, so a long table flows across pages with its header repeated, and the
 * document keeps the same typography as the rest of REBYU. Nothing is fetched
 * while it prints: the letterhead mark is inline SVG, so the document can never
 * open with a missing logo.
 */

/** The REBYU mark, drawn rather than loaded, for the letterhead. */
const BRAND_MARK = `<svg class="rb-logo" viewBox="0 0 40 40" aria-hidden="true">
  <rect x="1.5" y="3" width="37" height="30" rx="4" fill="#8a5a33"/>
  <rect x="5" y="6.5" width="30" height="23" rx="2" fill="#2f4a3c"/>
  <text x="20" y="19" text-anchor="middle" dominant-baseline="central" fill="#f4f1e8"
        font-size="18" font-family="Georgia, serif">r</text>
  <rect x="7" y="33" width="26" height="3.2" rx="1.6" fill="#b07a4a"/>
  <rect x="23" y="31.4" width="7" height="2" rx="1" fill="#f4f1e8"/>
</svg>`

const PAPER = { a4: "A4", letter: "Letter" }

function pad(n) {
  return String(n).padStart(2, "0")
}

/** "15 December 2026" -- long form, for the letterhead and the signature lines. */
function longDate(date) {
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })
}

function stamp(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(
    date.getMinutes()
  )}`
}

/**
 * A short reference the document can be cited by, stable within a minute:
 * REBYU-INS-20261215-1420-7C3A. It is derived from the report name and the
 * moment of printing, so two copies of the same report read the same.
 */
export function referenceNumber(report, date = new Date(), prefix = "INS") {
  const day = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`
  const time = `${pad(date.getHours())}${pad(date.getMinutes())}`
  let hash = 0
  const seed = `${report}|${day}${time}`
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0
  }
  return `REBYU-${prefix}-${day}-${time}-${hash.toString(16).toUpperCase().slice(0, 4).padStart(4, "0")}`
}

function escapeHtml(value) {
  if (value == null) return ""
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}

/** Right-align a column when every value in it reads as a number or a percentage. */
function numericColumns(block) {
  const count = block.columns?.length ?? 0
  const numeric = new Array(count).fill(true)
  let seen = new Array(count).fill(false)
  for (const row of block.rows ?? []) {
    for (let i = 0; i < count; i += 1) {
      const cell = row[i]
      if (cell == null || cell === "") continue
      seen[i] = true
      if (!/^-?\d[\d,]*(\.\d+)?%?$/.test(String(cell).trim())) numeric[i] = false
    }
  }
  return numeric.map((isNumeric, i) => isNumeric && seen[i])
}

/**
 * Share of the page width each column gets.
 *
 * The table is laid out `fixed`, so without this every column would be equally
 * wide -- a "Definition" column squeezed to the same width as "Value". Widths
 * come from how much text a column actually carries: the longest word in the
 * header (it has to fit without breaking mid-word) and the typical cell, with
 * long prose capped so one wordy column cannot starve the rest.
 */
function columnWidths(columns, rows, numeric) {
  const weights = columns.map((column, i) => {
    const headerWord = Math.max(...String(column ?? "").split(/\s+/).map((word) => word.length), 4)
    const lengths = rows.map((row) => String(row[i] ?? "").length).sort((a, b) => a - b)
    // The 80th percentile, so one unusually long value does not set the width.
    const typical = lengths.length ? lengths[Math.floor(lengths.length * 0.8)] : 0

    // The longest header word is a floor: it has to fit on one line or the
    // header breaks mid-word and runs into its neighbour. The 1.6 covers the
    // cell padding and the fact that a serif capital is wider than the average
    // character these lengths are counted in.
    const headerNeed = headerWord * 1.6 + 3
    // Prose is capped: a column of long sentences wraps happily, and letting it
    // bid for width would starve the short-headed columns beside it.
    const dataNeed = Math.min(typical, numeric[i] ? 10 : 24)

    return Math.max(headerNeed, dataNeed, numeric[i] ? 5 : 8)
  })
  const total = weights.reduce((sum, weight) => sum + weight, 0) || 1
  return weights.map((weight) => `${((weight / total) * 100).toFixed(2)}%`)
}

function renderTable(block) {
  const columns = block.columns ?? []
  const rows = block.rows ?? []
  const numeric = numericColumns(block)
  const widths = columnWidths(columns, rows, numeric)
  const cols = columns.length
    ? `<colgroup>${widths.map((width) => `<col style="width:${width}">`).join("")}</colgroup>`
    : ""
  // Wide tables get a tighter type size so they still fit the page width.
  const density = columns.length >= 10 ? "rb-dense" : columns.length >= 7 ? "rb-snug" : ""

  const head = columns.length
    ? `<thead><tr>${columns
        .map((column, i) => `<th class="${numeric[i] ? "rb-num" : ""}">${escapeHtml(column)}</th>`)
        .join("")}</tr></thead>`
    : ""

  const body = rows.length
    ? rows
        .map(
          (row) =>
            `<tr>${columns
              .map((_, i) => `<td class="${numeric[i] ? "rb-num" : ""}">${escapeHtml(row[i])}</td>`)
              .join("")}</tr>`
        )
        .join("")
    : `<tr><td class="rb-empty" colspan="${Math.max(1, columns.length)}">No records for this section.</td></tr>`

  return `<table class="rb-table ${density}">${cols}${head}<tbody>${body}</tbody></table>`
}

function renderSection(block, index) {
  const count = (block.rows ?? []).length
  return `
    <section class="rb-section">
      <h2 class="rb-h2">
        <span class="rb-h2-text">${index}. ${escapeHtml(block.title ?? "Section")}</span>
        <span class="rb-h2-count">${count} ${count === 1 ? "record" : "records"}</span>
      </h2>
      ${renderTable(block)}
    </section>`
}

function renderDetails(rows) {
  return rows
    .filter((row) => row && row[1] != null && row[1] !== "")
    .map(
      ([label, value]) =>
        `<div class="rb-detail"><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`
    )
    .join("")
}

/**
 * The document title, which is also the filename the print dialog suggests.
 *
 * "Save as PDF" offers the page title, so a vague one lands in the reader's
 * downloads as another "Report.pdf". This names the organization, the report
 * and the period it covers, and ends in the date it was produced, so two
 * reports pulled on different days sit side by side instead of overwriting one
 * another. Characters a file system will not take are dropped.
 */
export function documentTitle({ report, organization, period, now = new Date() }) {
  const parts = ["REBYU", organization, report, period]
    .map((part) => String(part ?? "").trim())
    .filter(Boolean)
  // A period that is already a year stands alone; a date range is too long for
  // a filename, so it is reduced to the year or years it spans.
  parts.push(`${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`)
  return parts
    .join(" - ")
    // Windows refuses \ / : * ? " < > | ; the rest is tidied so the name reads
    // as one line without doubled or trailing separators.
    .replace(/[\\/:*?"<>|]/g, " ")
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\s+/g, " ")
    .replace(/(\s-\s)+$/, "")
    .trim()
    .slice(0, 180)
}

/** The "Period covered" line an export's About block carries, if any. */
function periodCoveredOf(blocks) {
  const about = (blocks ?? [])[0]
  if (!about?.title?.toLowerCase().includes("about")) return ""
  const row = (about.rows ?? []).find(
      ([label]) => String(label).trim().toLowerCase().startsWith("period"))
  return row ? String(row[1] ?? "") : ""
}

/** The years a period line spans, for a filename: "2026", or "2025-2026". */
function periodForName(value) {
  const years = String(value ?? "").match(/\b(19|20)\d{2}\b/g)
  if (!years || years.length === 0) return ""
  const first = years[0]
  const last = years[years.length - 1]
  return first === last ? first : `${first}-${last}`
}

/**
 * The whole document. `blocks` are the export's sections, the first of which is
 * the "About this export" block -- it becomes the report-details panel rather
 * than a numbered section.
 */
export function buildReportHtml({
  blocks = [],
  report = "Report",
  organization = "",
  organizationNote = "",
  subtitle = "",
  reference = "",
  paper = "a4",
  now = new Date(),
} = {}) {
  const [about, ...sections] = blocks
  const aboutRows = about?.title?.toLowerCase().includes("about") ? about.rows ?? [] : []
  const body = (aboutRows.length ? sections : blocks).filter(Boolean)

  // "Report" and "Exported at" are already the title block and the Generated row.
  const periodCovered = periodCoveredOf(blocks)

  const skip = new Set(["report", "exported at"])
  const detailRows = [
    ...aboutRows.filter(([label]) => !skip.has(String(label).trim().toLowerCase())),
    ["Generated", stamp(now)],
    ["Reference", reference],
  ]

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escapeHtml(documentTitle({ report, organization, period: periodForName(periodCovered), now }))}</title>
<style>
  @page { size: ${PAPER[paper] ?? PAPER.a4} portrait; margin: 16mm 13mm 14mm; }

  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body {
    font-family: Georgia, "Times New Roman", Times, serif;
    font-size: 10pt;
    line-height: 1.5;
    color: #000;
    background: #fff;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }

  /* ---- Letterhead ------------------------------------------------------ */
  .rb-letterhead {
    display: flex; align-items: flex-end; justify-content: space-between; gap: 18px;
    padding-bottom: 6px; border-bottom: 1.5px solid #000;
  }
  .rb-brand { display: flex; align-items: center; gap: 10px; }
  .rb-logo { width: 30px; height: 30px; flex: 0 0 30px; }
  .rb-wordmark { font-size: 16pt; font-weight: 700; letter-spacing: 0.5px; line-height: 1.1; }
  .rb-tagline { font-size: 8pt; color: #333; font-style: italic; margin-top: 1px; }
  .rb-meta { text-align: right; font-size: 8.5pt; color: #333; line-height: 1.5; }
  .rb-meta strong { display: block; color: #000; font-weight: 700; }

  /* ---- Title block ----------------------------------------------------- */
  .rb-titleblock { margin-top: 18px; text-align: center; }
  .rb-org { font-size: 14pt; font-weight: 700; }
  .rb-org-note { font-size: 9pt; color: #333; font-style: italic; margin-top: 1px; }
  .rb-report { margin-top: 12px; font-size: 12pt; font-weight: 700; letter-spacing: 0.4px; text-transform: uppercase; }
  .rb-subtitle { margin-top: 3px; font-size: 9.5pt; color: #333; font-style: italic; }

  /* ---- Report particulars ---------------------------------------------- */
  .rb-details {
    margin: 16px 0 0; padding: 0; border-top: 0.75px solid #999; border-bottom: 0.75px solid #999;
    display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 28px;
  }
  .rb-detail { display: flex; gap: 8px; font-size: 9pt; align-items: baseline; padding: 2.5px 0; }
  .rb-detail dt { flex: 0 0 38%; margin: 0; color: #333; }
  .rb-detail dd { margin: 0; flex: 1; font-weight: 700; word-break: break-word; }

  /* ---- Sections -------------------------------------------------------- */
  .rb-section { margin-top: 20px; break-inside: auto; }
  .rb-h2 {
    display: flex; align-items: baseline; justify-content: space-between; gap: 12px;
    margin: 0 0 5px; font-size: 10.5pt; font-weight: 700;
    break-after: avoid; page-break-after: avoid;
  }
  .rb-h2-text { flex: 1; }
  .rb-h2-count { font-size: 8.5pt; font-weight: 400; color: #555; font-style: italic; white-space: nowrap; }

  /* ---- Tables ---------------------------------------------------------- */
  .rb-table { width: 100%; border-collapse: collapse; font-size: 9pt; table-layout: fixed; }
  .rb-table.rb-snug { font-size: 8pt; }
  .rb-table.rb-dense { font-size: 7pt; line-height: 1.3; }
  .rb-table.rb-dense th, .rb-table.rb-dense td { padding-right: 5px; }
  .rb-table thead { display: table-header-group; }
  .rb-table tr { break-inside: avoid; page-break-inside: avoid; }
  .rb-table th {
    text-align: left; font-weight: 700; vertical-align: bottom;
    padding: 3px 6px 3px 0; border-top: 1px solid #000; border-bottom: 1px solid #000;
    overflow-wrap: break-word; hyphens: none;
  }
  .rb-table td {
    padding: 3px 6px 3px 0; border-bottom: 0.5px solid #bbb; vertical-align: top;
    overflow-wrap: anywhere; hyphens: auto;
  }
  .rb-table th:last-child, .rb-table td:last-child { padding-right: 0; }
  .rb-table tbody tr:last-child td { border-bottom: 1px solid #000; }
  .rb-table th.rb-num, .rb-table td.rb-num { text-align: right; }
  .rb-table td.rb-num { font-variant-numeric: tabular-nums; }
  .rb-table .rb-empty {
    text-align: left; color: #555; font-style: italic; padding: 6px 0; border-bottom: 1px solid #000;
  }

  /* ---- Closing note ---------------------------------------------------- */
  .rb-certify { margin-top: 24px; break-inside: avoid; page-break-inside: avoid; }
  .rb-certify-head { font-size: 10pt; font-weight: 700; margin-bottom: 4px; }
  .rb-certify-text { font-size: 9pt; color: #222; margin: 0; text-align: justify; }

  /* ---- Footer ---------------------------------------------------------- */
  .rb-footer {
    margin-top: 20px; padding-top: 5px; border-top: 0.75px solid #999;
    font-size: 8pt; color: #555; display: flex; justify-content: space-between; gap: 16px;
  }
  .rb-footer span { white-space: nowrap; }
  .rb-footer .rb-footer-note { white-space: normal; font-style: italic; }

  @media screen {
    body { background: #d9d9d9; padding: 26px 0; }
    .rb-page {
      width: 210mm; min-height: 297mm; margin: 0 auto; padding: 16mm 13mm 14mm;
      background: #fff; box-shadow: 0 1px 10px rgba(0,0,0,0.25);
    }
  }
</style>
</head>
<body>
<div class="rb-page">

  <header class="rb-letterhead">
    <div class="rb-brand">
      ${BRAND_MARK}
      <div>
        <div class="rb-wordmark">REBYU</div>
        <div class="rb-tagline">Certification Review &amp; Learning Platform</div>
      </div>
    </div>
    <div class="rb-meta">
      <strong>${escapeHtml(reference)}</strong>
      ${escapeHtml(longDate(now))}
    </div>
  </header>

  <div class="rb-titleblock">
    ${organization ? `<div class="rb-org">${escapeHtml(organization)}</div>` : ""}
    ${organizationNote ? `<div class="rb-org-note">${escapeHtml(organizationNote)}</div>` : ""}
    <div class="rb-report">${escapeHtml(report)}</div>
    ${subtitle ? `<div class="rb-subtitle">${escapeHtml(subtitle)}</div>` : ""}
  </div>

  <dl class="rb-details">${renderDetails(detailRows)}</dl>

  ${body.map((block, i) => renderSection(block, i + 1)).join("")}

  <div class="rb-certify">
    <div class="rb-certify-head">Validity of this report</div>
    <p class="rb-certify-text">
      This report was generated by the REBYU platform from the records held for
      ${escapeHtml(organization || "this institution")} as at ${escapeHtml(stamp(now))}, and reflects
      those records at that date and time. Figures may change as learners continue to study and sit
      assessments. Quote reference ${escapeHtml(reference)} when this report is cited.
    </p>
  </div>

  <footer class="rb-footer">
    <span>${escapeHtml(reference)}</span>
    <span class="rb-footer-note">System-generated report — no signature required.</span>
    <span>rebyu.online</span>
  </footer>

</div>
</body>
</html>`
}

/**
 * Opens the print dialog on a built document, where the reader chooses
 * "Save as PDF". The document is printed from a hidden same-origin frame so the
 * dashboard behind it is untouched, and the frame is cleaned up afterwards.
 */
export function printReportHtml(html, { onDone, filename } = {}) {
  return new Promise((resolve, reject) => {
    const frame = document.createElement("iframe")
    frame.setAttribute("aria-hidden", "true")
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;"
    document.body.appendChild(frame)

    /* "Save as PDF" names the file after the TOP-LEVEL page, not the frame
       being printed -- so every report arrived as REBYU.pdf, whatever the
       frame's own title said. The tab is renamed for as long as the dialog is
       open and put back afterwards. The frame keeps its own title, which is
       what the running header along the top of each page shows. */
    const tabTitle = document.title
    if (filename) {
      document.title = filename
    }

    let settled = false
    const finish = (error) => {
      if (settled) return
      settled = true
      document.title = tabTitle
      // Chrome fires afterprint as the dialog closes; the frame must outlive the
      // dialog itself, so it is removed a moment later.
      setTimeout(() => frame.remove(), 1000)
      onDone?.()
      if (error) reject(error)
      else resolve(true)
    }

    frame.onload = () => {
      const win = frame.contentWindow
      if (!win) {
        finish(new Error("The report could not be opened for printing."))
        return
      }
      win.addEventListener("afterprint", () => finish(), { once: true })
      // Wait for the letterhead image, so it is never missing from the page.
      const ready = win.document.fonts?.ready ?? Promise.resolve()
      Promise.race([ready, new Promise((r) => setTimeout(r, 1500))])
        .then(() => {
          const images = Array.from(win.document.images ?? [])
          return Promise.race([
            Promise.all(
              images.map((image) =>
                image.complete
                  ? Promise.resolve()
                  : new Promise((r) => {
                      image.addEventListener("load", r, { once: true })
                      image.addEventListener("error", r, { once: true })
                    })
              )
            ),
            new Promise((r) => setTimeout(r, 2500)),
          ])
        })
        .then(() => {
          win.focus()
          win.print()
          // Safari and some Chrome builds never fire afterprint: release anyway.
          setTimeout(() => finish(), 60_000)
        })
        .catch((error) => finish(error))
    }

    frame.srcdoc = html
  })
}

/** Build and print in one step. */
export async function downloadPdfReport(options) {
  const now = options?.now ?? new Date()
  const reference = options?.reference ?? referenceNumber(options?.report ?? "Report", now, options?.refPrefix)
  const html = buildReportHtml({ ...options, now, reference })
  // The same name the document carries, so the saved file matches the report.
  const filename = documentTitle({
    report: options?.report,
    organization: options?.organization,
    period: periodForName(periodCoveredOf(options?.blocks)),
    now,
  })
  await printReportHtml(html, { filename })
  return reference
}
