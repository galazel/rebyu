import { useEffect, useRef } from "react"
import { DashboardBoard } from "@/components/commons/dashboard-board.jsx"
import { DashboardRearrangeControls } from "@/components/commons/dashboard-rearrange-controls.jsx"
import { useDashboardLayout } from "@/hooks/use-dashboard-layout.js"
import { Link, useLocation } from "react-router-dom"
import {
  AlertCircle,
  AlertTriangle,
  Award,
  CheckCircle2,
  ChevronRight,
  Info,
  Layers,
  MegaphoneIcon,
  PinIcon,
  ShieldAlert,
  TargetIcon,
  UsersRound,
} from "@/components/icons"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  InstitutionEmptyState,
  InstitutionErrorState,
  InstitutionLoadingSkeleton,
  formatDate,
} from "@/components/institution/institution-ui.jsx"
import {
  LEARNER_STATUS,
  relativeDays,
  useDepartmentOverview,
  useMyDepartments,
} from "@/hooks/use-my-department.js"
import { cn } from "@/lib/utils"
import DepartmentHeadMetrics from "@/pages/institution/dashboard/department-head-metrics.jsx"
import { ExportButton, pct } from "@/components/commons/export-button.jsx"
import {
  ANNOUNCEMENT_COLUMNS,
  FORMER_LEARNER_COLUMNS,
  LEARNER_COLUMNS,
  PROGRAM_COLUMNS,
  SECTION_COLUMNS,
  announcementRow,
  formerLearnerRow,
  learnerRow,
  sectionRow,
} from "@/lib/department-export.js"
import { getDepartmentAnnouncements, getDepartmentPrograms } from "@/services/institutionService.js"

const SEVERITY = {
  critical: {
    icon: AlertCircle,
    card: "border-rose-500/30 bg-rose-500/5",
    badge: "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300",
    iconWrap: "bg-rose-500/15 text-rose-600 dark:text-rose-400",
    label: "Urgent",
  },
  warning: {
    icon: AlertTriangle,
    card: "border-amber-500/30 bg-amber-500/5",
    badge: "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300",
    iconWrap: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
    label: "Needs attention",
  },
  info: {
    icon: Info,
    card: "border-border/70 bg-card",
    badge: "border-border bg-muted/60 text-muted-foreground",
    iconWrap: "bg-primary/10 text-primary",
    label: "For your information",
  },
}

const WATCH_STATUSES = new Set(["at_risk", "dormant", "not_started"])

function percent(value) {
  return value == null ? "—" : `${Math.round(Number(value))}%`
}

function alertHref(alert) {
  if (alert.action === "roster") {
    return `/institution/departments?view=roster${alert.filter ? `&filter=${alert.filter}` : ""}`
  }
  if (alert.action === "sections") return "/institution/departments?view=programs"
  if (alert.action === "announcements") return "/institution/departments?view=announcements"
  return null
}

function KpiCard({ label, shortLabel, icon: Icon, iconClass, value, suffix, shortSuffix, children }) {
  return (
    <div className="flex flex-col justify-between space-y-1.5 rounded-xl border border-border/70 bg-card p-3 shadow-xs sm:space-y-2 sm:rounded-2xl sm:p-5">
      <div>
        <div className="flex items-center justify-between text-muted-foreground">
          <span className="text-[10px] font-semibold uppercase tracking-wider truncate sm:text-[11px]">
            {shortLabel ? (
              <>
                <span className="sm:hidden">{shortLabel}</span>
                <span className="hidden sm:inline">{label}</span>
              </>
            ) : (
              label
            )}
          </span>
          <Icon className={cn("size-3.5 shrink-0 sm:size-4", iconClass)} aria-hidden="true" />
        </div>
        <div className="mt-1 flex items-baseline gap-1 sm:gap-2">
          <span className="text-xl font-extrabold tabular-nums text-foreground sm:text-2xl xl:text-3xl">{value}</span>
          {suffix ? (
            <span className="text-[10px] font-medium text-muted-foreground truncate sm:text-xs">
              {shortSuffix ? (
                <>
                  <span className="sm:hidden">{shortSuffix}</span>
                  <span className="hidden sm:inline">{suffix}</span>
                </>
              ) : (
                suffix
              )}
            </span>
          ) : null}
        </div>
      </div>
      {children}
    </div>
  )
}

