import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"

import { AlertTriangle, ArrowUpRight, BookOpen, Download, Eye, FileText, ListChecks, Pencil, RefreshCw } from "@/components/icons"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { DocumentProvenanceFields } from "@/components/certifications/document-provenance-fields.jsx"
import {
  getCertificationReferences,
  getDocumentFileUrl,
  refreshCertificationReferences,
  updateDocumentProvenance,
} from "@/services/certificationService.js"
import {
  labelOf,
  provenanceProblem,
  toProvenancePayload,
} from "@/lib/document-provenance.js"
import { cn } from "@/lib/utils"

/**
 * Where a certification's content comes from (panel remark 2C): for its reference documents,
 * examination questions and review materials, the source, how it was acquired, how it is known
 * to be genuine, and on what basis REBYU may use it. Compiled by the generation pipeline's
 * references step. Administrators also see what is still undocumented and can record a
 * document's source.
 */
export function CertificationReferences({ certificationId, admin = false, className }) {
  const queryClient = useQueryClient()
  const queryKey = ["certification-references", String(certificationId), admin]
  const references = useQuery({
    queryKey,
    queryFn: () => getCertificationReferences(certificationId),
    enabled: certificationId != null,
    staleTime: 60_000,
  })
  const [editing, setEditing] = useState(null)

  const refresh = useMutation({
    mutationFn: () => refreshCertificationReferences(certificationId),
    onSuccess: (data) => {
      queryClient.setQueryData(queryKey, data)
      toast.success("References updated")
    },
    onError: (error) => toast.error("Could not update the references", {
      description: error?.response?.data?.message || error?.message,
    }),
  })

  const data = references.data
  const documents = data?.reference_documents ?? []
  const questions = data?.examination_questions
  const materials = data?.review_materials
  const openItems = data?.open_items ?? []

  return (
      <section className={cn("tg-frame p-5", className)} aria-labelledby="certification-references-title">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="certification-references-title" className="flex items-center gap-2.5 text-lg font-bold text-foreground">
              <span className="tg-badge-icon !size-8 !rounded-lg"><ListChecks className="size-4" aria-hidden="true" /></span>
              References
            </h2>
            <p className="mt-1.5 text-xs text-muted-foreground">
              Where this certification's content comes from: its source, how it was obtained, how it is
              known to be genuine, and on what basis it is used.
            </p>
          </div>
          {admin ? (
              <Button type="button" size="sm" variant="outline" disabled={refresh.isPending} onClick={() => refresh.mutate()}>
                <RefreshCw className={cn("mr-1.5 size-3.5", refresh.isPending && "animate-spin")} aria-hidden="true" />
                {refresh.isPending ? "Updating…" : "Update"}
              </Button>
          ) : null}
        </div>

        {references.isLoading ? (
            <p className="text-sm text-muted-foreground">Loading references…</p>
        ) : references.isError ? (
            <p className="text-sm text-destructive">The references could not be loaded.</p>
        ) : (
            <div className="space-y-6">
              {data?.note ? (
                  <p className="rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs text-foreground">{data.note}</p>
              ) : null}

              {admin && openItems.length > 0 ? (
                  <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3" role="note">
                    <p className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-destructive">
                      <AlertTriangle className="size-3.5" aria-hidden="true" /> Still to document or clear
                    </p>
                    <ul className="list-disc space-y-1 pl-5 text-xs text-foreground">
                      {openItems.map((item) => <li key={item}>{item}</li>)}
                    </ul>
                  </div>
              ) : null}

              <Part icon={FileText} title="Reference documents" count={documents.length}
                    hint="The documents uploaded to build the lessons, questions and AI tutor answers.">
                {documents.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No reference documents were uploaded.</p>
                ) : (
                    <ol className="space-y-3">
                      {documents.map((document) => (
                          <DocumentReference
                              key={document.knowledge_document_id ?? document.filename}
                              document={document}
                              admin={admin}
                              onEdit={() => setEditing(document)}
                          />
                      ))}
                    </ol>
                )}
              </Part>

              <Part icon={ListChecks} title="Examination questions" count={questions?.total ?? 0}
                    hint="The question bank, quizzes and exams.">
                {(questions?.groups ?? []).length === 0 ? (
                    <p className="text-sm text-muted-foreground">No questions yet.</p>
                ) : (
                    <div className="space-y-3">
                      {questions.groups.map((group) => (
                          <Group key={group.origin} group={group}>
                            {group.sessions?.length ? (
                                <details className="mt-2 text-xs">
                                  <summary className="cursor-pointer font-semibold text-foreground">
                                    {group.sessions.length} examination session{group.sessions.length === 1 ? "" : "s"}
                                  </summary>
                                  <ul className="mt-1.5 grid gap-x-4 gap-y-0.5 text-muted-foreground sm:grid-cols-2">
                                    {group.sessions.map((session) => (
                                        <li key={session.session}>{session.session} — {session.count}</li>
                                    ))}
                                  </ul>
                                </details>
                            ) : null}
                          </Group>
                      ))}
                    </div>
                )}
              </Part>

              <Part icon={BookOpen} title="Review materials" count={materials?.lessons_total ?? 0}
                    countLabel="lessons" hint="The lessons, their figures, images and videos.">
                {(materials?.lesson_text ?? []).length === 0 && (materials?.media ?? []).length === 0 ? (
                    <p className="text-sm text-muted-foreground">No lessons yet.</p>
                ) : (
                    <div className="space-y-3">
                      {(materials?.lesson_text ?? []).map((group) => (
                          <Group key={`text-${group.origin}`} group={group} unit="lesson" />
                      ))}
                      {(materials?.media ?? []).map((group) => (
                          <Group key={`media-${group.origin}`} group={group} unit="item">
                            {group.sources?.length ? (
                                <details className="mt-2 text-xs">
                                  <summary className="cursor-pointer font-semibold text-foreground">Credits</summary>
                                  <ul className="mt-1.5 space-y-0.5 text-muted-foreground">
                                    {group.sources.map((source) => (
                                        <li key={`${source.name}-${source.url}`}>
                                          {source.url ? (
                                              <a href={source.url} target="_blank" rel="noopener noreferrer"
                                                 className="underline decoration-dotted underline-offset-2 hover:text-foreground">
                                                {source.name}
                                              </a>
                                          ) : source.name}
                                          {source.count > 1 ? ` (${source.count})` : ""}
                                        </li>
                                    ))}
                                  </ul>
                                </details>
                            ) : null}
                          </Group>
                      ))}
                    </div>
                )}
              </Part>

              {data?.compiled_at ? (
                  <p className="text-[11px] text-muted-foreground">
                    Compiled {new Date(data.compiled_at).toLocaleString()}
                    {data.compiled_by === "pipeline" ? " by the generation pipeline" : ""}.
                  </p>
              ) : null}
            </div>
        )}

        {admin ? (
            <ProvenanceDialog
                document={editing}
                onClose={() => setEditing(null)}
                onSaved={async () => {
                  setEditing(null)
                  try {
                    queryClient.setQueryData(queryKey, await refreshCertificationReferences(certificationId))
                  } catch {
                    queryClient.invalidateQueries({ queryKey })
                  }
                }}
            />
        ) : null}
      </section>
  )
}

