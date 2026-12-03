// Where a reference document came from, how it was obtained, how it is known to be genuine and
// on what basis REBYU may use it (panel remark 2C). Mirrors DocumentProvenance on the backend,
// which refuses an upload that leaves any of this out.

export const SOURCE_TYPES = [
    { value: "OFFICIAL_EXAM_BODY", label: "Official exam body / issuer" },
    { value: "PUBLISHER", label: "Publisher (reviewer, textbook)" },
    { value: "TRAINING_PROVIDER", label: "Training provider / trainer" },
    { value: "INSTITUTION", label: "Our institution" },
    { value: "OPEN_RESOURCE", label: "Open resource (OER, Wikimedia)" },
    { value: "AUTHORED", label: "Written by our team" },
    { value: "OTHER", label: "Other" },
]

export const ACQUISITION_METHODS = [
    { value: "PUBLIC_DOWNLOAD", label: "Downloaded from the publisher's public site" },
    { value: "PROVIDED_BY_ISSUER", label: "Provided by the issuer" },
    { value: "PROVIDED_BY_INSTITUTION", label: "Provided by the institution" },
    { value: "PURCHASED", label: "Purchased" },
    { value: "AUTHORED", label: "Written by our team" },
    { value: "OTHER", label: "Other" },
]

export const AUTHENTICITY = [
    { value: "OFFICIAL_COPY", label: "Official copy from the issuer" },
    { value: "VERIFIED_AGAINST_OFFICIAL", label: "Checked against the official version" },
    { value: "OWN_WORK", label: "Our own work" },
    { value: "UNVERIFIED", label: "Not verified" },
]

export const USAGE_PERMISSIONS = [
    { value: "PUBLISHED_TERMS", label: "Allowed by the publisher's terms" },
    { value: "WRITTEN_PERMISSION", label: "Written permission from the rights holder" },
    { value: "OPEN_LICENCE", label: "Open licence (e.g. CC BY-SA)" },
    { value: "PUBLIC_DOMAIN", label: "Public domain" },
    { value: "OWN_WORK", label: "Our own work" },
    { value: "NOT_CLEARED", label: "Not cleared yet" },
]

const ALL = { SOURCE_TYPES, ACQUISITION_METHODS, AUTHENTICITY, USAGE_PERMISSIONS }

export function labelOf(list, value) {
    return (ALL[list] ?? list).find?.((option) => option.value === value)?.label ?? value ?? "Not recorded"
}

export const EMPTY_PROVENANCE = {
    sourceType: "",
    publisher: "",
    sourceUrl: "",
    acquisitionMethod: "",
    obtainedOn: "",
    authenticity: "",
    usagePermission: "",
    permissionNote: "",
}

/** What the permission note has to say, or null when it is optional. */
export function permissionNoteHint(permission) {
    if (permission === "OPEN_LICENCE") return "Which licence, e.g. CC BY-SA 4.0"
    if (permission === "PUBLISHED_TERMS") return "The terms page (address or title) that allows this use"
    if (permission === "WRITTEN_PERMISSION") return "Who gave permission, and when"
    return null
}

/** The first thing missing from one document's provenance, in plain words, or null. */
export function provenanceProblem(provenance, { forGeneration = true } = {}) {
    const p = provenance ?? EMPTY_PROVENANCE
    if (!p.sourceType) return "who produced it"
    if (p.sourceType !== "AUTHORED" && !p.publisher?.trim()) return "its publisher or issuer"
    if (!p.acquisitionMethod) return "how it was obtained"
    if (p.acquisitionMethod === "PUBLIC_DOWNLOAD" && !p.sourceUrl?.trim()) return "the address it was downloaded from"
    if (p.sourceUrl?.trim() && !/^https?:\/\/\S+$/i.test(p.sourceUrl.trim())) return "an address starting with http:// or https://"
    if (!p.authenticity) return "how it is known to be genuine"
    if (!p.usagePermission) return "on what basis REBYU may use it"
    if (permissionNoteHint(p.usagePermission) && !p.permissionNote?.trim()) {
        return permissionNoteHint(p.usagePermission).toLowerCase()
    }
    if (forGeneration && p.usagePermission === "NOT_CLEARED") return "permission to use it (not-cleared documents cannot be used)"
    return null
}

/** The first problem across all uploaded files, e.g. "Record its publisher for 'guide.pdf'." */
export function documentsProvenanceProblem(files, sources, options) {
    for (let index = 0; index < (files ?? []).length; index += 1) {
        const problem = provenanceProblem(sources?.[index], options)
        if (problem) return `Record ${problem} for "${files[index].name}".`
    }
    return null
}

/** The payload the backend expects: blanks become null. */
export function toProvenancePayload(provenance) {
    const p = provenance ?? EMPTY_PROVENANCE
    const text = (value) => (value?.trim() ? value.trim() : null)
    return {
        sourceType: p.sourceType || null,
        publisher: text(p.publisher),
        sourceUrl: text(p.sourceUrl),
        acquisitionMethod: p.acquisitionMethod || null,
        obtainedOn: p.obtainedOn || null,
        authenticity: p.authenticity || null,
        usagePermission: p.usagePermission || null,
        permissionNote: text(p.permissionNote),
    }
}

/** A stored document's provenance as form values. */
export function fromStoredDocument(document) {
    return {
        sourceType: document?.sourceType ?? "",
        publisher: document?.publisher ?? "",
        sourceUrl: document?.sourceUrl ?? "",
        acquisitionMethod: document?.acquisitionMethod ?? "",
        obtainedOn: document?.obtainedOn ?? "",
        authenticity: document?.authenticity ?? "",
        usagePermission: document?.usagePermission ?? "",
        permissionNote: document?.permissionNote ?? "",
    }
}