function Panel({ icon: Icon, iconClass, title, action, children }) {
  return (
    <section className="h-full space-y-3 sm:space-y-4 rounded-xl sm:rounded-2xl border border-border/70 bg-card p-3.5 sm:p-6 shadow-xs">
      <div className="flex items-center justify-between gap-3 border-b border-border/50 pb-2.5 sm:pb-3">
        <div className="flex items-center gap-2 min-w-0">
          <Icon className={cn("size-3.5 sm:size-4 shrink-0", iconClass)} aria-hidden="true" />
          <h2 className="truncate text-xs sm:text-sm lg:text-base font-bold text-foreground">{title}</h2>
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}

function PanelLink({ to, children }) {
  return (
    <Button asChild variant="ghost" size="sm" className="h-7 gap-1 text-xs">
      <Link to={to}>
        <span>{children}</span>
        <ChevronRight className="size-3" aria-hidden="true" />
      </Link>
    </Button>
  )
}

function QuietState({ icon: Icon = CheckCircle2, title, children }) {
  return (
    <div className="space-y-1.5 rounded-xl border border-dashed border-border/70 bg-muted/15 p-6 text-center">
      <Icon className="mx-auto size-6 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
      <p className="text-xs font-semibold text-foreground">{title}</p>
      {children ? <p className="text-[11px] text-muted-foreground">{children}</p> : null}
    </div>
  )
}

/** The whole dashboard as CSV: the department, every learner, section, program and
    announcement, then the metrics for the period picked on the page. */
async function dashboardCsv(overview, metrics, metricBlocks = null) {
  const { totals, summary } = overview
  const [programs, announcements] = await Promise.all([
    getDepartmentPrograms(overview.departmentId).catch(() => []),
    getDepartmentAnnouncements(overview.departmentId).catch(() => overview.announcements),
  ])
  const sectionsByProgram = new Map()
  for (const section of overview.sections) {
    const key = section.programId ?? "none"
    sectionsByProgram.set(key, [...(sectionsByProgram.get(key) ?? []), section])
  }
  const programRow = (program) => {
    const list = sectionsByProgram.get(program.programId) ?? []
    const learners = list.reduce((sum, row) => sum + Number(row.learners ?? 0), 0)
    const progress = learners
      ? Math.round(list.reduce((sum, row) => sum + Number(row.averageProgress ?? 0) * Number(row.learners ?? 0), 0) / learners)
      : null
    const checkIns = list.reduce((sum, row) => sum + Number(row.atRisk ?? 0) + Number(row.dormant ?? 0), 0)
    return [
      program.programCode, program.programName, (program.certifications ?? []).map((c) => c.title).join(" / "),
      list.length, learners, progress, checkIns, program.createdAt ?? "",
    ]
  }

  return [
    {
      title: "Department overview (all-time roster and activity)",
      columns: ["Metric", "Value"],
      rows: [
        ["Figures as of", overview.generatedAt],
        ["Former learners", (overview.formerLearners ?? []).length],
        ["Learners", totals.learners],
        ["Learners with activity", totals.activeLearners],
        ["Review badges earned", totals.completed],
        ["On track", totals.onTrack],
        ["At risk", totals.atRisk],
        ["Gone quiet (14+ days)", totals.dormant],
        ["Not started", totals.notStarted],
        ["Not in a section", totals.unsectioned],
        ["Passed a mock exam", totals.mockExamPassed],
        ["Average completion (%)", pct(summary.averageProgress)],
        ["Graded pass rate (%)", summary.passRate],
        ["Average score (%)", summary.averageScore],
        ["Graded attempts", summary.gradedAttempts],
        ["Lessons finished", summary.lessonsCompleted],
        ["Department programs", totals.programs],
        ["Sections", totals.sections],
        ["Department co-authorities", totals.departmentHeads],
        ["Pending certification invitations", totals.pendingInvitations],
        ["Active seats used (incl. pending invitations)", totals.seatsUsed],
        ["Active seats available", totals.seatsTotal],
      ],
    },
    {
      title: "Certifications and seats",
      columns: ["Certification", "Seats used (incl. pending invitations)", "Seats total", "Status", "Access from", "Access until", "Days left"],
      rows: overview.certifications.map((c) => [
        c.title, c.usedSlots, c.totalSlots, c.status, c.accessStartDate, c.accessExpiryDate, c.daysRemaining,
      ]),
    },
    {
      title: "Needs your attention",
      columns: ["Severity", "Category", "Title", "Detail", "As of"],
      rows: overview.alerts.map((a) => [a.severity, a.category, a.title, a.message, overview.generatedAt]),
    },
    {
      /* Who finished. A department head is asked for this by name, so it stands
         on its own rather than being filtered out of the roster below. */
      title: "Certification badges earned",
      columns: ["Learner", "Certification", "Program", "Section", "Completion (%)", "Average score (%)", "Lessons completed", "Graded attempts", "Badge earned on"],
      rows: overview.learners
        .filter((learner) => String(learner.status ?? "").toLowerCase() === "completed")
        .map((learner) => [
          learner.name, learner.certificationTitle, learner.programName, learner.sectionName,
          learner.averageProgress == null ? null : Math.round(Number(learner.averageProgress)),
          learner.averageScore, learner.lessonsCompleted, learner.gradedAttempts,
          learner.certificationCompletedAt ?? "Date not recorded",
        ]),
    },
    { title: "Learners", columns: LEARNER_COLUMNS, rows: overview.learners.map(learnerRow) },
    {
      title: "Former learners (removed from the department; figures as they stood when they left)",
      columns: FORMER_LEARNER_COLUMNS,
      rows: (overview.formerLearners ?? []).map(formerLearnerRow),
    },
    { title: "Programs", columns: PROGRAM_COLUMNS, rows: (Array.isArray(programs) ? programs : []).map(programRow) },
    { title: "Sections", columns: SECTION_COLUMNS, rows: overview.sections.map((row) => sectionRow({}, row)) },
    {
      title: "Announcements",
      columns: ANNOUNCEMENT_COLUMNS,
      rows: (Array.isArray(announcements) ? announcements : []).map(announcementRow),
    },
    ...(metricBlocks ?? (metrics ? metrics.blocks() : [])),
  ]
}

export default function DepartmentHeadOverviewPage() {
  const { departmentsQuery, departments, departmentId, selectDepartment } = useMyDepartments()
  const overviewQuery = useDepartmentOverview(departmentId)
  const overview = overviewQuery.data
  const { hash } = useLocation()
  const metricsExport = useRef(null)
  const layout = useDashboardLayout("department-head")
  const ready = Boolean(overview)
  // /institution/metrics lands here with #metrics; scroll to it once it has rendered.
  useEffect(() => {
    if (!ready || !hash) return
    document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: "smooth", block: "start" })
  }, [ready, hash])

  if (departmentsQuery.isLoading) return <InstitutionLoadingSkeleton />
  if (departmentsQuery.isError) {
    return <InstitutionErrorState title="Unable to load your department" onRetry={departmentsQuery.refetch} />
  }
  if (departments.length === 0) {
    return (
      <InstitutionEmptyState
        title="No active department yet"
        description="You are not heading an active department. Ask your institution administrator to assign you to one."
      />
    )
  }
  if (overviewQuery.isLoading || !overview) return <InstitutionLoadingSkeleton />
  if (overviewQuery.isError) {
    return <InstitutionErrorState title="Unable to load the department dashboard" onRetry={overviewQuery.refetch} />
  }

  const { totals, summary, certifications = [], alerts = [], sections = [], announcements = [] } = overview
  const seatPercent = totals.seatsTotal > 0 ? Math.min(100, Math.round((totals.seatsUsed / totals.seatsTotal) * 100)) : 0
  const progress = summary.averageProgress == null ? null : Math.round(Number(summary.averageProgress))
  const needsHelp = totals.atRisk + totals.dormant + totals.notStarted
  const watchlist = overview.learners.filter((learner) => WATCH_STATUSES.has(learner.status))
  const nextExpiry = certifications
    .filter((cert) => cert.accessExpiryDate)
    .sort((a, b) => String(a.accessExpiryDate).localeCompare(String(b.accessExpiryDate)))[0]

  const tiles = [
    { id: "dh-kpis", col: 6, row: 2, element: (
      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 xl:grid-cols-4">
        <KpiCard
          label="Learners"
          shortLabel="Learners"
          icon={UsersRound}
          iconClass="text-primary"
          value={totals.learners}
          suffix={`${totals.activeLearners} with activity`}
          shortSuffix={`${totals.activeLearners} active`}
        >
          {totals.seatsTotal > 0 ? (
            <div className="space-y-1 pt-0.5 sm:pt-1">
              <Progress value={seatPercent} className="h-1 sm:h-1.5" aria-label="Seats used" />
              <div className="flex items-center justify-between text-[10px] text-muted-foreground sm:text-[11px]">
                <span>
                  <span className="sm:hidden">{totals.seatsUsed}/{totals.seatsTotal} used</span>
                  <span className="hidden sm:inline">{totals.seatsUsed} of {totals.seatsTotal} seats used</span>
                </span>
                <span>{Math.max(0, totals.seatsTotal - totals.seatsUsed)} free</span>
              </div>
            </div>
          ) : (
            <p className="pt-0.5 text-[10px] text-muted-foreground sm:pt-1 sm:text-xs">No seat allocation yet</p>
          )}
        </KpiCard>

        <KpiCard
          label="Average completion"
          shortLabel="Completion"
          icon={TargetIcon}
          iconClass="text-emerald-600 dark:text-emerald-400"
          value={progress == null ? "—" : `${progress}%`}
        >
          <p className="pt-0.5 text-[10px] text-muted-foreground sm:pt-1 sm:text-xs leading-tight">
            <span className="sm:hidden">{totals.completed} badge{totals.completed === 1 ? "" : "s"} · {summary.lessonsCompleted} done</span>
            <span className="hidden sm:inline">
              Across the roster · {summary.lessonsCompleted} lesson{summary.lessonsCompleted === 1 ? "" : "s"} finished ·{" "}
              {totals.completed} earned the badge
            </span>
          </p>
        </KpiCard>

        <KpiCard
          label="Graded pass rate"
          shortLabel="Pass rate"
          icon={Award}
          iconClass="text-primary"
          value={percent(summary.passRate)}
          suffix={summary.averageScore == null ? null : `avg score ${summary.averageScore}%`}
          shortSuffix={summary.averageScore == null ? null : `avg ${summary.averageScore}%`}
        >
          <p className="pt-0.5 text-[10px] text-muted-foreground sm:pt-1 sm:text-xs leading-tight">
            <span className="sm:hidden">{summary.gradedAttempts} attempt{summary.gradedAttempts === 1 ? "" : "s"} · {totals.mockExamPassed} passed mock</span>
            <span className="hidden sm:inline">
              {summary.gradedAttempts} graded attempt{summary.gradedAttempts === 1 ? "" : "s"} ·{" "}
              {totals.mockExamPassed} passed a mock exam
            </span>
          </p>
        </KpiCard>

        <KpiCard
          label="Need a check-in"
          shortLabel="Check-ins"
          icon={ShieldAlert}
          iconClass={needsHelp > 0 ? "text-rose-600 dark:text-rose-400" : "text-muted-foreground"}
          value={needsHelp}
          suffix={`of ${totals.learners} learners`}
          shortSuffix={`of ${totals.learners}`}
        >
          <p className="pt-0.5 text-[10px] text-muted-foreground sm:pt-1 sm:text-xs leading-tight">
            <span className="sm:hidden">{totals.atRisk} risk · {totals.dormant} quiet · {totals.notStarted} new</span>
            <span className="hidden sm:inline">{totals.atRisk} at risk · {totals.dormant} quiet · {totals.notStarted} not started</span>
          </p>
        </KpiCard>
      </div>
    ) },
    { id: "dh-alerts", col: 6, row: 2, element: (
      <section className="space-y-2.5 sm:space-y-3" aria-labelledby="dept-alerts-heading">
        <div className="flex items-center gap-2">
          <h2 id="dept-alerts-heading" className="text-sm font-bold text-foreground sm:text-lg">
            Needs your attention
          </h2>
          <Badge variant="secondary" className="px-1.5 py-0 text-[10px] sm:px-2 sm:py-0.5 sm:text-xs font-bold">
            {alerts.length}
          </Badge>
        </div>

        {alerts.length === 0 ? (
          <QuietState title="Nothing needs your attention right now">
            Seats, access and learner activity are all within normal range.
          </QuietState>
        ) : (
          <div className="grid gap-2.5 sm:gap-3">
            {alerts.map((alert) => {
              const tone = SEVERITY[alert.severity] ?? SEVERITY.info
              const Icon = tone.icon
              const href = alertHref(alert)
              const Card = href ? Link : "div"
              return (
                <Card
                  key={alert.id}
                  {...(href ? { to: href } : {})}
                  className={cn(
                    "flex flex-col justify-between gap-2.5 rounded-xl border p-3 shadow-xs sm:flex-row sm:items-center sm:rounded-2xl sm:p-5",
                    href && "transition-colors hover:border-primary/40 hover:shadow-sm",
                    tone.card
                  )}
                >
                  <div className="flex min-w-0 items-start gap-2.5 sm:gap-3.5">
                    <div className={cn("mt-0.5 shrink-0 rounded-lg p-2 sm:rounded-xl sm:p-2.5", tone.iconWrap)}>
                      <Icon className="size-3.5 sm:size-4" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 space-y-0.5 sm:space-y-1">
                      <div className="flex items-center gap-1.5">
                        <Badge variant="outline" className={cn("px-1.5 py-0 text-[9px] sm:text-[10px] font-bold", tone.badge)}>
                          {tone.label}
                        </Badge>
                        <h3 className="truncate text-xs font-bold text-foreground sm:text-sm">{alert.title}</h3>
                      </div>
                      <p className="text-[11px] text-muted-foreground sm:text-xs leading-normal">{alert.message}</p>
                    </div>
                  </div>
                  {href ? <ChevronRight className="hidden sm:block size-4 shrink-0 text-muted-foreground" aria-hidden="true" /> : null}
                </Card>
              )
            })}
          </div>
        )}
      </section>
    ) },
    { id: "dh-watchlist", col: 3, row: 4, element: (
        <Panel
          icon={ShieldAlert}
          iconClass="text-rose-600 dark:text-rose-400"
          title="Learners to check in with"
        >
          {watchlist.length === 0 ? (
            <QuietState title="Every learner is on track">No one is at risk, quiet or yet to start.</QuietState>
          ) : (
            <ul className="space-y-1.5 sm:space-y-2">
              {watchlist.slice(0, 6).map((learner) => {
                const status = LEARNER_STATUS[learner.status]
                return (
                  <li key={learner.learnerId}>
                    <Link
                      to={`/institution/departments/${departmentId}/learners/${learner.learnerId}`}
                      className="flex items-center justify-between gap-2 rounded-lg sm:rounded-xl border border-border/60 bg-muted/20 p-2 sm:p-3 text-xs transition-colors hover:border-primary/40 hover:bg-muted/40"
                    >
                      <div className="min-w-0 space-y-0.5 sm:space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate font-semibold text-foreground text-xs">{learner.name}</span>
                          <Badge variant="outline" className={cn("px-1 py-0 text-[9px] sm:text-[10px]", status.className)}>
                            {status.label}
                          </Badge>
                        </div>
                        <p className="truncate text-[10px] sm:text-[11px] text-muted-foreground">
                          {learner.reason}
                          {learner.sectionName ? ` · ${learner.sectionName}` : " · No section"}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <span className="font-bold tabular-nums text-foreground text-xs sm:text-sm">{percent(learner.averageProgress)}</span>
                        <span className="block text-[9px] sm:text-[10px] text-muted-foreground">
                          {relativeDays(learner.daysInactive)}
                        </span>
                      </div>
                    </Link>
                  </li>
                )
              })}
              {watchlist.length > 6 ? (
                <li className="pt-1 text-center text-[10px] sm:text-[11px] text-muted-foreground">
                  +{watchlist.length - 6} more
                </li>
              ) : null}
            </ul>
          )}
        </Panel>
    ) },
    { id: "dh-sections", col: 3, row: 4, element: (
        <Panel
          icon={Layers}
          iconClass="text-primary"
          title="Sections"
        >
          {sections.length === 0 ? (
            <QuietState icon={Layers} title="No sections yet">
              Create sections under a program to group learners into classes.
            </QuietState>
          ) : (
            <ul className="max-h-[17rem] space-y-1 sm:space-y-1.5 overflow-y-auto pr-1">
              {sections.map((section) => {
                const sectionProgress =
                  section.averageProgress == null ? 0 : Math.round(Number(section.averageProgress))
                const flagged = section.atRisk + section.dormant
                const sectionHref =
                  section.programId != null
                    ? `/institution/departments/${departmentId}?programId=${section.programId}&tab=learners&section=${section.sectionId}`
                    : null
                const Row = sectionHref ? Link : "div"
                return (
                  <li key={section.sectionId}>
                    <Row
                      {...(sectionHref ? { to: sectionHref } : {})}
                      className={cn(
                        "flex items-center gap-2 rounded-lg sm:rounded-xl border border-border/60 bg-muted/20 px-2.5 py-1.5 sm:px-3 sm:py-2 text-xs",
                        sectionHref && "transition-colors hover:border-primary/40 hover:bg-muted/40"
                      )}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="truncate font-semibold text-foreground text-xs">{section.sectionName}</span>
                          {flagged > 0 ? (
                            <span className="shrink-0 rounded-full bg-rose-500/10 px-1.5 py-0.5 text-[9px] sm:text-[10px] font-semibold text-rose-700 dark:text-rose-300">
                              {flagged} check-in{flagged === 1 ? "" : "s"}
                            </span>
                          ) : null}
                          {section.pendingInvitations > 0 ? (
                            <span className="shrink-0 rounded-full bg-amber-500/10 px-1.5 py-0.5 text-[9px] sm:text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                              {section.pendingInvitations} invited
                            </span>
                          ) : null}
                        </div>
                        <p className="truncate text-[10px] sm:text-[11px] text-muted-foreground">{section.programName || "No program"}</p>
                      </div>
                      <div className="shrink-0 text-right">
                        <span className="font-bold tabular-nums text-foreground text-xs sm:text-sm">
                          {section.learners === 0 ? "—" : `${sectionProgress}%`}
                        </span>
                        <span className="block text-[9px] sm:text-[10px] text-muted-foreground">
                          {section.learners} learner{section.learners === 1 ? "" : "s"}
                        </span>
                      </div>
                    </Row>
                  </li>
                )
              })}
              {totals.unsectioned > 0 ? (
                <li className="pt-1 text-[10px] sm:text-[11px] text-muted-foreground">
                  {totals.unsectioned} learner{totals.unsectioned === 1 ? " is" : "s are"} not in any section.
                </li>
              ) : null}
            </ul>
          )}
        </Panel>
    ) },
    { id: "dh-metrics", col: 6, row: 8, element: (
      <section id="metrics" aria-labelledby="dept-metrics-heading" className="scroll-mt-24 space-y-4 border-t border-border/60 pt-6">
        <div>
          <h2 id="dept-metrics-heading" className="text-base font-bold text-foreground sm:text-lg">Metrics</h2>
          <p className="text-xs text-muted-foreground">
            Trends, period comparison, programmes, readiness and the hardest topics and assessments. Pick a date range to
            narrow every chart below.
          </p>
        </div>
        <DepartmentHeadMetrics embedded exportRef={metricsExport} />
      </section>
    ) },
    { id: "dh-announcements", col: 6, row: 3, element: (
      <Panel
        icon={MegaphoneIcon}
        iconClass="text-primary"
        title="Latest announcements"
        action={
          <PanelLink to="/institution/departments?view=announcements">
            {overview.announcementCount > announcements.length
              ? `All ${overview.announcementCount}`
              : "Post or manage"}
          </PanelLink>
        }
      >
        {announcements.length === 0 ? (
          <QuietState icon={MegaphoneIcon} title="No announcements posted">
            Announcements reach every learner in the department.
          </QuietState>
        ) : (
          <div className="grid gap-2.5 sm:gap-3 md:grid-cols-3">
            {announcements.map((item) => (
              <article
                key={item.departmentAnnouncementId}
                className="space-y-1 rounded-lg sm:rounded-xl border border-border/60 bg-muted/20 p-2.5 sm:p-3.5 text-xs"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <h3 className="truncate font-bold text-foreground text-xs sm:text-sm">{item.title}</h3>
                  {item.pinned ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[9px] sm:text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                      <PinIcon className="size-2.5" aria-hidden="true" />
                      Pinned
                    </span>
                  ) : null}
                </div>
                <p className="line-clamp-2 sm:line-clamp-3 text-[10px] sm:text-[11px] text-muted-foreground">{item.body}</p>
                <p className="pt-0.5 text-[9px] sm:text-[10px] text-muted-foreground/80">
                  {[item.createdByEmail, formatDate(item.createdAt)].filter(Boolean).join(" · ")}
                </p>
              </article>
            ))}
          </div>
        )}
      </Panel>
    ) },
  ]

  return (
    <div className="space-y-4 sm:space-y-6 animate-in fade-in-50 duration-200">
      <header className="flex flex-col justify-between gap-3 sm:gap-4 rounded-2xl sm:rounded-3xl border border-border/70 bg-card p-4 sm:p-6 lg:p-8 shadow-xs lg:flex-row lg:items-center">
        <div className="min-w-0 space-y-1.5 sm:space-y-2">
          <h1 className="text-xl sm:text-2xl lg:text-3xl font-bold tracking-tight text-foreground">{overview.departmentName}</h1>
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {certifications.map((cert) => (
              <span
                key={cert.institutionCertId}
                className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 sm:px-3 sm:py-1 text-[11px] sm:text-xs font-semibold text-primary"
              >
                <Award className="size-3 sm:size-3.5" aria-hidden="true" />
                {cert.title}
              </span>
            ))}
            {nextExpiry ? (
              <span className="text-[11px] sm:text-xs text-muted-foreground">
                Access until {formatDate(nextExpiry.accessExpiryDate)}
              </span>
            ) : null}
          </div>
          {overview.departmentDescription ? (
            <p className="max-w-2xl text-xs sm:text-sm text-muted-foreground line-clamp-2 sm:line-clamp-none">{overview.departmentDescription}</p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
        <DashboardRearrangeControls
          rearranging={layout.rearranging}
          onStart={layout.startRearranging}
          onFinish={layout.finishRearranging}
          onCancel={layout.cancelRearranging}
          onReset={layout.resetLayout}
        />
        <ExportButton
          filename="rebyu-department-dashboard"
          report="Department dashboard"
          subtitle="Learner progress, alerts and activity across the department"
          details={(chosen) => [
            ["Department", overview.departmentName],
            ["Metrics period", metricsExport.current?.labelFor?.(chosen)
              ?? metricsExport.current?.period ?? "All time"],
          ]}
          periods={metricsExport.current?.periods ?? []}
          sections={async (chosen) => {
            const metrics = metricsExport.current
            // The roster, sections and alerts describe the department now; only
            // the metrics panel can answer for a past year, so only it moves.
            const blocks = metrics?.sectionsFor ? await metrics.sectionsFor(chosen) : null
            return dashboardCsv(overview, metrics, blocks)
          }}
        />
        {departments.length > 1 ? (
          <Select value={String(departmentId)} onValueChange={(value) => selectDepartment(Number(value))}>
            <SelectTrigger className="w-full bg-background sm:w-[220px]" aria-label="Department">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {departments.map((group) => (
                <SelectItem key={group.departmentId} value={String(group.departmentId)}>
                  {group.departmentName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}
        </div>
      </header>

      <DashboardBoard
        tiles={tiles}
        layout={layout.tileLayout}
        editing={layout.rearranging}
        onLayoutChange={layout.handleLayoutChange}
      />
    </div>
  )
}
