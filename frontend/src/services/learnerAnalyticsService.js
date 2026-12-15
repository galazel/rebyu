import { base } from "./base"

export {
  getLearnerPortalData,
  readLearnerPortalSnapshot,
  writeLearnerPortalSnapshot,
} from "./learnerService.js"

/* `to` is inclusive. The window scopes attempts and the figures drawn from
   them; mastery, readiness and lesson completion are running estimates with no
   stored history, so they come back current and `window` says so. */
export async function getProgressAnalytics(certificationId, { from, to } = {}) {
  const params = new URLSearchParams()
  if (from) params.set("from", from)
  if (to) params.set("to", to)
  const query = params.toString()
  return base(`learners/me/certifications/${certificationId}/progress-analytics${query ? `?${query}` : ""}`)
}

export const PROGRESS_ANALYTICS_PARAM = "certification"

export const NEW_STUDY_PLAN_PARAM = "plan"

export function progressAnalyticsQueryKey(certificationId) {
  return ["learner-progress-analytics", certificationId]
}

export const PROGRESS_ANALYTICS_STALE_TIME = 30_000


export async function getLearnerMastery(learnerId, lessonIds) {
  const params = new URLSearchParams({ learnerId: String(learnerId) })
  for (const lessonId of lessonIds ?? []) {
    params.append("lessonId", String(lessonId))
  }
  return base(`learner/analytics/mastery?${params.toString()}`)
}

export async function getCertificationPriorities(learnerId, certificationId) {
  return base(
    `learner/analytics/priorities/certifications/${certificationId}?learnerId=${learnerId}`
  )
}

export async function getCertificationConfidence(learnerId, certificationId) {
  return base(
    `learner/analytics/confidence/certifications/${certificationId}?learnerId=${learnerId}`
  )
}

export async function getReadiness(payload) {
  return base("learner/analytics/readiness", { method: "POST", data: payload })
}

export async function getMasteryHistory(certificationId) {
  return base(`bkt/me/history/${certificationId}`)
}

export async function getMyMastery(lessonIds) {
  const params = new URLSearchParams()
  if (lessonIds?.length) {
    for (const lessonId of lessonIds) {
      params.append("lessonId", String(lessonId))
    }
    return base(`bkt/me/mastery?${params.toString()}`)
  }
  return base("bkt/me/mastery")
}

export async function getMyPriorities(certificationId) {
  return base(`bkt/me/lessons/${certificationId}`)
}

export async function getMyConfidence(certificationId) {
  return base(`bkt/me/confidence/${certificationId}`)
}


export const PRIORITY_META = {
  CRITICAL_PRIORITY: { label: "Critical Priority", tone: "critical", rank: 7 },
  HIGH_PRIORITY: { label: "High Priority", tone: "high", rank: 6 },
  MEDIUM_PRIORITY: { label: "Medium Priority", tone: "medium", rank: 5 },
  LOW_PRIORITY: { label: "Low Priority", tone: "low", rank: 4 },
  NEEDS_REASSESSMENT: { label: "Needs Reassessment", tone: "reassess", rank: 3 },
  NOT_ENOUGH_DATA: { label: "Not Enough Data", tone: "muted", rank: 2 },
  ON_TRACK: { label: "On Track", tone: "ontrack", rank: 1 },
  STRONG: { label: "Strong Area", tone: "strong", rank: 0 },
}

export function comparePriority(a, b) {
  const ra = PRIORITY_META[a?.priorityTag]?.rank ?? -1
  const rb = PRIORITY_META[b?.priorityTag]?.rank ?? -1
  if (ra !== rb) return rb - ra
  return (b?.priorityScore ?? 0) - (a?.priorityScore ?? 0)
}

export function flattenPriorityAreas(hierarchy) {
  const areas = []
  for (const major of hierarchy?.majorCategories ?? []) {
    areas.push({
      categoryType: "MAJOR",
      categoryId: major.majorCategoryId,
      title: major.title,
      priorityTag: major.priorityTag,
      priorityScore: major.priorityScore,
      primaryReason: major.primaryReason,
    })
    for (const middle of major.middleCategories ?? []) {
      areas.push({
        categoryType: "MIDDLE",
        categoryId: middle.middleCategoryId,
        title: middle.title,
        priorityTag: middle.priorityTag,
        priorityScore: middle.priorityScore,
        primaryReason: middle.primaryReason,
      })
      for (const lesson of middle.lessons ?? []) {
        areas.push({
          categoryType: "LESSON",
          categoryId: lesson.lessonId,
          title: lesson.lessonTitle,
          priorityTag: lesson.priorityTag,
          priorityScore: lesson.priorityScore,
          primaryReason: lesson.primaryReason,
          masteryProbability: lesson.masteryProbability,
          recommendedAction: lesson.recommendedAction,
        })
      }
    }
  }
  return areas
}
