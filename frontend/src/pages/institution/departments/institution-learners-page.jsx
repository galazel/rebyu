import { useMemo, useState } from "react"
import { Link, useOutletContext, useSearchParams } from "react-router-dom"
import { Search, UsersIcon } from "@/components/icons"

import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { TABLE_SURFACE } from "@/components/commons/data-table"
import { ExportButton, isoDay, pct } from "@/components/commons/export-button.jsx"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  InstitutionEmptyState,
  InstitutionErrorState,
  InstitutionLoadingSkeleton,
  InstitutionStatusBadge,
  formatDate,
} from "@/components/institution/institution-ui.jsx"
import {
  getLearnerDisplayName,
  useInstitutionData,
} from "@/hooks/use-institution-data.js"

/* Same rule as the dashboards: an enrollment that reached 100% or has a completion
   date is completed, even if its stored status was never flipped. */
function enrollmentStatus(assignment) {
  if (!assignment) return ""
  if (assignment.status === "revoked") return "revoked"
  if (assignment.status === "completed" || assignment.completedAt || Number(assignment.progressPercentage ?? 0) >= 100) {
    return "completed"
  }
  return assignment.status
}

export default function InstitutionLearnersPage() {
  const { institution, institutionLoading, institutionError, refetchInstitution } =
    useOutletContext()
  const data = useInstitutionData(institution?.institutionId)

  const [search, setSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState("all")

  const [searchParams, setSearchParams] = useSearchParams()
  const certificationFilter = searchParams.get("certification") ?? "all"
  const setCertificationFilter = (value) => {
    setSearchParams(
      (params) => {
        if (value === "all") params.delete("certification")
        else params.set("certification", value)
        return params
      },
      { replace: true }
    )
  }

  const rows = useMemo(() => {
    return data.assignments
      .map((assignment) => {
        const institutionCert = data.institutionCertById.get(assignment.institutionCertId)
        const certification = institutionCert
          ? data.certificationById.get(institutionCert.certificationId)
          : null
        const learner = data.learnerById.get(assignment.learnerId)
        const group = data.groupByInstitutionCertLearnerId.get(assignment.institutionCertLearnerId)
        return {
          assignment,
          learner,
          certification,
          group,
          name: getLearnerDisplayName(learner),
        }
      })
      .filter((row) => {
        if (
          certificationFilter !== "all" &&
          String(row.certification?.certificationId) !== certificationFilter
        ) {
          return false
        }
        if (statusFilter !== "all" && enrollmentStatus(row.assignment) !== statusFilter) {
          return false
        }
        if (search.trim()) {
          const term = search.trim().toLowerCase()
          const haystack = [
            row.name,
            row.learner?.username,
            row.certification?.title,
            row.group?.departmentName,
          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase()
          if (!haystack.includes(term)) return false
        }
        return true
      })
  }, [data, search, certificationFilter, statusFilter])

  const certificationOptions = useMemo(() => {
    const seen = new Map()
    data.institutionCerts.forEach((institutionCert) => {
      const certification = data.certificationById.get(institutionCert.certificationId)
      if (certification) {
        seen.set(certification.certificationId, certification.title)
      }
    })
    return [...seen.entries()]
  }, [data])

  const scopedCertification =
    certificationFilter === "all"
      ? null
      : (certificationOptions.find(([id]) => String(id) === certificationFilter)?.[1] ??
        null)

  if (institutionLoading || (institution && data.isLoading)) {
    return <InstitutionLoadingSkeleton />
  }
  if (institutionError) {
    return <InstitutionErrorState onRetry={refetchInstitution} />
  }
  if (!institution) {
    return (
      <InstitutionEmptyState
        title="No institution found"
        description="Learner rosters appear here once your institution is registered."
      />
    )
  }

  return (
    <div className="space-y-6">
      {scopedCertification ? (
        <div>
          <h1 className="mt-2 font-rb-display text-2xl font-extrabold tracking-tight">
            {scopedCertification} learners
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Learners invited to this certification.
          </p>
        </div>
      ) : (
        <div>
          <h1 className="font-rb-display text-2xl font-extrabold tracking-tight">
            Learners
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Learners assigned to your institution's certifications.
          </p>
        </div>
      )}

      {data.isError ? (
        <InstitutionErrorState onRetry={data.refetchAll} />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative w-full max-w-xs">
              <span className="sr-only">Search learners</span>
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search learners"
                className="pl-9"
              />
            </label>
            <Select
              value={certificationFilter}
              onValueChange={setCertificationFilter}
            >
              <SelectTrigger className="w-[220px]" aria-label="Filter by certification">
                <SelectValue placeholder="Certification" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All certifications</SelectItem>
                {certificationOptions.map(([id, title]) => (
                  <SelectItem key={id} value={String(id)}>
                    {title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <ExportButton
              filename="rebyu-institution-learners"
              report="Institution learners"
              subtitle="Learners on the roster and the certifications assigned to them"
              details={() => [
                ["Institution", institution?.institutionName],
                ["Certification filter", certificationFilter === "all" ? "All certifications" : certificationOptions.find(([id]) => String(id) === certificationFilter)?.[1]],
                ["Status filter", statusFilter === "all" ? "All statuses" : statusFilter],
                ["Search", search.trim() || null],
                ["Learners in file", rows.length],
              ]}
              className="ml-auto"
              disabled={rows.length === 0}
              sections={() => [
                {
                  title: "Learners",
                  columns: [
                    "Learner", "Username", "Certification", "Department", "Status", "Progress (%)",
                    "Assigned on", "Completed on",
                  ],
                  rows: rows.map((row) => [
                    row.name,
                    row.learner?.username,
                    row.certification?.title,
                    row.group?.departmentName ?? "Not in a department",
                    enrollmentStatus(row.assignment),
                    pct(row.assignment.progressPercentage),
                    isoDay(row.assignment.assignedAt),
                    isoDay(row.assignment.completedAt),
                  ]),
                },
              ]}
            />
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-[160px]" aria-label="Filter by status">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="completed">Completed</SelectItem>
                <SelectItem value="revoked">Revoked</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {rows.length === 0 ? (
            <InstitutionEmptyState
              icon={UsersIcon}
              title={
                data.assignments.length === 0
                  ? "No learners assigned yet"
                  : "No learners match your filters"
              }
              description={
                data.assignments.length === 0
                  ? "Invite learners and assign them to a certification to see them here."
                  : "Try adjusting your search or filters."
              }
              action={
                data.assignments.length === 0 ? (
                  <Button asChild size="sm">
                    <Link to="/institution/certifications">Invite learners</Link>
                  </Button>
                ) : null
              }
            />
          ) : (
            <Card className={TABLE_SURFACE}>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Learner</TableHead>
                      <TableHead>Certification</TableHead>
                      <TableHead>Department</TableHead>
                      <TableHead>Assigned</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((row) => {
                      return (
                        <TableRow key={row.assignment.institutionCertLearnerId}>
                          <TableCell>
                            <div className="font-medium">{row.name}</div>
                            {row.learner?.username ? (
                              <div className="text-xs text-muted-foreground">
                                @{row.learner.username}
                              </div>
                            ) : null}
                          </TableCell>
                          <TableCell className="max-w-[220px] truncate">
                            {row.certification?.title ?? "—"}
                          </TableCell>
                          <TableCell>
                            {row.group ? (
                              row.group.departmentName
                            ) : (
                              <span className="text-sm text-muted-foreground">
                                Not in a department
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="text-sm text-muted-foreground">
                            {formatDate(row.assignment.assignedAt)}
                          </TableCell>
                          <TableCell>
                            <InstitutionStatusBadge
                              status={enrollmentStatus(row.assignment)}
                            />
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  )
}
