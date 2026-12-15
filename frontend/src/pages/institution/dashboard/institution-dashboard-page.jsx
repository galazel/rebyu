import { Table } from "@/components/ui/table"
import { useCallback, useMemo, useState } from "react"
import { ExportButton } from "@/components/commons/export-button.jsx"
import { Link, useOutletContext } from "react-router-dom"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import {
  BarChart3Icon,
  BookOpenCheckIcon,
  Building2,
  CheckCheck,
  ClipboardListIcon,
  GraduationCap,
  GraduationCapIcon,
  MailPlusIcon,
  TargetIcon,
  TrendingUp,
  UserCheck,
  UsersIcon,
} from "@/components/icons"

import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Progress } from "@/components/ui/progress"
import {
  InstitutionEmptyState,
  InstitutionErrorState,
  InstitutionLoadingSkeleton,
  InstitutionPageHeader,
  InstitutionStatusBadge,
  InstitutionVerifiedBadge,
  accessWindowStatus,
  formatDateTime,
} from "@/components/institution/institution-ui.jsx"
import { BentoTile } from "@/components/commons/bento.jsx"
import { DashboardBoard } from "@/components/commons/dashboard-board.jsx"
import { DashboardRearrangeControls } from "@/components/commons/dashboard-rearrange-controls.jsx"
import {
  INSTITUTION_DEFAULT,
  INSTITUTION_PRESET,
} from "@/components/commons/dashboard-tile-labels.js"
import {
  InstitutionMetricsSidebar,
  MobileInstitutionMetricsNav,
} from "@/components/institution/institution-metrics-sidebar.jsx"
import { useDashboardLayout } from "@/hooks/use-dashboard-layout.js"
import { getInstitutionDashboard } from "@/services/institutionDashboardService.js"
import {
  BarBreakdownChart,
  BeadedRadialGauge,
  RadialGauge,
  TrendLineChart,
  seriesColor,
  useChartTheme,
} from "@/components/charts/rebyu-charts.jsx"
import InstitutionDrilldownStatsCard from "@/components/institution/institution-drilldown-stats-card.jsx"
import { getDepartmentColor, getDepartmentAbbreviation } from "@/constants/departments.js"
import { DateRangeNavigator } from "@/components/commons/date-range-navigator.jsx"

const TREND_SERIES = [
  { key: "lessons", name: "Lessons completed" },
  { key: "attempts", name: "Graded attempts" },
  { key: "learners", name: "Active learners" },
]

const EMPTY_DASHBOARD = {
  range: null,
  summary: {},
  certifications: [],
  departments: [],
  enrollments: [],
  progressBuckets: [],
  trend: [],
  invitations: { pending: 0, recent: [] },
}

const RETIRED_TILES = new Set(["ent-completion-distribution"])

// This was the automatic grid used before the board had a purpose-built
// institution preset. Treat it as a migration target, not a user customisation:
// its one-row/two-row cards crop charts and make rearrange mode look uneven.
const LEGACY_INSTITUTION_DEFAULT = [
  ["ent-key-figures", 0, 0, 6, 1],
  ["ent-members", 0, 1, 3, 3],
  ["ent-group-completion", 3, 1, 3, 2],
  ["ent-progress", 0, 4, 3, 2],
  ["ent-activity-trend", 0, 6, 6, 2],
  ["ent-seats", 0, 8, 3, 1],
  ["ent-allocations", 3, 8, 3, 2],
  ["ent-invitations", 0, 10, 6, 2],
  ["ent-member-table", 0, 12, 6, 3],
]

function isLegacyInstitutionDefault(layout) {
  if (layout.length !== LEGACY_INSTITUTION_DEFAULT.length) return false
  const byId = new Map(layout.map((item) => [item.id ?? item.i, item]))
  return LEGACY_INSTITUTION_DEFAULT.every(([id, x, y, w, h]) => {
    const item = byId.get(id)
    return item?.x === x && item?.y === y && item?.w === w && item?.h === h
  })
}

function count(value) {
  return value == null ? "—" : Number(value).toLocaleString()
}

function percent(value, digits = 0) {
  return value == null ? "—" : `${Number(value).toFixed(digits)}%`
}

