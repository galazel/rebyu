import { API, base } from "./base"

/**
 * `summary: true` returns the same tree without lesson content -- a fraction of
 * the size. Use it wherever no lesson body is rendered.
 */
export async function getAllCertifications(
    includeDepartmentId,
    { includeComingSoon = false, summary = false } = {}
) {
    const departmentId = Number(includeDepartmentId)
    const params = new URLSearchParams()
    if (Number.isFinite(departmentId) && includeDepartmentId != null) {
        params.set("includeDepartmentId", String(departmentId))
    }
    if (includeComingSoon === true) params.set("includeComingSoon", "true")
    if (summary === true) params.set("summary", "true")
    const query = params.toString()
    return await base(query ? `certifications?${query}` : "certifications")
}

/** Published and coming-soon certifications, readable without signing in (request-access form). */
export async function getPublicCertificationCatalog() {
    return await base("public/certifications")
}

export async function addCertification(data) {
    return await base("certifications", {
        data,
        method: "POST",
    })
}

export async function getCertificationById(id) {
    return await base(`certifications/${id}`, { method: "GET" })
}

export async function updateCertification(id, data) {
    return await base(`certifications/${id}`, {
        data,
        method: "PUT",
    })
}

export async function deleteCertification(id) {
    return await base(`certifications/${id}`, {
        method: "DELETE",
    })
}


export async function addMajorCategory({ certificationId, title }) {
    return await base("major-categories", {
        data: { certificationId, title },
        method: "POST",
    })
}

export async function deleteMajorCategory(id) {
    return await base(`major-categories/${id}`, { method: "DELETE" })
}

export async function addMiddleCategory({ majorCategoryId, title }) {
    return await base("middle-categories", {
        data: { majorCategoryId, title },
        method: "POST",
    })
}

export async function deleteMiddleCategory(id) {
    return await base(`middle-categories/${id}`, { method: "DELETE" })
}

export async function addLesson({ middleCategoryId, name }) {
    return await base("lessons", {
        data: { middleCategoryId, name, lessonComponentStructure: "[]" },
        method: "POST",
    })
}

export async function deleteLesson(id) {
    return await base(`lessons/${id}`, { method: "DELETE" })
}

export async function publishCertification(id) {
    return await base(`certifications/publish/${id}`, {
        method: "PUT",
    })
}

export async function getCertificationPublishingRequirements(id) {
    return await base(`certifications/${id}/publishing-requirements`, {
        method: "GET",
    })
}

/** How many bank questions an adaptive exam can draw on, and how many it needs. */
export async function getExamBankSize(examId) {
    return await base(`admin/adaptive/bank-size/${examId}`, { method: "GET" })
}

export async function getCertificationExamFormat(id) {
    return await base(`certifications/${id}/exam-format`, { method: "GET" })
}

export async function updateCertificationExamFormat(id, format) {
    return await base(`certifications/${id}/exam-format`, {
        data: format,
        method: "PUT",
    })
}




export async function generateCertificationStructure(certificationId, files, onUploadProgress) {
    const formData = new FormData()

    formData.append("certificationId", String(certificationId))

    files.forEach((file) => {
        formData.append("files", file)
    })

    return await base("ai/curriculum/generate", {
        method: "POST",
        data: formData,
        onUploadProgress,
    })
}

export async function addCertificationWithAi(
    data,
    files,
    onUploadProgress,
    reviewMode = "guided",
    questionTypes = [],
    badge = null,
    questionBankSize = null,
    lessonCount = null,
    sources = []
) {
    const formData = new FormData()

    formData.append(
        "data",
        new Blob([JSON.stringify(data)], { type: "application/json" })
    )

    files.forEach((file) => {
        formData.append("files", file)
    })
    // Where each document came from and whether REBYU may use it, one entry per file.
    if (files.length) {
        formData.append("sources", new Blob([JSON.stringify(sources ?? [])], { type: "application/json" }))
    }

    if (badge) formData.append("badge", badge)

    const params = new URLSearchParams({ reviewMode })
    ;(questionTypes ?? []).forEach((type) => params.append("questionTypes", type))
    if (questionBankSize) params.set("questionBankSize", String(questionBankSize))
    if (lessonCount) params.set("lessonCount", String(lessonCount))

    return await base(`certifications/generate?${params.toString()}`, {
        method: "POST",
        data: formData,
        onUploadProgress,
    })
}

export async function appendToCertificationWithAi(
    certificationId,
    files,
    {
        additionalInstructions = "",
        reviewMode = "guided",
        questionTypes = [],
        questionBankSize = null,
        lessonCount = null,
        sources = [],
        onUploadProgress,
    } = {}
) {
    const formData = new FormData()

    ;(files ?? []).forEach((file) => {
        formData.append("files", file)
    })
    if ((files ?? []).length) {
        formData.append("sources", new Blob([JSON.stringify(sources ?? [])], { type: "application/json" }))
    }
    if (!(files ?? []).length) formData.append("source", "instructions")

    const params = new URLSearchParams({ reviewMode })
    if (additionalInstructions.trim()) {
        params.set("additionalInstructions", additionalInstructions.trim())
    }
    questionTypes.forEach((type) => params.append("questionTypes", type))
    if (questionBankSize) params.set("questionBankSize", String(questionBankSize))
    if (lessonCount) params.set("lessonCount", String(lessonCount))

    return await base(
        `certifications/${certificationId}/generate/append?${params.toString()}`,
        { method: "POST", data: formData, onUploadProgress }
    )
}
export function certificationBadgeUrl(certificationId) {
    return `${API}/certifications/${certificationId}/badge`
}

export function setCertificationBadge(certificationId, file) {
    const formData = new FormData()
    formData.append("badge", file)
    return base(`certifications/${certificationId}/badge`, { method: "PUT", data: formData })
}

export function removeCertificationBadge(certificationId) {
    return base(`certifications/${certificationId}/badge`, { method: "DELETE" })
}

/** One certification's outline without lesson content, as a one-item list like getAllCertifications. */
export async function getCertificationSummary(certificationId, includeDepartmentId) {
    const params = new URLSearchParams({ summary: "true" })
    if (includeDepartmentId != null) params.set("includeDepartmentId", String(includeDepartmentId))
    const certification = await base(`certifications/${certificationId}?${params}`)
    return certification ? [certification] : []
}

/**
 * A certification's references: where its review materials, examination questions and
 * reference documents came from, how they were obtained, how they are known to be genuine and
 * on what basis REBYU may use them. Administrators also get the open items.
 */
export async function getCertificationReferences(certificationId) {
    return await base(`certifications/${certificationId}/references`, { method: "GET" })
}

/** Compiles the reference list again now (administrators). */
export async function refreshCertificationReferences(certificationId) {
    return await base(`certifications/${certificationId}/references/refresh`, { method: "POST" })
}

/** The certification's stored reference documents with their provenance (administrators). */
export async function getCertificationDocuments(certificationId) {
    return await base(`certifications/${certificationId}/documents`, { method: "GET" })
}

/** A short-lived link to an uploaded reference document's file (administrators). */
export async function getDocumentFileUrl(documentId, { download = false } = {}) {
    return await base(`ai/documents/${documentId}/file-url?download=${download}`, { method: "GET" })
}

/** Records or corrects where a stored document came from and whether REBYU may use it. */
export async function updateDocumentProvenance(documentId, provenance) {
    return await base(`ai/documents/${documentId}/provenance`, { method: "PUT", data: provenance })
}
