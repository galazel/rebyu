package com.capstone.rebyu.aigateway.dto;

import com.capstone.rebyu.aigateway.entity.KnowledgeDocument.AcquisitionMethod;
import com.capstone.rebyu.aigateway.entity.KnowledgeDocument.Authenticity;
import com.capstone.rebyu.aigateway.entity.KnowledgeDocument.SourceType;
import com.capstone.rebyu.aigateway.entity.KnowledgeDocument.UsagePermission;

import java.time.LocalDate;
import java.util.List;

/**
 * Where one reference document came from, how it was obtained, how it is known to be
 * genuine, and on what basis REBYU may use it. Sent with every upload that builds
 * certification content, one entry per file in upload order.
 */
public record DocumentProvenance(
        SourceType sourceType,
        String publisher,
        String sourceUrl,
        AcquisitionMethod acquisitionMethod,
        LocalDate obtainedOn,
        Authenticity authenticity,
        UsagePermission usagePermission,
        String permissionNote
) {

    /**
     * Throws {@link IllegalArgumentException} naming the file and the missing detail.
     *
     * @param forGeneration when true, a document that is not cleared for use is refused,
     *                      because everything generated is drawn from what is uploaded.
     */
    public void validate(String filename, boolean forGeneration) {
        String file = "'" + (filename == null ? "document" : filename) + "'";
        if (sourceType == null) throw missing(file, "who produced it");
        if (acquisitionMethod == null) throw missing(file, "how it was obtained");
        if (authenticity == null) throw missing(file, "how it is known to be genuine");
        if (usagePermission == null) throw missing(file, "on what basis REBYU may use it");
        if (sourceType != SourceType.AUTHORED && isBlank(publisher)) {
            throw missing(file, "its publisher or issuer");
        }
        if (acquisitionMethod == AcquisitionMethod.PUBLIC_DOWNLOAD && isBlank(sourceUrl)) {
            throw missing(file, "the address it was downloaded from");
        }
        if (!isBlank(sourceUrl) && !sourceUrl.trim().matches("(?i)https?://\\S+")) {
            throw new IllegalArgumentException("The source address of " + file + " must start with http:// or https://.");
        }
        if (obtainedOn != null && obtainedOn.isAfter(LocalDate.now())) {
            throw new IllegalArgumentException("The date " + file + " was obtained cannot be in the future.");
        }
        boolean needsNote = usagePermission == UsagePermission.OPEN_LICENCE
                || usagePermission == UsagePermission.PUBLISHED_TERMS
                || usagePermission == UsagePermission.WRITTEN_PERMISSION;
        if (needsNote && isBlank(permissionNote)) {
            throw missing(file, switch (usagePermission) {
                case OPEN_LICENCE -> "the licence it is under (for example CC BY-SA 4.0)";
                case PUBLISHED_TERMS -> "the terms that allow this use (a page address or title)";
                default -> "who gave permission and when";
            });
        }
        if (forGeneration && usagePermission == UsagePermission.NOT_CLEARED) {
            throw new IllegalArgumentException(file + " is not cleared for use. REBYU only generates "
                    + "content from documents it is permitted to use; remove it or record the permission.");
        }
    }

    /** One entry per file, in upload order; a missing list or a count mismatch is refused. */
    public static void validateAll(List<String> filenames, List<DocumentProvenance> provenance, boolean forGeneration) {
        if (filenames.isEmpty()) return;
        if (provenance == null || provenance.size() != filenames.size()) {
            throw new IllegalArgumentException(
                    "Record where each reference document came from and whether REBYU may use it "
                            + "(expected " + filenames.size() + ", got " + (provenance == null ? 0 : provenance.size()) + ").");
        }
        for (int i = 0; i < filenames.size(); i++) {
            DocumentProvenance entry = provenance.get(i);
            if (entry == null) throw missing("'" + filenames.get(i) + "'", "where it came from");
            entry.validate(filenames.get(i), forGeneration);
        }
    }

    public DocumentProvenance trimmed() {
        return new DocumentProvenance(sourceType, clean(publisher, 255), clean(sourceUrl, 1000),
                acquisitionMethod, obtainedOn, authenticity, usagePermission, clean(permissionNote, 4000));
    }

    private static IllegalArgumentException missing(String file, String what) {
        return new IllegalArgumentException("Record " + what + " for " + file + ".");
    }

    private static boolean isBlank(String value) {
        return value == null || value.isBlank();
    }

    private static String clean(String value, int max) {
        if (isBlank(value)) return null;
        String trimmed = value.trim();
        return trimmed.length() > max ? trimmed.substring(0, max) : trimmed;
    }
}
