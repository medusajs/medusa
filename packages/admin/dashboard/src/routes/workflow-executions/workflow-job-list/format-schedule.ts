import { HttpTypes } from "@medusajs/types"
import { TFunction } from "i18next"
import { formatDuration } from "../common/execution"

/**
 * A plain description of the schedule, for intervals and the most common cron
 * expressions. Others are shown as they are.
 */
export const formatSchedule = (
  t: TFunction,
  { cron, interval }: Pick<HttpTypes.AdminWorkflowJob, "cron" | "interval">
): string | null => {
  if (interval !== null) {
    return t("workflowExecutions.jobs.every", {
      duration: formatDuration(interval),
    })
  }
  const [minute, hour, day, month, weekday, ...rest] =
    cron?.trim().split(/\s+/) ?? []
  if (!weekday || rest.length || [day, month, weekday].some((f) => f !== "*")) {
    return null
  }
  if (minute === "*" && hour === "*") {
    return t("workflowExecutions.jobs.everyMinute")
  }
  const step = minute.match(/^\*\/(\d+)$/)
  if (step && hour === "*") {
    return 60 % Number(step[1]) === 0
      ? t("workflowExecutions.jobs.every", { duration: `${step[1]} min` })
      : null
  }
  if (!/^\d+$/.test(minute)) {
    return null
  }
  if (hour === "*") {
    return t("workflowExecutions.jobs.hourly", {
      minute: minute.padStart(2, "0"),
    })
  }
  return /^\d+$/.test(hour)
    ? t("workflowExecutions.jobs.daily", {
        time: `${hour.padStart(2, "0")}:${minute.padStart(2, "0")}`,
      })
    : null
}
