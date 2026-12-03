import { useCallback, useEffect, useRef, useState } from "react"
import { CircleAlert, Sparkles, X } from "@/components/icons"
import { useMutation, useQuery } from "@tanstack/react-query"
import { cancelWorkflowRun, getAiCredits, listWorkflowRuns } from "@/services/aiWorkflowService"
import { toast } from "sonner"

import { cn } from "@/lib/utils"

import {
    addCertificationWithAi,
    appendToCertificationWithAi,
    deleteCertification,
    setCertificationBadge,
    updateCertification,
} from "@/services/certificationService"
import { formatLocalDateTime, validateCertificationDetails } from "@/utils/certification-edit"

import CertificationDetails, { departmentsFor } from "@/components/certifications/certification-details"
import { REFERENCE_PROGRAM, useReferenceDetails } from "@/services/referenceService.js"
import { documentsProvenanceProblem, toProvenancePayload } from "@/lib/document-provenance.js"
import { DocumentUploadStep } from "@/components/certifications/document-upload-step.jsx"
import { BadgeUploadStep } from "@/components/certifications/badge-upload-step.jsx"
import { QuestionTypeChoice } from "@/components/certifications/question-type-choice.jsx"
import {
    GenerationEstimate,
    estimateGeneration,
    generationEstimateLevel,
    hasEnoughCredit,
} from "@/components/certifications/generation-estimate.jsx"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Progress } from "@/components/ui/progress"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import {
    Drawer,
    DrawerClose,
    DrawerContent,
    DrawerDescription,
    DrawerHeader,
    DrawerTitle,
    DrawerTrigger,
} from "@/components/ui/drawer"
import {
    Alert,
    AlertDescription,
    AlertTitle,
} from "@/components/ui/alert"





const REVIEW_MODES = [
    {
        value: "auto",
        title: "Generate everything",
        description:
            "Builds the whole certification without stopping — curriculum, lessons, quizzes, exams, and the question bank. Everything is saved as drafts for you to edit afterwards.",
    },
    {
        value: "guided",
        title: "Review each step",
        description:
            "Pauses after each part and waits for you to approve, edit, or regenerate it. The run holds until you come back to it.",
    },
]

// Same heading as the badge, document and question-format sections, so every
// part of the form reads the same way.
export function SectionHeading({ title, children }) {
    return (
        <div>
            <h3 className="rb-form-heading text-base font-semibold text-foreground">{title}</h3>
            {children ? (
                <p className="mt-1 text-sm text-muted-foreground">{children}</p>
            ) : null}
        </div>
    )
}

export function ReviewModeChoice({ value, onChange, disabled }) {
    return (
        <fieldset disabled={disabled} className="space-y-4">
            <legend className="contents">
                <SectionHeading title="How should this run?">
                    Either way the work happens on the server and keeps going if you
                    close this.
                </SectionHeading>
            </legend>

            <RadioGroup
                value={value}
                onValueChange={onChange}
                className="grid gap-2 sm:grid-cols-2"
            >
                {REVIEW_MODES.map((mode) => (
                    <label
                        key={mode.value}
                        htmlFor={`review-mode-${mode.value}`}
                        className={cn(
                            "flex cursor-pointer gap-3 rounded-lg border p-3 transition-colors",
                            value === mode.value
                                ? "border-primary/60 bg-primary/5"
                                : "border-border hover:bg-muted/40"
                        )}
                    >
                        <RadioGroupItem
                            id={`review-mode-${mode.value}`}
                            value={mode.value}
                            className="mt-0.5"
                        />

                        <span className="min-w-0">
                            <span className="block text-sm font-medium text-foreground">
                                {mode.title}
                            </span>

                            <span className="mt-0.5 block text-xs leading-5 text-muted-foreground">
                                {mode.description}
                            </span>
                        </span>
                    </label>
                ))}
            </RadioGroup>
        </fieldset>
    )
}

function formatElapsed(totalSeconds) {
    const minutes = Math.floor(totalSeconds / 60)
    const seconds = totalSeconds % 60
    return `${minutes}:${String(seconds).padStart(2, "0")}`
}

function getEmptyDetails() {
    return {
        title: "",
        department: "",
        description: "",
    }
}

function getErrorMessage(error) {
    const responseData = error?.response?.data

    return (
        (typeof responseData === "string" && responseData) ||
        responseData?.message ||
        responseData?.error ||
        error?.message ||
        "Unable to save the certification. Please try again."
    )
}

