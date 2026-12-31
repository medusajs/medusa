/**
 * @schema AdminWorkflowExecutionExecution
 * type: object
 * description: The workflow execution's steps details.
 * x-schemaName: AdminWorkflowExecutionExecution
 * required:
 *   - steps
 * properties:
 *   steps:
 *     type: object
 *     description: The execution's steps. Each object key is a step ID, and the value is the object whose properties are shown below.
 *     additionalProperties:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           title: id
 *           description: The step's ID.
 *         invoke:
 *           $ref: "#/components/schemas/WorkflowExecutionFn"
 *         definition:
 *           $ref: "#/components/schemas/WorkflowExecutionDefinition"
 *         compensate:
 *           $ref: "#/components/schemas/WorkflowExecutionFn"
 *         depth:
 *           type: number
 *           title: depth
 *           description: The step's depth in the workflow's execution.
 *         startedAt:
 *           type: number
 *           title: startedAt
 *           description: The timestamp the step started executing.
 *         step_id:
 *           type: string
 *           title: step_id
 *           description: The ID of the step, as defined in the workflow.
 *         depends_on:
 *           type: array
 *           description: The IDs of the steps this step runs after. Empty for the first steps.
 *           items:
 *             type: string
 *             title: depends_on
 *             description: The ID of a step this step runs after.
 *         attempts:
 *           type: number
 *           title: attempts
 *           description: The number of times the step was attempted.
 *         failures:
 *           type: number
 *           title: failures
 *           description: The number of failed attempts of the step.
 *         lastAttempt:
 *           type: number
 *           title: lastAttempt
 *           description: The date the step's latest attempt was started, in milliseconds.
 *         timedOutAt:
 *           type: number
 *           title: timedOutAt
 *           description: The date the step timed out, in milliseconds. Only set when the step timed out.
 *         status:
 *           type: string
 *           description: |-
 *             The status of the step. Only set when the `workflow_engine_v2` feature
 *             flag is enabled.
 *           enum:
 *             - succeeded
 *             - failed
 *             - pending
 *             - running
 *             - waiting
 *             - compensating
 *             - compensated
 *             - skipped
 *             - retry_scheduled
 *             - timed_out
 *             - compensation_failed
 *         finishedAt:
 *           type: number
 *           title: finishedAt
 *           description: The date the step's latest attempt finished, in milliseconds. Only set when the `workflow_engine_v2` feature flag is enabled.
 *         error_message:
 *           type: string
 *           title: error_message
 *           description: The message of the error the step's latest attempt failed with. Only set when the `workflow_engine_v2` feature flag is enabled.
 *       required:
 *         - id
 *         - invoke
 *         - definition
 *         - compensate
 *         - depth
 *         - startedAt
 *   runId:
 *     type: string
 *     title: runId
 *     description: The ID of the workflow execution's run.
 *   startedAt:
 *     type: number
 *     title: startedAt
 *     description: The date the workflow execution started, in milliseconds.
 *   timedOutAt:
 *     type: number
 *     title: timedOutAt
 *     description: The date the workflow execution timed out, in milliseconds. Only set when the workflow execution timed out.
 *   cancelledAt:
 *     type: number
 *     title: cancelledAt
 *     description: The date cancelling the workflow execution was requested, in milliseconds.
 * 
*/