function Part({ icon: Icon, title, count, countLabel, hint, children }) {
  return (
      <div>
        <h3 className="flex items-center gap-2 text-sm font-bold text-foreground">
          <Icon className="size-4 text-[var(--tg)]" aria-hidden="true" />
          {title}
          <span className="text-xs font-semibold text-muted-foreground">
            {count}{countLabel ? ` ${countLabel}` : ""}
          </span>
        </h3>
        {hint ? <p className="mb-2 mt-0.5 text-xs text-muted-foreground">{hint}</p> : null}
        {children}
      </div>
  )
}

function Facts({ rows }) {
  return (
      <dl className="mt-2 grid gap-x-4 gap-y-1.5 text-xs sm:grid-cols-[9rem_1fr]">
        {rows.filter(([, value]) => value).map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="font-semibold text-muted-foreground">{label}</dt>
              <dd className="min-w-0 break-words text-foreground">{value}</dd>
            </div>
        ))}
      </dl>
  )
}

function Group({ group, unit = "question", children }) {
  const unrecorded = group.origin === "NOT_RECORDED"
  return (
      <div className="rounded-lg border border-[var(--tg-line)] bg-card p-3">
        <p className={cn("text-sm font-semibold", unrecorded ? "text-muted-foreground" : "text-foreground")}>
          {group.label} <span className="text-xs font-normal text-muted-foreground">
            — {group.count} {group.count === 1 ? unit : `${unit}s`}
          </span>
        </p>
        <Facts rows={[
          ["Source", group.source],
          ["Acquisition", group.acquisition],
          ["Authenticity", group.authenticity],
          ["Usage permission", group.permission],
        ]} />
        {children}
      </div>
  )
}

