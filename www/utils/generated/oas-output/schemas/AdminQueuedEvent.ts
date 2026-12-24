/**
 * @schema AdminQueuedEvent
 * type: object
 * description: The event's events.
 * x-schemaName: AdminQueuedEvent
 * required:
 *   - created_at
 *   - due_at
 *   - id
 *   - name
 *   - attempts
 *   - max_attempts
 *   - ordering_key
 *   - state
 * properties:
 *   created_at:
 *     type: string
 *     format: date-time
 *     title: created_at
 *     description: The event's created at.
 *   due_at:
 *     type: string
 *     title: due_at
 *     description: The event's due at.
 *   id:
 *     type: string
 *     title: id
 *     description: The event's ID.
 *   name:
 *     type: string
 *     title: name
 *     description: The event's name.
 *   attempts:
 *     type: number
 *     title: attempts
 *     description: Failed attempts.
 *   max_attempts:
 *     type: number
 *     title: max_attempts
 *     description: The event's max attempts.
 *   ordering_key:
 *     type: string
 *     title: ordering_key
 *     description: The event's ordering key.
 *   state:
 *     type: string
 *     description: The event's state.
 *     enum:
 *       - ready
 *       - delivering
 *       - retrying
 *       - scheduled
 *       - blocked
 *       - held
 * 
*/