function isoDate(date) {
  if (!date) return null
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${date.getFullYear()}-${month}-${day}`
}

function bucketLabel(value, granularity) {
  if (!value) return ""
  const at = new Date(value)
  if (Number.isNaN(at.getTime())) return String(value)
  if (granularity === "hour") {
    return at.toLocaleTimeString("en-US", { hour: "numeric" })
  }
  if (granularity === "month") {
    return at.toLocaleDateString("en-US", { month: "short" })
  }
  return at.toLocaleDateString("en-US", { month: "short", day: "numeric" })
}

function DashboardCardHeader({
  icon: Icon,
  kicker,
  title,
  hint,
  chip,
  action,
  className = "",
}) {
  return (
    <div
      className={`flex items-start justify-between gap-2 border-b border-border/60 pb-2.5 mb-3 ${className}`}
    >
      <div className="flex items-center gap-2 min-w-0">
        {Icon ? (
          <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-emerald-500/15 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400">
            <Icon className="size-4" aria-hidden="true" />
          </span>
        ) : null}
        <div className="min-w-0">
          {kicker ? (
            <h3 className="text-[10px] font-bold uppercase leading-tight tracking-wider text-emerald-700 dark:text-emerald-400">
              {kicker}
            </h3>
          ) : null}
          <p className="truncate text-xs font-extrabold leading-snug text-foreground sm:text-sm">
            {title}
          </p>
          {hint ? (
            <p className="mt-0.5 truncate text-[11px] font-medium text-muted-foreground">
              {hint}
            </p>
          ) : null}
        </div>
      </div>
      {(chip || action) && (
        <div className="flex shrink-0 items-center gap-2">
          {chip}
          {action}
        </div>
      )}
    </div>
  )
}

function Figure({ icon: Icon, label, value, hint, alert = false }) {
  return (
    <div className="flex min-w-0 items-start gap-3">
      {Icon ? (
        <span
          className={`mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl ${
            alert ? "bg-rb-fox-wash text-rb-fox-lip" : "bg-muted text-muted-foreground"
          }`}
        >
          <Icon className="size-4" aria-hidden="true" />
        </span>
      ) : null}
      <div className="min-w-0">
        <dt className="truncate text-xs font-semibold text-muted-foreground">{label}</dt>
        <dd
          className={`mt-0.5 font-rb-display text-2xl font-extrabold leading-none tabular-nums ${
            alert ? "text-rb-fox-lip" : "text-foreground"
          }`}
        >
          {value}
        </dd>
        {hint ? (
          <p className="mt-1 truncate text-[11px] leading-4 text-muted-foreground">{hint}</p>
        ) : null}
      </div>
    </div>
  )
}

/** One learner invitation per email, with how many certifications it covers. */
function groupInvitations(recent = []) {
  const byEmail = new Map()
  for (const invitation of recent) {
    const email = invitation.email?.trim().toLowerCase()
    const key = email || `invitation:${invitation.invitationId}`
    const existing = byEmail.get(key)
    if (existing) existing.certificationCount += 1
    else byEmail.set(key, { ...invitation, certificationCount: 1 })
  }
  return [...byEmail.values()]
}

/**
 * The report's sections for one dashboard payload. Taking the payload rather
 * than reading component state is what lets a reader export a year other than
 * the one on screen: the same builder runs over whatever year was fetched.
 */
async function dashboardReportSections(source) {
  const dashboard = (await source) ?? EMPTY_DASHBOARD
  const summary = dashboard.summary ?? {}
  const certifications = dashboard.certifications ?? []
  const enrollments = dashboard.enrollments ?? []
  const invitations = dashboard.invitations ?? { pending: 0, recent: [] }
  const departmentRows = [...(dashboard.departments ?? [])].sort(
    (a, b) => (b.averageProgress ?? 0) - (a.averageProgress ?? 0)
  )
  const recentInvitations = groupInvitations(invitations.recent ?? [])
  const pendingInvitations = Number(invitations.pending ?? 0)

  return [
    {
      title: "Institution summary",
      columns: ["Measure", "Value", "Definition"],
      rows: [
        ["People with access", summary.learners, "Distinct learners with an active or completed certification enrollment"],
        ["Active learners in this period", summary.activeLearners, "Distinct learners who completed a lesson or graded assessment in the selected period"],
        ["Active certification enrollments", summary.enrollments, "A learner appears once for every active or completed certification enrollment"],
        ["Average completion (%)", summary.averageProgress, "Average progress across certification enrollments"],
        ["Completed enrollments", summary.completed, "Certification enrollments marked complete"],
        ["In-progress enrollments", summary.inProgress, "Active certification enrollments with progress"],
        ["Not-started enrollments", summary.notStarted, "Active certification enrollments with no progress"],
        ["Learners needing a check-in", summary.needingSupport, "Distinct learners at risk, inactive, or not started"],
        ["Graded attempts", summary.gradedAttempts, "Submitted assessments in the selected period"],
        ["Attempt pass rate (%)", summary.passRate, "Passed submitted assessments divided by all submitted assessments"],
        ["Attempt average score (%)", summary.averageScore, "Average score across submitted assessments"],
        ["Lessons completed", summary.lessonsCompleted, "Lessons completed in the selected period"],
        ["Licensed seats used", summary.seatsUsed, "Seats taken on active certifications: enrolled learners plus seats held by pending invitations"],
        ["Seats held by pending invitations", pendingInvitations, "Certification invitations sent but not yet accepted; each holds one seat until accepted or expired"],
        ["Licensed seats available", summary.seatsTotal, "Active certification seats available to the institution"],
      ],
    },
    {
      title: "Certification capacity",
      columns: ["Certification", "Status", "Seats used (incl. pending invitations)", "Seats available", "Access starts", "Access ends", "Department seats assigned"],
      rows: certifications.map((cert) => [
        cert.title, cert.status, cert.seatsUsed, cert.totalSlots, cert.accessStartDate, cert.accessExpiryDate, cert.departmentSlots,
      ]),
    },
    {
      title: "Department performance",
      columns: ["Department", "Certification enrollments", "Average completion (%)", "Completed", "In progress", "Not started", "Lessons completed", "Graded attempts", "Attempt pass rate (%)", "Attempt average score (%)"],
      rows: departmentRows.map((department) => [
        department.name, department.enrolled, department.averageProgress, department.completed, department.inProgress,
        department.notStarted, department.lessonsCompleted, department.gradedAttempts, department.passRate, department.averageScore,
      ]),
    },
    {
      title: "Learner certification enrollments",
      columns: ["Learner", "Certification", "Department", "Enrollment status", "Completion (%)", "Lessons completed", "Graded attempts", "Attempt pass rate (%)", "Attempt average score (%)", "Last activity"],
      rows: enrollments.map((enrollment) => [
        enrollment.name, enrollment.certificationTitle, enrollment.departmentName ?? "Not in a department", enrollment.status,
        enrollment.progress, enrollment.lessonsCompleted, enrollment.gradedAttempts, enrollment.passRate, enrollment.averageScore,
        enrollment.lastActivityAt ?? "Never",
      ]),
    },
    {
      title: "Activity over time",
      columns: ["Period", "Active learners", "Graded attempts", "Lessons completed"],
      rows: (dashboard.trend ?? []).map((point) => [point.bucket, point.activeLearners, point.gradedAttempts, point.lessonsCompleted]),
    },
    {
      title: "Recent learner invitations (grouped by learner)",
      columns: ["Email", "Certification invitations", "Latest invitation status", "Latest invitation sent"],
      rows: recentInvitations.map((invitation) => [
        invitation.email, invitation.certificationCount, invitation.status, invitation.sentAt,
      ]),
    },
  ]
}

/** How many past calendar years a report can be pulled for. */
const REPORT_YEARS = 5

/** "1 January 2026" from an ISO day. */
function longDay(iso) {
  const date = new Date(`${iso}T00:00:00`)
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })
}

/**
 * The period a report covers, written out: "1 January – 31 December 2026", with
 * the year said once when both ends share it.
 */
function periodLabel(from, to) {
  if (!from && !to) return "All time"
  if (!from) return `Up to ${longDay(to)}`
  if (!to) return `${longDay(from)} onwards`
  const sameYear = from.slice(0, 4) === to.slice(0, 4)
  const start = sameYear ? longDay(from).replace(/ \d{4}$/, "") : longDay(from)
  return `${start} – ${longDay(to)}`
}

export default function InstitutionDashboardPage() {
  const { institution, institutionLoading, institutionError, refetchInstitution } =
    useOutletContext()
  const layout = useDashboardLayout("institution", INSTITUTION_PRESET)
  const queryClient = useQueryClient()


  const [range, setRange] = useState(() => {
    const now = new Date()
    return {
      mode: "yearly",
      from: new Date(now.getFullYear(), 0, 1),
      to: new Date(now.getFullYear(), 11, 31),
    }
  })
  const handleRangeChange = useCallback((next) => setRange(next), [])
  const from = isoDate(range?.from)
  const to = isoDate(range?.to)

  // The periods a report can be pulled for: the view on screen, each of the last
  // few years, and the whole record.
  const reportPeriods = useMemo(() => {
    const thisYear = new Date().getFullYear()
    const years = Array.from({ length: REPORT_YEARS }, (_, i) => thisYear - i)
    return [
      { value: "current", label: "Current view", from, to },
      ...years.map((year) => ({
        value: String(year),
        label: String(year),
        from: `${year}-01-01`,
        to: `${year}-12-31`,
      })),
      { value: "all", label: "All time", from: undefined, to: undefined },
    ]
  }, [from, to])

  // A report for a period other than the one on screen fetches that period
  // instead, and the result is cached so a second download is instant.
  const fetchDashboardFor = useCallback(
    (period) =>
      queryClient.fetchQuery({
        queryKey: ["institution-dashboard", institution?.institutionId, period.from ?? null, period.to ?? null],
        queryFn: () => getInstitutionDashboard({ from: period.from, to: period.to }),
        staleTime: 60_000,
      }),
    [queryClient, institution?.institutionId]
  )

  const dashboardQuery = useQuery({
    queryKey: ["institution-dashboard", institution?.institutionId, from, to],
    queryFn: () => getInstitutionDashboard({ from, to }),
    enabled: institution?.institutionId != null,
    placeholderData: (previous) => previous,
    retry: 1,
  })

  const dashboard = dashboardQuery.data ?? EMPTY_DASHBOARD
  const {
    summary = {},
    certifications = [],
    departments = [],
    enrollments = [],
    invitations = { pending: 0, recent: [] },
  } = dashboard

  // A saved board can still reference a tile that was retired. Keep every valid
  // placement so rearrange mode mirrors the visible board; only discard the old tile.
  const institutionLayout = useMemo(
    () => layout.tileLayout.filter((item) => !RETIRED_TILES.has(item.id ?? item.i)),
    [layout.tileLayout]
  )
  const hasRetiredTile = layout.tileLayout.some((item) => RETIRED_TILES.has(item.id ?? item.i))
  const usesLegacyInstitutionDefault = isLegacyInstitutionDefault(layout.tileLayout)

  const chartTheme = useChartTheme()

  const trendData = useMemo(
    () =>
      (dashboard.trend ?? []).map((point) => ({
        label: bucketLabel(point.bucket, dashboard.range?.granularity),
        attempts: point.gradedAttempts,
        lessons: point.lessonsCompleted,
        learners: point.activeLearners,
      })),
    [dashboard.trend, dashboard.range]
  )

  const trendTotals = useMemo(
    () => ({
      lessons: trendData.reduce((sum, point) => sum + Number(point.lessons ?? 0), 0),
      attempts: trendData.reduce((sum, point) => sum + Number(point.attempts ?? 0), 0),
      learners: summary.activeLearners ?? 0,
    }),
    [trendData, summary.activeLearners]
  )

  const activeCertifications = useMemo(
    () =>
      certifications.filter((cert) =>
        ["active", "expiring_soon"].includes(accessWindowStatus(cert).status)
      ),
    [certifications]
  )

  const departmentRows = useMemo(
    () => [...departments].sort((a, b) => (b.averageProgress ?? 0) - (a.averageProgress ?? 0)),
    [departments]
  )

  const recentInvitations = useMemo(() => {
    const byEmail = new Map()
    for (const invitation of invitations.recent ?? []) {
      const email = invitation.email?.trim().toLowerCase()
      const key = email || `invitation:${invitation.invitationId}`
      const existing = byEmail.get(key)
      if (existing) {
        existing.certificationCount += 1
      } else {
        byEmail.set(key, { ...invitation, certificationCount: 1 })
      }
    }
    return [...byEmail.values()]
  }, [invitations.recent])

  const pendingCertificationInvitations = Number(invitations.pending ?? 0)

  const tiles = useMemo(() => {
    const seatsTotal = summary.seatsTotal ?? 0
    const seatsUsed = summary.seatsUsed ?? 0

    return [
      {
        id: "ent-members",
        col: 3,
        row: 3,
        x: 0,
        y: 0,
        element: (
          <BentoTile tone="plain" col={3} row={3}>
            <InstitutionDrilldownStatsCard
              certifications={certifications}
              departments={departments}
              enrollments={enrollments}
              summary={summary}
            />
          </BentoTile>
        ),
      },
      {
        id: "ent-seats",
        col: 3,
        row: 1,
        x: 3,
        y: 0,
        element: (
          <BentoTile
            tone="plain"
            col={3}
            row={1}
            className="relative overflow-hidden border border-teal-500/35 bg-cover bg-center shadow-xs text-white"
            style={{ backgroundImage: "url('/images/cards/learner-capacity-card-bg.jpg')" }}
          >
            <div className="absolute inset-0 bg-gradient-to-r from-black/60 via-black/30 to-transparent pointer-events-none" />

            <div className="relative z-10 flex h-full flex-col justify-between">
              <div className="flex items-start justify-between gap-2 border-b border-white/20 pb-2 mb-2">
                <div className="min-w-0">
                  <h3 className="text-[10px] font-bold uppercase leading-tight tracking-wider text-teal-200 drop-shadow-xs">
                    Capacity & Licensing
                  </h3>
                  <p className="truncate text-xs font-extrabold leading-snug text-white sm:text-sm font-rb-display drop-shadow-xs">
                    Learner Slots & Capacity
                  </p>
                </div>
              </div>

              <div className="flex items-end justify-between gap-2 pt-1">
                <div className="min-w-0 max-w-[62%]">
                  <div className="font-rb-display text-2xl font-black leading-none tracking-tight tabular-nums text-white sm:text-3xl drop-shadow-md">
                    {`${seatsUsed} / ${seatsTotal}`}
                  </div>
                  <div className="mt-1.5 truncate text-[11px] font-semibold text-emerald-100 drop-shadow-xs">
                    {seatsTotal > 0
                      ? `${Math.round((seatsUsed / seatsTotal) * 100)}% capacity utilized`
                      : "No slots allocated"}
                  </div>
                </div>

                {seatsTotal > 0 ? (
                  <div className="size-[72px] shrink-0 rounded-full bg-slate-900/60 p-1 backdrop-blur-md border border-white/25 shadow-md ring-1 ring-white/10">
                    <RadialGauge
                      value={(seatsUsed / seatsTotal) * 100}
                      label="filled"
                      height={64}
                      color="#2dd4bf"
                      trackColor="rgba(255, 255, 255, 0.22)"
                      valueInk="#ffffff"
                      labelColor="#e2e8f0"
                    />
                  </div>
                ) : null}
              </div>
            </div>
          </BentoTile>
        ),
      },
      {
        id: "ent-progress",
        col: 3,
        row: 2,
        x: 3,
        y: 1,
        element: (
          <BentoTile tone="plain" col={3} row={2}>
            <div className="flex h-full flex-col justify-between gap-3">
              <DashboardCardHeader
                icon={TargetIcon}
                kicker="Academic Performance"
                title="Institutional Average Progress"
                hint="Average completion across active certification enrollments."
              />

              <div className="my-auto grid grid-cols-1 items-center gap-4 sm:grid-cols-12 py-1">
                <div className="sm:col-span-5 flex items-center justify-center pl-4 min-w-0">
                  <BeadedRadialGauge
                    value={Number(summary.averageProgress) || 0}
                    label="Overall Completion"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2 sm:col-span-7">
                  <div className="rounded-lg border border-border/70 bg-muted/30 p-2.5">
                    <div className="flex items-center justify-between gap-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    <span>Attempt Pass Rate</span>
                      <CheckCheck className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                    </div>
                    <div className="mt-1.5 font-rb-display text-lg font-bold tabular-nums text-foreground">
                      {percent(summary.passRate)}
                    </div>
                  </div>

                  <div className="rounded-lg border border-border/70 bg-muted/30 p-2.5">
                    <div className="flex items-center justify-between gap-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    <span>Attempt Avg Score</span>
                      <TargetIcon className="size-3.5 text-amber-600 dark:text-amber-400" />
                    </div>
                    <div className="mt-1.5 font-rb-display text-lg font-bold tabular-nums text-foreground">
                      {percent(summary.averageScore)}
                    </div>
                  </div>

                  <div className="rounded-lg border border-border/70 bg-muted/30 p-2.5">
                    <div className="flex items-center justify-between gap-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      <span>Attempts</span>
                      <ClipboardListIcon className="size-3.5 text-sky-600 dark:text-sky-400" />
                    </div>
                    <div className="mt-1.5 font-rb-display text-lg font-bold tabular-nums text-foreground">
                      {count(summary.gradedAttempts)}
                    </div>
                  </div>

                  <div className="rounded-lg border border-border/70 bg-muted/30 p-2.5">
                    <div className="flex items-center justify-between gap-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      <span>Lessons Done</span>
                      <BookOpenCheckIcon className="size-3.5 text-violet-600 dark:text-violet-400" />
                    </div>
                    <div className="mt-1.5 font-rb-display text-lg font-bold tabular-nums text-foreground">
                      {count(summary.lessonsCompleted)}
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/40 pt-2 text-[11px] text-muted-foreground">
                <div className="flex items-center gap-3">
                  <span className="flex items-center gap-1.5">
                    <span className="size-2 rounded-full bg-emerald-600 dark:bg-emerald-400" />
                    <span>Completed: <strong className="text-foreground">{count(summary.completed)}</strong></span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="size-2 rounded-full bg-amber-500" />
                    <span>In Progress: <strong className="text-foreground">{count(summary.inProgress)}</strong></span>
                  </span>
                </div>
                {summary.needingSupport > 0 ? (
                  <span className="flex items-center gap-1.5">
                    <span className="size-2 rounded-full bg-slate-400" />
                    <span>Need check-in: <strong className="text-foreground">{count(summary.needingSupport)}</strong></span>
                  </span>
                ) : null}
              </div>
            </div>
          </BentoTile>
        ),
      },
      {
        id: "ent-key-figures",
        col: 6,
        row: 1,
        x: 0,
        y: 3,
        element: (
          <BentoTile col={6} row={1}>
            <DashboardCardHeader
              icon={BarChart3Icon}
              kicker="Executive Summary"
              title="Institutional Activity at a Glance"
              hint="Learning activity across the whole institution, over the selected period."
            />
            <dl className="grid flex-1 grid-cols-2 items-center gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-5">
              <Figure
                icon={BookOpenCheckIcon}
                label="Lessons completed"
                value={count(summary.lessonsCompleted)}
              />
              <Figure
                icon={ClipboardListIcon}
                label="Graded attempts"
                value={count(summary.gradedAttempts)}
                hint={`${percent(summary.passRate)} pass rate`}
              />
              <Figure
                icon={UserCheck}
                label="Average score"
                value={percent(summary.averageScore)}
                hint="Weighted by attempts"
              />
              <Figure
                icon={GraduationCapIcon}
                label="Active certifications"
                value={count(activeCertifications.length)}
              />
              <Figure
                icon={BarChart3Icon}
                label="Needing support"
                value={count(summary.needingSupport)}
                hint="At risk, inactive, or not started"
                alert={summary.needingSupport > 0}
              />
            </dl>
          </BentoTile>
        ),
      },
      {
        id: "ent-group-completion",
        col: 3,
        row: 2,
        x: 3,
        y: 4,
        element: (
          <BentoTile col={3} row={2}>
            <DashboardCardHeader
              icon={Building2}
              kicker="Department Benchmark"
              title="Enrollment Progress by Department"
              hint="Average completion across each department's certification enrollments"
            />
            <BarBreakdownChart
              data={departmentRows.map((row) => ({
                group: row.name,
                completion: Number(row.averageProgress ?? 0),
              }))}
              categoryKey="group"
              valueKey="completion"
              unit="%"
              target={60}
              height={168}
              categoryWidth={96}
            />
          </BentoTile>
        ),
      },
      {
        id: "ent-activity-trend",
        col: 6,
        row: 2,
        x: 0,
        y: 6,
        element: (
          <BentoTile col={6} row={2}>
            <DashboardCardHeader
              icon={TrendingUp}
              kicker="Activity Over Time"
              title="Lessons, Attempts & Active Learners"
              hint="Work done inside the selected period, on certifications this institution licenses."
            />
            <TrendLineChart
              data={trendData}
              xKey="label"
              domain={["auto", "auto"]}
              dot={trendData.length <= 14}
              height={200}
              showLegend={false}
              series={TREND_SERIES}
            />
            <dl className="mt-2 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-border/40 pt-2.5">
              {TREND_SERIES.map((entry, index) => (
                <div key={entry.key} className="flex items-center gap-2">
                  <span
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: seriesColor(chartTheme, index) }}
                    aria-hidden="true"
                  />
                  <dt className="text-xs font-semibold text-muted-foreground">{entry.name}</dt>
                  <dd className="font-rb-display text-sm font-bold tabular-nums text-foreground">
                    {count(trendTotals[entry.key])}
                  </dd>
                </div>
              ))}
              <p className="ml-auto text-[11px] text-muted-foreground">
                Totals for the selected period
              </p>
            </dl>
          </BentoTile>
        ),
      },
      {
        id: "ent-member-table",
        col: 6,
        row: 3,
        x: 0,
        y: 8,
        element: (
          <BentoTile col={6} row={3} className="!p-0">
            <div className="flex min-h-0 flex-1 flex-col p-5 sm:p-6">
              <DashboardCardHeader
                icon={Building2}
                kicker="Department Analytics"
                title="Performance by Department"
                hint="Certification enrollment metrics by department, ranked by average completion."
                chip={
                  departmentRows.length > 0 ? (
                    <Badge
                      variant="secondary"
                      className="border-emerald-500/20 bg-emerald-500/10 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                    >
                      {departmentRows.length}{" "}
                      {departmentRows.length === 1 ? "department" : "departments"}
                    </Badge>
                  ) : null
                }
              />

              {departmentRows.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-8 text-center text-sm text-muted-foreground">
                  <Building2 className="mb-2 size-8 text-muted-foreground/40" />
                  <p>No departments yet.</p>
                  <div className="mt-3">
                    <Button asChild size="sm" variant="outline">
                      {activeCertifications.length > 0 ? (
                        <Link to="/institution/certifications">Manage departments</Link>
                      ) : certifications.length > 0 ? (
                        <Link to="/institution/invoices">Pay invoice to add departments</Link>
                      ) : (
                        <Link to="/institution/partnership">Request partnership</Link>
                      )}
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="min-h-0 flex-1 overflow-auto">
                  <Table className="w-full text-sm" style={{ minWidth: 680 }}>
                    <colgroup>
                      <col style={{ width: "22%" }} />
                      <col style={{ width: "10%" }} />
                      <col style={{ width: "18%" }} />
                      <col style={{ width: "10%" }} />
                      <col style={{ width: "10%" }} />
                      <col style={{ width: "10%" }} />
                      <col style={{ width: "10%" }} />
                      <col style={{ width: "10%" }} />
                    </colgroup>
                    <thead className="sticky top-0 bg-background z-10">
                      <tr className="border-b border-transparent text-xs font-semibold text-muted-foreground">
                        <th className="py-2.5 pl-2 pr-3 text-left">Department</th>
                        <th className="py-2.5 px-2 text-center">Enrollments</th>
                        <th className="py-2.5 px-3 text-left">Avg Progress</th>
                        <th className="py-2.5 px-2 text-center">Completed</th>
                        <th className="py-2.5 px-2 text-center">In Progress</th>
                        <th className="py-2.5 px-2 text-center">Lessons</th>
                        <th className="py-2.5 px-2 text-center">Attempts</th>
                        <th className="py-2.5 px-2 text-center">Avg Score</th>
                      </tr>
                    </thead>
                    <tbody>
                      {departmentRows.map((row) => (
                        <tr
                          key={row.departmentId ?? "unassigned"}
                          className="border-b border-border/40 hover:bg-muted/40 transition-colors duration-150"
                        >
                          <td className="py-2.5 pl-2 pr-3">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span
                                className="grid size-6 shrink-0 place-items-center rounded-md border-2 bg-transparent text-[9.5px] font-black tabular-nums transition-transform hover:scale-105"
                                style={{
                                  borderColor: getDepartmentColor(row.name),
                                  color: getDepartmentColor(row.name),
                                }}
                              >
                                {getDepartmentAbbreviation(row.name)}
                              </span>
                              <span className="truncate font-bold text-foreground text-xs" title={row.name}>
                                {row.name}
                              </span>
                            </div>
                          </td>

                          <td className="py-2.5 px-2 text-center">
                            <div className="flex justify-center">
                              <span className="inline-flex items-center gap-1 rounded-full border border-border/40 bg-muted/30 px-2 py-0.5 text-xs font-semibold tabular-nums">
                                <UsersIcon className="size-3 text-muted-foreground" />
                                {row.enrolled}
                              </span>
                            </div>
                          </td>

                          <td className="py-2.5 px-3">
                            <div className="flex items-center gap-2 max-w-[130px]">
                              <Progress
                                value={Number(row.averageProgress ?? 0)}
                                aria-label={`${row.name} avg progress`}
                                className="h-2 flex-1 rounded-full bg-muted/60 [&>[data-slot=progress-indicator]]:rounded-full"
                              />
                              <span className="shrink-0 tabular-nums text-xs font-bold text-foreground w-8 text-right">
                                {percent(row.averageProgress)}
                              </span>
                            </div>
                          </td>

                          <td className="py-2.5 px-2 text-center tabular-nums text-xs">
                            <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                              {count(row.completed)}
                            </span>
                          </td>

                          <td className="py-2.5 px-2 text-center tabular-nums text-xs">
                            <span className={`font-semibold ${row.inProgress > 0 ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground"}`}>
                              {count(row.inProgress)}
                            </span>
                          </td>

                          <td className="py-2.5 px-2 text-center tabular-nums text-xs text-muted-foreground">
                            {count(row.lessonsCompleted)}
                          </td>

                          <td className="py-2.5 px-2 text-center tabular-nums text-xs text-muted-foreground">
                            {count(row.gradedAttempts)}
                          </td>

                          <td className="py-2.5 px-2 text-center tabular-nums text-xs font-semibold text-foreground">
                            {percent(row.averageScore)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                </div>
              )}
            </div>
          </BentoTile>
        ),
      },
      {
        id: "ent-invitations",
        col: 3,
        row: 2,
        x: 0,
        y: 11,
        element: (
          <BentoTile col={3} row={2} className="!p-0">
            <div className="flex min-h-0 flex-1 flex-col p-5 sm:p-6">
              <DashboardCardHeader
                icon={MailPlusIcon}
                kicker="Onboarding & Access"
                title="Recent Learner Invitations"
                hint="Latest certification invitations, grouped by learner."
                chip={
                  pendingCertificationInvitations > 0 ? (
                    <Badge
                      variant="secondary"
                      className="gap-1 border-emerald-500/20 bg-emerald-500/10 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                    >
                      <MailPlusIcon className="size-3" aria-hidden="true" />
                      {pendingCertificationInvitations} pending certification invitation{pendingCertificationInvitations === 1 ? "" : "s"}
                    </Badge>
                  ) : null
                }
              />

              {recentInvitations.length === 0 ? (
                <div className="text-sm text-muted-foreground">
                  No invitations sent yet.
                  <div className="mt-3">
                    <Button asChild size="sm" variant="outline" >
                      <Link to="/institution/certifications">Invite a learner</Link>
                    </Button>
                  </div>
                </div>
              ) : (
                <ul className="-mr-2 min-h-0 flex-1 divide-y-2 divide-border overflow-y-auto pr-2">
                  {recentInvitations.map((invitation) => (
                    <li
                      key={invitation.invitationId}
                      className="flex items-center justify-between gap-3 py-3 text-sm first:pt-0"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-bold">{invitation.email}</p>
                        <p className="text-xs text-muted-foreground">
                          Sent {formatDateTime(invitation.sentAt)}
                          {invitation.certificationCount > 1
                            ? ` · ${invitation.certificationCount} certifications`
                            : ""}
                        </p>
                      </div>
                      <InstitutionStatusBadge status={invitation.status} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </BentoTile>
        ),
      },
      {
        id: "ent-allocations",
        col: 3,
        row: 2,
        x: 3,
        y: 11,
        element: (
          <BentoTile col={3} row={2} className="!p-0">
            <div className="flex min-h-0 flex-1 flex-col p-5 sm:p-6">
              <DashboardCardHeader
                icon={GraduationCap}
                kicker="Certification Inventory"
                title="Program Slot Allocations"
                hint="Seats taken per certification your institution has access to."
                chip={
                  activeCertifications.length > 0 ? (
                    <Badge
                      variant="secondary"
                      className="border-emerald-500/20 bg-emerald-500/10 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                    >
                      {activeCertifications.length} active
                    </Badge>
                  ) : null
                }
              />

              {certifications.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No certification allocations yet. Submit a partnership request to get started.
                </p>
              ) : (
                <div className="-mr-2 min-h-0 flex-1 space-y-4 overflow-y-auto pr-2">
                  {certifications.map((cert) => {
                    const used = cert.seatsUsed ?? 0
                    const total = cert.totalSlots ?? 0
                    const pct = total > 0 ? (used / total) * 100 : 0

                    return (
                      <div key={cert.institutionCertId} className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-sm">
                          <span className="truncate font-bold">{cert.title}</span>
                          <span className="shrink-0 text-muted-foreground">
                            {used} / {total} slots
                          </span>
                        </div>
                        <Progress value={pct} aria-label="Slot usage" />
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </BentoTile>
        ),
      },
    ]
  }, [
    chartTheme,
    summary,
    certifications,
    departments,
    enrollments,
    activeCertifications,
    departmentRows,
    trendData,
    trendTotals,
    invitations,
    recentInvitations,
    pendingCertificationInvitations,
  ])

  if (institutionLoading || (institution && dashboardQuery.isLoading)) {
    return <InstitutionLoadingSkeleton />
  }

  if (institutionError) {
    return (
      <InstitutionErrorState
        title="Unable to load your institution"
        onRetry={refetchInstitution}
      />
    )
  }

  if (!institution) {
    return (
      <InstitutionEmptyState
        title="No institution found"
        description="Once your institution is registered with REBYU, its dashboard will appear here."
      />
    )
  }

  const dashboardActions = (
    <>
      <InstitutionVerifiedBadge verified={institution.isVerified} />
      <ExportButton
        filename="rebyu-institution-dashboard"
        report="Institution Performance Report"
        organization={institution.institutionName}
        organizationNote={institution.isVerified ? "Verified institution" : "Verification pending"}
        subtitle="Enrollment, progress and assessment results across all assigned certifications"
        details={(period) => [
          ["Institution", institution.institutionName],
          ["Period covered", periodLabel(period ? period.from : from, period ? period.to : to)],
        ]}
        disabled={dashboardQuery.isLoading || dashboardQuery.isError}
        periods={reportPeriods}
        sections={(period) =>
          dashboardReportSections(
            period && period.value !== "current" ? fetchDashboardFor(period) : dashboard
          )
        }
      />
    </>
  )

  return (
    <div className="space-y-6 -mt-6 sm:-mt-8 pt-2">
      <InstitutionPageHeader
        title={institution.institutionName}
        subtitle="How your members are progressing across their assigned certifications."
      />

      {dashboardQuery.isError ? (
        <InstitutionErrorState onRetry={dashboardQuery.refetch} />
      ) : (
        <>
          <div className="relative z-30 !mt-0 flex flex-wrap items-center justify-between gap-4 mb-2.5">
            <div className="w-full md:w-[calc(50%-10px)]">
              <DateRangeNavigator className="w-full" onRangeChange={handleRangeChange} />
            </div>

            <div className="ml-auto flex flex-wrap items-center gap-2 sm:gap-3">
              {dashboardQuery.isFetching ? (
                <span className="text-xs font-semibold text-muted-foreground" role="status">
                  Updating…
                </span>
              ) : null}
              {dashboardActions}
              <DashboardRearrangeControls
                rearranging={layout.rearranging}
                onStart={layout.startRearranging}
                onFinish={layout.finishRearranging}
                onCancel={layout.cancelRearranging}
                onReset={layout.resetLayout}
              />
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)] xl:grid-cols-[280px_minmax(0,1fr)] items-start">
            <InstitutionMetricsSidebar
              rearranging={layout.rearranging}
              onStartRearranging={layout.startRearranging}
              onFinishRearranging={layout.finishRearranging}
            />

            <div className="min-w-0 space-y-6">
              <MobileInstitutionMetricsNav />

              <DashboardBoard
                tiles={tiles}
                layout={hasRetiredTile || usesLegacyInstitutionDefault ? INSTITUTION_PRESET : institutionLayout}
                preset={INSTITUTION_PRESET}
                defaultOrder={INSTITUTION_DEFAULT.order}
                defaultCols={INSTITUTION_DEFAULT.cols}
                editing={layout.rearranging}
                onLayoutChange={layout.handleLayoutChange}
              />
            </div>
          </div>
        </>
      )}
    </div>
  )
}