function detailsOf(certification) {
    return certification
        ? {
              title: certification.title ?? "",
              department: certification.department ?? "",
              certificationId: certification.certificationId,
              description: certification.description ?? "",
          }
        : getEmptyDetails()
}

/**
 * Creates a certification and generates it -- or, given `certification`, generates
 * an existing one that has no content yet (a "coming soon" entry, or a run that
 * never finished). The same form either way; the second keeps its id, so nothing
 * linked to it is lost.
 */
export default function CertificationFormDrawer({
                                                    open,
                                                    onOpenChange,
                                                    onSaved,
                                                    trigger,
                                                    certification = null,
                                                }) {
    const existingId = certification?.certificationId ?? certification?.id ?? null
    const isExisting = existingId != null

    const [certificationDetails, setCertificationDetails] = useState(
        detailsOf(certification)
    )

    const [detailsErrors, setDetailsErrors] = useState({})
    const [submissionError, setSubmissionError] = useState("")

    const [sourceDocuments, setSourceDocuments] = useState([])
    // Where each document came from and whether REBYU may use it, in upload order.
    const [documentSources, setDocumentSources] = useState([])
    const [badgeImage, setBadgeImage] = useState(null)
    const [uploadPercent, setUploadPercent] = useState(0)
    const [processingSeconds, setProcessingSeconds] = useState(0)
    const [reviewMode, setReviewMode] = useState("auto")
    const [questionTypes, setQuestionTypes] = useState([])
    const [questionBankSize, setQuestionBankSize] = useState("300")
    const [lessonCount, setLessonCount] = useState("40")
    // A large run asks once before starting; changing either size asks again.
    const [confirmedLarge, setConfirmedLarge] = useState(false)
    const credits = useQuery({
        queryKey: ["ai-credits"],
        queryFn: getAiCredits,
        enabled: Boolean(open),
        staleTime: 0,
        // Fresh on every open (staleTime 0), retried through a brief AI-service restart, so the balance is rarely "unknown".
        retry: 2,
    })
    const { options: programs } = useReferenceDetails(REFERENCE_PROGRAM)
    const estimate = estimateGeneration(lessonCount, questionBankSize, credits.data?.rates, reviewMode)
    const isLargeRun = generationEstimateLevel(estimate.tokens) === "high"
    const notEnoughCredit = hasEnoughCredit(credits.data, estimate.cost) === false
        const [confirmedLowCredit, setConfirmedLowCredit] = useState(false)

    const {
        mutateAsync: createWithAi,
        isPending: isBusy,
    } = useMutation({
        mutationFn: async ({ payload, documents, sources, mode, questionTypes: chosenTypes, badge, bankSize, lessons }) => {
            const onUploadProgress = (event) =>
                setUploadPercent(
                    event.total
                        ? Math.round((event.loaded / event.total) * 100)
                        : 0
                )

            if (!isExisting) {
                return addCertificationWithAi(
                    payload, documents, onUploadProgress, mode, chosenTypes, badge, bankSize, lessons, sources
                )
            }

            // Existing empty certification: save any edits to its details, then
            // generate into it. Generation on a certification with no curriculum
            // builds the whole thing, exactly as a new one would.
            const { dateCreated: _created, ...edits } = payload
            const merged = { ...certification, ...edits }
            // The full department list, or the server keeps only the main one.
            const departments = departmentsFor(merged, programs)
            await updateCertification(existingId, departments.length ? { ...merged, departments } : merged)
            if (badge) await setCertificationBadge(existingId, badge)
            await appendToCertificationWithAi(existingId, documents, {
                sources,
                reviewMode: mode,
                questionTypes: chosenTypes,
                questionBankSize: bankSize,
                lessonCount: lessons,
                onUploadProgress,
            })
            return { ...certification, ...edits, certificationId: existingId }
        },
    })

    // Cancel cannot just drop the request: the server keeps reading the
    // documents and would still create the certification and start its run.
    // So it waits for the server, then stops what was started.
    const cancelRequested = useRef(false)
    const [cancelling, setCancelling] = useState(false)

    async function stopStartedRun(certificationId) {
        // The run is published after the server commits, so give it a moment
        // to appear before cancelling it.
        for (let attempt = 0; attempt < 10; attempt += 1) {
            const { runs = [] } = (await listWorkflowRuns({ certificationId, limit: 20 }).catch(() => null)) ?? {}
            const live = runs.filter(
                (run) =>
                    String(run.certification_id) === String(certificationId) &&
                    !["COMPLETED", "FAILED", "CANCELLED"].includes(String(run.status).toUpperCase())
            )
            if (live.length) {
                await Promise.all(live.map((run) => cancelWorkflowRun(run.run_id).catch(() => null)))
                return
            }
            await new Promise((resolve) => setTimeout(resolve, 1000))
        }
    }

    async function discardStarted(saved) {
        const certificationId = saved?.certificationId ?? existingId
        if (certificationId == null) return
        await stopStartedRun(certificationId)
        // A new certification is removed entirely; an existing one keeps its
        // details and only loses the run that was just started.
        if (!isExisting) await deleteCertification(certificationId)
    }

    const isProcessing = isBusy && uploadPercent >= 100
    useEffect(() => {
        if (!isProcessing) {
            setProcessingSeconds(0)
            return
        }
        const startedAt = Date.now()
        const timer = setInterval(
            () => setProcessingSeconds(Math.floor((Date.now() - startedAt) / 1000)),
            1000
        )
        return () => clearInterval(timer)
    }, [isProcessing])

    function resetForm() {
        setCertificationDetails(detailsOf(certification))
        setSourceDocuments([])
        setBadgeImage(null)
        setUploadPercent(0)
        setReviewMode("auto")
        setQuestionTypes([])
        setQuestionBankSize("300")
        setLessonCount("40")
        setConfirmedLarge(false)
        setDetailsErrors({})
        setSubmissionError("")
    }

    useEffect(() => {
        if (open) {
            resetForm()
        }
    }, [open])

    function handleModalChange(nextOpen) {
        if (!nextOpen && isBusy) {
            return
        }

        onOpenChange(nextOpen)

        if (!nextOpen) {
            resetForm()
        }
    }

    function handleDetailsChange(nextDetails) {
        setCertificationDetails(nextDetails)
        setDetailsErrors({})
        setSubmissionError("")
    }

    const handleDocumentsChange = useCallback((documents, _errors, sources) => {
        setSourceDocuments(documents)
        setDocumentSources(sources ?? [])
        setSubmissionError((current) =>
            documents.length > 0 ? "" : current
        )
    }, [])

    async function handleGenerate() {
        const detailsValidationErrors =
            validateCertificationDetails(certificationDetails)

        if (Object.keys(detailsValidationErrors).length > 0) {
            setDetailsErrors(detailsValidationErrors)
            return
        }

        if (sourceDocuments.length === 0) {
            setSubmissionError(
                "Upload at least one document for the AI to build the certification from."
            )
            return
        }

        const missingSource = documentsProvenanceProblem(sourceDocuments, documentSources)
        if (missingSource) {
            setSubmissionError(missingSource)
            return
        }

        const bank = Number(questionBankSize)
        if (!questionBankSize || !Number.isFinite(bank) || bank < 10 || bank > 5000) {
            setSubmissionError("Enter a question bank size between 10 and 5000.")
            return
        }
        const lessons = Number(lessonCount)
        if (!lessonCount || !Number.isFinite(lessons) || lessons < 1 || lessons > 300) {
            setSubmissionError("Enter how many lessons to create, between 1 and 300.")
            return
        }

        if (notEnoughCredit && !confirmedLowCredit) {
            setConfirmedLowCredit(true)
            setSubmissionError(
                "Your OpenRouter balance is below this run's estimated cost. It will pause when the credit runs out — top up, then press Continue on its progress panel and it picks up where it stopped. Press again to start anyway."
            )
            return
        }

        if (isLargeRun && !confirmedLarge) {
            setConfirmedLarge(true)
            return
        }

        cancelRequested.current = false
        setCancelling(false)
        try {
            setSubmissionError("")

            const payload = {
                title: certificationDetails.title.trim(),
                description: certificationDetails.description.trim(),
                department: certificationDetails.department.trim(),
                ...(Array.isArray(certificationDetails.departments)
                    ? { departments: certificationDetails.departments }
                    : {}),
                dateCreated: formatLocalDateTime(),
            }

            const savedCertification = await createWithAi({
                payload,
                documents: sourceDocuments,
                sources: documentSources.map(toProvenancePayload),
                mode: reviewMode,
                questionTypes,
                badge: badgeImage,
                bankSize: bank,
                lessons,
            })

            if (cancelRequested.current) {
                await discardStarted(savedCertification)
                // Refreshes the list without marking anything as generating.
                if (!isExisting) await onSaved?.(null)
                onOpenChange(false)
                resetForm()
                toast.info("Generation cancelled", {
                    description: isExisting
                        ? "The run was stopped before it wrote anything."
                        : "Nothing was created.",
                })
                return
            }

            await onSaved?.(savedCertification)



            onOpenChange(false)
            resetForm()

            toast.info("Generating the certification", {
                description:
                    reviewMode === "auto"
                        ? "It will build the whole thing without stopping. Open it from the list to watch its progress."
                        : "It will pause at each step for your approval. Open it from the list to review.",
            })
        } catch (error) {
            if (cancelRequested.current) {
                // Failed on its own before anything was started.
                onOpenChange(false)
                resetForm()
                toast.info("Generation cancelled")
                return
            }
            const message = getErrorMessage(error)

            setSubmissionError(message)

            toast.error("Could not start generation", { description: message })
        } finally {
            setUploadPercent(0)
            cancelRequested.current = false
            setCancelling(false)
        }
    }

    return (
        <Drawer
            open={open}
            onOpenChange={handleModalChange}
            direction="right"
        >
            {trigger && <DrawerTrigger asChild>{trigger}</DrawerTrigger>}


            <DrawerContent
                className={cn(
                    "flex flex-col gap-0 overflow-hidden p-0",
                    "data-[vaul-drawer-direction=right]:sm:max-w-none",
                    "data-[vaul-drawer-direction=right]:w-[96vw]",
                    "data-[vaul-drawer-direction=right]:sm:w-[92vw]",
                    "data-[vaul-drawer-direction=right]:lg:w-[50vw]",
                )}
            >

                <DrawerHeader className="relative gap-1 border-b border-border px-5 py-4 pr-14 text-left sm:px-6">
                    <DrawerTitle className="text-lg">
                        {isExisting ? "Generate Certification" : "Create Certification"}
                    </DrawerTitle>

                    {isExisting ? (
                        <p className="text-sm text-muted-foreground">
                            This certification has no content yet. Upload its documents to build
                            it — the curriculum, lessons, quizzes, exams and question bank.
                        </p>
                    ) : null}

                    <DrawerDescription className="sr-only">
                        Certification details and source documents.
                    </DrawerDescription>

                    <DrawerClose asChild>
                        <button
                            type="button"
                            aria-label="Close"
                            className="absolute right-4 top-4 inline-flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                        >
                            <X className="size-4" aria-hidden="true" />
                        </button>
                    </DrawerClose>
                </DrawerHeader>

                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-6 sm:px-6">
                    <div className="space-y-8">
                        <section className="space-y-4">
                            <SectionHeading title="Details">
                                What learners see on the certification page.
                            </SectionHeading>
                            <CertificationDetails
                                value={certificationDetails}
                                onChange={handleDetailsChange}
                                errors={detailsErrors}
                                disabled={isBusy}
                            />
                        </section>

                        <div className="border-t border-border pt-8">
                            <BadgeUploadStep
                                value={badgeImage}
                                onChange={setBadgeImage}
                                disabled={isBusy}
                            />
                        </div>

                        <div className="border-t border-border pt-8">
                            <DocumentUploadStep
                                disabled={isBusy}
                                onFilesChange={handleDocumentsChange}
                            />
                        </div>

                        <div className="border-t border-border pt-8">
                            <QuestionTypeChoice
                                value={questionTypes}
                                onChange={setQuestionTypes}
                                disabled={isBusy}
                            />
                        </div>

                        <div className="border-t border-border pt-8">
                            <section className="space-y-4">
                                <SectionHeading title="How big should it be?">
                                    Both are required. They decide how long the run takes and
                                    what it costs.
                                </SectionHeading>

                                <div className="grid gap-5 sm:grid-cols-2">
                                    <Field>
                                        <FieldLabel htmlFor="lesson-count">Lessons</FieldLabel>
                                        <Input
                                            id="lesson-count"
                                            type="number"
                                            min={1}
                                            max={300}
                                            step={1}
                                            inputMode="numeric"
                                            value={lessonCount}
                                            onChange={(event) => {
                                                setLessonCount(event.target.value)
                                                setConfirmedLarge(false)
                                            }}
                                            disabled={isBusy}
                                            aria-describedby="lesson-count-description"
                                        />
                                        <FieldDescription id="lesson-count-description">
                                            Spread across the categories by how much material
                                            each area holds, not divided evenly.
                                        </FieldDescription>
                                    </Field>

                                    <Field>
                                        <FieldLabel htmlFor="question-bank-size">
                                            Question bank size
                                        </FieldLabel>
                                        <Input
                                            id="question-bank-size"
                                            type="number"
                                            min={10}
                                            max={5000}
                                            step={10}
                                            inputMode="numeric"
                                            value={questionBankSize}
                                            onChange={(event) => {
                                                setQuestionBankSize(event.target.value)
                                                setConfirmedLarge(false)
                                            }}
                                            disabled={isBusy}
                                            aria-describedby="question-bank-size-description"
                                        />
                                        <FieldDescription id="question-bank-size-description">
                                            The pool every quiz, retake and practice session draws
                                            from. Every lesson gets at least one question.
                                        </FieldDescription>
                                    </Field>
                                </div>

                                <GenerationEstimate
                                    lessons={lessonCount}
                                    bankSize={questionBankSize}
                                    credits={credits.data}
                                    creditsLoading={credits.isLoading}
                                    reviewMode={reviewMode}
                                />
                            </section>
                        </div>

                        <div className="border-t border-border pt-8">
                            <ReviewModeChoice
                                value={reviewMode}
                                onChange={setReviewMode}
                                disabled={isBusy}
                            />
                        </div>
                    </div>
                </div>

                <div className="flex flex-col gap-3 border-t border-border bg-background px-5 py-4 sm:px-6">
                    {submissionError && (
                        <Alert variant="destructive" className="relative pr-12">
                            <CircleAlert className="h-4 w-4" />

                            <AlertTitle>
                                {isExisting ? "Cannot generate certification" : "Cannot create certification"}
                            </AlertTitle>

                            <AlertDescription>
                                {submissionError}
                            </AlertDescription>

                            <button
                                type="button"
                                onClick={() => setSubmissionError("")}
                                aria-label="Dismiss error"
                                className="absolute top-3 right-3 rounded-md p-1 text-destructive transition hover:bg-destructive/10"
                            >
                                <X className="h-4 w-4" />
                            </button>
                        </Alert>
                    )}



                    {isBusy && (
                        <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
                                <span>
                                    {uploadPercent < 100
                                        ? `Uploading ${sourceDocuments.length} document${sourceDocuments.length === 1 ? "" : "s"}…`
                                        : `Reading ${sourceDocuments.length} document${sourceDocuments.length === 1 ? "" : "s"} and extracting figures…`}
                                </span>
                                <span className="font-mono tabular-nums">
                                    {uploadPercent < 100
                                        ? `${uploadPercent}%`
                                        : formatElapsed(processingSeconds)}
                                </span>
                            </div>

                            {uploadPercent < 100 ? (
                                <Progress value={uploadPercent} className="h-1.5" />
                            ) : (
                                <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
                                    <div className="h-full w-1/3 animate-[loading-sweep_1.4s_ease-in-out_infinite] rounded-full bg-primary" />
                                </div>
                            )}

                            {uploadPercent >= 100 && (
                                <p className="text-xs leading-5 text-muted-foreground">
                                    Large PDFs take a few minutes — every page is
                                    read and its diagrams pulled out.
                                    {cancelling
                                        ? " Cancelling — waiting for the server to stop what it started."
                                        : " This keeps going even if you close this."}
                                </p>
                            )}
                        </div>
                    )}

                    <div className="flex flex-wrap items-center justify-end gap-3">
                        {isLargeRun && confirmedLarge && !isBusy && (
                            <p className="mr-auto text-sm text-destructive">
                                This is a large run. Click again to start it anyway.
                            </p>
                        )}
                        {isBusy && (
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => {
                                    cancelRequested.current = true
                                    setCancelling(true)
                                }}
                                disabled={cancelling}
                            >
                                {cancelling ? "Cancelling..." : "Cancel"}
                            </Button>
                        )}
                        <Button
                            type="button"
                            onClick={handleGenerate}
                            disabled={isBusy}
                            title={notEnoughCredit ? "Balance is below the estimate — the run will pause when credit runs out" : undefined}
                            className="min-w-[185px] gap-2"
                        >
                            {isBusy ? (
                                "Starting..."
                            ) : (
                                <>
                                    <Sparkles className="h-4 w-4" />
                                    {isLargeRun && confirmedLarge
                                        ? "Generate anyway"
                                        : "Generate Certification"}
                                </>
                            )}
                        </Button>
                    </div>
                </div>
            </DrawerContent>
        </Drawer>
    )
}
