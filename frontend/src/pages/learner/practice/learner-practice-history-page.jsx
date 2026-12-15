import { useQuery } from "@tanstack/react-query"
import { ExportButton, sectionsFromPayload, tableFromObjects } from "@/components/commons/export-button.jsx"
import { History, Trophy } from "@/components/icons"
import { useNavigate } from "react-router-dom"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { getPracticeHistory } from "@/services/practiceService"
import { useAuth } from "@/context/auth-context.jsx"

export default function LearnerPracticeHistoryPage() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const learnerName = [user?.firstName, user?.lastName].filter(Boolean).join(" ") || user?.fullName || user?.name || ""
  const query = useQuery({ queryKey: ["practice-history"], queryFn: getPracticeHistory })
  const attempts = Array.isArray(query.data) ? query.data : []
  return <main className="mx-auto max-w-4xl space-y-6 p-6"><div className="flex flex-wrap items-end justify-between gap-3"><div><h1 className="sr-only"><History className="size-6 text-primary" />Practice history</h1></div><div className="flex items-center gap-2"><ExportButton filename="rebyu-practice-history" report="Practice history" organization={learnerName} subtitle="Practice sets completed and the rewards earned" details={[["Attempts in file", attempts.length]]} size="default" disabled={attempts.length === 0} sections={() => [{ title: "Practice attempts", columns: ["Practice set", "Source", "Status", "Score (%)", "XP earned", "Completed on"], rows: attempts.map((x) => [x.title, String(x.sourceType ?? "").toLowerCase().replaceAll("_", " "), String(x.status ?? "").toLowerCase().replaceAll("_", " "), x.percentage == null ? null : Math.round(Number(x.percentage)), x.xpEarned ?? 0, x.completedAt ?? ""]) }]} /><Button variant="outline" onClick={() => navigate("/learner/library")}>Open library</Button></div></div><Card><CardHeader><CardTitle>Recent attempts</CardTitle><CardDescription>Rewards are awarded only on the first completed attempt per study set.</CardDescription></CardHeader><CardContent>{query.isLoading ? <Skeleton className="h-48 w-full" /> : <div className="space-y-3">{attempts.map((attempt) => <div key={attempt.id} className="flex flex-wrap items-center gap-3 rounded-xl border p-4"><div className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary"><Trophy className="size-4" /></div><div className="min-w-40 flex-1"><p className="font-semibold">{attempt.title || "Practice attempt"}</p><p className="text-xs text-muted-foreground">{attempt.sourceType.replaceAll("_", " ")} · {attempt.completedAt ? new Date(attempt.completedAt).toLocaleDateString() : "In progress"}</p></div><Badge variant={attempt.status === "COMPLETED" ? "secondary" : "outline"}>{attempt.status}</Badge>{attempt.status === "COMPLETED" ? <div className="text-right text-sm"><p className="font-bold">{Math.round(attempt.percentage ?? 0)}%</p><p className="text-xs text-muted-foreground">+{attempt.xpEarned} XP</p></div> : <Button size="sm" onClick={() => navigate(`/learner/practice/${attempt.studySetId}`)}>Resume</Button>}</div>)}{attempts.length === 0 ? <p className="py-10 text-center text-sm text-muted-foreground">Complete a practice set to see it here.</p> : null}</div>}</CardContent></Card></main>
}
