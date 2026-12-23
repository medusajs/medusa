/**
 * @schema AdminWorkflowExecution
 * type: object
 * description: The workflows execution's details.
 * x-schemaName: AdminWorkflowExecution
 * required:
 *   - id
 *   - workflow_id
 *   - transaction_id
 *   - execution
 *   - context
 *   - state
 *   - created_at
 *   - updated_at
 * properties:
 *   id:
 *     type: string
 *     title: id
 *     description: The workflow execution's ID.
 *   workflow_id:
 *     type: string
 *     title: workflow_id
 *     description: The ID of the workflow.
 *   transaction_id:
 *     type: string
 *     title: transaction_id
 *     description: The workflow execution's transaction ID.
 *   execution:
 *     $ref: "#/components/schemas/AdminWorkflowExecutionExecution"
 *   context:
 *     $ref: "#/components/schemas/WorkflowExecutionContext"
 *   state:
 *     type: string
 *     description: The workflow execution's state.
 *     enum:
 *       - not_started
 *       - invoking
 *       - waiting_to_compensate
 *       - compensating
 *       - done
 *       - reverted
 *       - failed
 *   created_at:
 *     type: string
 *     format: date-time
 *     title: created_at
 *     description: The date the workflow execution was created.
 *   updated_at:
 *     type: string
 *     format: date-time
 *     title: updated_at
 *     description: The date the workflow execution was updated.
 *   deleted_at:
 *     type: string
 *     format: date-time
 *     title: deleted_at
 *     description: The date the workflow execution was deleted.
 *   run_id:
 *     type: string
 *     title: run_id
 *     description: The workflow execution's run ID.
 *   status:
 *     type: string
 *     description: |-
 *       The status of the workflow execution. Unlike `state`, it tells running from
 *       waiting and reverted from cancelled. Only available when the
 *       `workflow_engine_v2` feature flag is enabled, like the fields below.
 *     enum:
 *       - succeeded
 *       - failed
 *       - pending
 *       - running
 *       - waiting
 *       - compensating
 *       - compensated
 *       - cancelled
 *   result:
 *     description: What the workflow returned.
 *   finished_at:
 *     type: string
 *     title: finished_at
 *     description: The date the workflow execution finished.
 *     format: date-time
 *   retain_until:
 *     type: string
 *     title: retain_until
 *     description: The date the finished workflow execution is deleted.
 *     format: date-time
 *   parent_run_id:
 *     type: string
 *     title: parent_run_id
 *     description: The ID of the workflow execution that started this one.
 *   parent_step_id:
 *     type: string
 *     title: parent_step_id
 *     description: The ID of the step that started this workflow execution.
 * 
*/

