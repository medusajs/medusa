import type { WorkflowJobDTO } from "@medusajs/framework/types"
import type { Engine, ScheduleRecord } from "@medusajs/workflow-engine"

/**
 * The engine names scheduled runs after the time they were due.
 */
function lastRunAt(schedule: ScheduleRecord): Date | null {
  const prefix = `schedule:${schedule.workflowId}:`
  if (!schedule.lastTransactionId?.startsWith(prefix)) {
    return null
  }
  const date = new Date(schedule.lastTransactionId.slice(prefix.length))
  return isNaN(date.getTime()) ? null : date
}

export async function listJobs(engine: Engine): Promise<WorkflowJobDTO[]> {
  const schedules = await engine.listSchedules()
  const transactionIds = schedules.flatMap(
    ({ lastTransactionId }) => lastTransactionId ?? []
  )
  const [runs] = await engine.queryRuns({ transactionId: transactionIds })
  const lastRuns = new Map(
    runs.map((run) => [`${run.workflowId}:${run.transactionId}`, run])
  )

  return schedules.map((schedule) => {
    const run = lastRuns.get(
      `${schedule.workflowId}:${schedule.lastTransactionId}`
    )
    return {
      workflow_id: schedule.workflowId,
      cron: schedule.cron ?? null,
      interval: schedule.intervalMs ?? null,
      concurrency: schedule.concurrency,
      number_of_executions: schedule.numberOfExecutions ?? null,
      remaining_executions: schedule.remaining,
      next_run_at: schedule.nextFireAt,
      last_run_at: lastRunAt(schedule),
      last_execution: run ? { id: run.id, status: run.status } : null,
    }
  })
}