function DocumentReference({ document, admin, onEdit }) {
  const recorded = document.provenance_recorded
  const notCleared = document.usage_permission === "NOT_CLEARED"
  const acquired = [
    document.acquisition_method && labelOf("ACQUISITION_METHODS", document.acquisition_method),
    document.obtained_on && `on ${document.obtained_on}`,
  ].filter(Boolean).join(" ")
  const permission = [
    document.usage_permission && labelOf("USAGE_PERMISSIONS", document.usage_permission),
    document.permission_note,
  ].filter(Boolean).join(" — ")

  return (
      <li className="rounded-lg border border-[var(--tg-line)] bg-card p-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <p className="min-w-0 break-words text-sm text-foreground">{document.citation}</p>
          {admin ? (
              <Button type="button" size="sm" variant={recorded ? "ghost" : "outline"} onClick={onEdit}>
                <Pencil className="mr-1.5 size-3.5" aria-hidden="true" />
                {recorded ? "Edit" : "Record source"}
              </Button>
          ) : null}
        </div>
        {!recorded ? (
            <p className="mt-1.5 text-xs font-semibold text-destructive">Source and permission not recorded yet.</p>
        ) : notCleared ? (
            <p className="mt-1.5 text-xs font-semibold text-destructive">Not cleared: kept on record, not used to generate content.</p>
        ) : null}
        <Facts rows={[
          ["Source", [document.source_type && labelOf("SOURCE_TYPES", document.source_type), document.publisher]
              .filter(Boolean).join(" — ")],
          ["Acquisition", acquired],
          ["Authenticity", document.authenticity && labelOf("AUTHENTICITY", document.authenticity)],
          ["Usage permission", permission],
          ["Used for", document.used_for],
          ["File", document.filename],
          ["Checksum (SHA-256)", document.sha256 ? <code className="text-[10px]">{document.sha256}</code> : null],
        ]} />
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {admin && document.knowledge_document_id ? (
              <UploadedFileButtons documentId={document.knowledge_document_id} />
          ) : null}
          {document.source_url ? (
              <a href={document.source_url} target="_blank" rel="noopener noreferrer"
                 className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--tg)] hover:underline">
                Open the source <ArrowUpRight className="size-3" aria-hidden="true" />
              </a>
          ) : null}
        </div>
      </li>
  )
}

/** Opens or downloads the uploaded file itself through a short-lived link. */
function UploadedFileButtons({ documentId }) {
  const [busy, setBusy] = useState(null)

  async function open(download) {
    // Open the tab now, inside the click, so the browser does not block it as a pop-up.
    const tab = download ? null : window.open("", "_blank")
    setBusy(download ? "download" : "view")
    try {
      const { url } = await getDocumentFileUrl(documentId, { download })
      if (download) {
        window.location.assign(url)
      } else if (tab) {
        tab.opener = null
        tab.location.href = url
      } else {
        window.open(url, "_blank", "noopener,noreferrer")
      }
    } catch (error) {
      tab?.close()
      toast.error(error?.message || "The file could not be opened.")
    } finally {
      setBusy(null)
    }
  }

  return (
      <>
        <Button type="button" size="sm" variant="outline" disabled={busy !== null} onClick={() => open(false)}>
          <Eye className="mr-1.5 size-3.5" aria-hidden="true" />
          {busy === "view" ? "Opening…" : "Open file"}
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={busy !== null} onClick={() => open(true)}>
          <Download className="mr-1.5 size-3.5" aria-hidden="true" />
          {busy === "download" ? "Preparing…" : "Download"}
        </Button>
      </>
  )
}

function toForm(document) {
  return {
    sourceType: document?.source_type ?? "",
    publisher: document?.publisher ?? "",
    sourceUrl: document?.source_url ?? "",
    acquisitionMethod: document?.acquisition_method ?? "",
    obtainedOn: document?.obtained_on ?? "",
    authenticity: document?.authenticity ?? "",
    usagePermission: document?.usage_permission ?? "",
    permissionNote: document?.permission_note ?? "",
  }
}

function ProvenanceDialog({ document, onClose, onSaved }) {
  const [value, setValue] = useState(null)
  const [error, setError] = useState("")
  const form = value ?? toForm(document)
  const save = useMutation({
    mutationFn: () => updateDocumentProvenance(document.knowledge_document_id, toProvenancePayload(form)),
    onSuccess: async () => {
      setValue(null)
      setError("")
      toast.success("Source recorded")
      await onSaved()
    },
    onError: (failure) => setError(failure?.response?.data?.message || failure?.message || "Could not save."),
  })

  function submit() {
    // A stored document may be marked not cleared: it is then kept on record but never used.
    const problem = provenanceProblem(form, { forGeneration: false })
    if (problem) {
      setError(`Record ${problem}.`)
      return
    }
    save.mutate()
  }

  return (
      <Dialog open={document != null} onOpenChange={(open) => { if (!open) { setValue(null); setError(""); onClose() } }}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Source of {document?.filename}</DialogTitle>
            <DialogDescription>
              Where the document came from, how it was obtained, how it is known to be genuine, and on what
              basis REBYU may use it. A document marked "Not cleared yet" stays on record but is no longer
              used to generate content.
            </DialogDescription>
          </DialogHeader>
          <DocumentProvenanceFields value={form} onChange={setValue} disabled={save.isPending} />
          {error ? <p className="text-xs text-destructive" role="alert">{error}</p> : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={save.isPending}>Cancel</Button>
            <Button type="button" onClick={submit} disabled={save.isPending}>
              {save.isPending ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
  )
}
