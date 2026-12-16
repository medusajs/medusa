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
 *     required:
 *       - id
 *       - invoke
 *       - definition
 *       - compensate
 *       - depth
 *       - startedAt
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
 *           description: The step's step id.
 *         depends_on:
 *           type: array
 *           description: The step's depends on.
 *           items:
 *             type: string
 *             title: depends_on
 *             description: The depends on's details.
 *         attempts:
 *           type: number
 *           title: attempts
 *           description: The step's attempts.
 *         failures:
 *           type: number
 *           title: failures
 *           description: The step's failures.
 *         lastAttempt:
 *           type: number
 *           title: lastAttempt
 *           description: The step's lastattempt.
 *         timedOutAt:
 *           type: number
 *           title: timedOutAt
 *           description: The step's timedoutat.
 *   runId:
 *     type: string
 *     title: runId
 *     description: The execution's runid.
 *   startedAt:
 *     type: number
 *     title: startedAt
 *     description: The execution's startedat.
 *   timedOutAt:
 *     type: number
 *     title: timedOutAt
 *     description: The execution's timedoutat.
 *   cancelledAt:
 *     type: number
 *     title: cancelledAt
 *     description: The execution's cancelledat.
 * 
*/

