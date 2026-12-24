/**
 * @schema AdminQueuedEvent
 * type: object
 * description: The queued event's details.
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
 *     description: The date the event was created.
 *   due_at:
 *     type: string
 *     title: due_at
 *     description: The date a `ready` event became due, or the date a `retrying` or `scheduled` event will be due. It's `null` for other states.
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
 *     description: The number of failed attempts.
 *   max_attempts:
 *     type: number
 *     title: max_attempts
 *     description: The maximum number of delivery attempts.
 *   ordering_key:
 *     type: string
 *     title: ordering_key
 *     description: The event's ordering key. Events with the same ordering key are delivered one at a time, in order.
 *   state:
 *     type: string
 *     description: The event's state. `delivering` means its subscribers are running, `ready` means it's waiting for a free worker, `retrying` means it's waiting for its next attempt, `scheduled` means it's delayed to a later time, `blocked` means it's waiting for an earlier event with the same ordering key, and `held` means it's waiting for the release of its group, such as when its workflow finishes.
 *     enum:
 *       - ready
 *       - delivering
 *       - retrying
 *       - scheduled
 *       - blocked
 *       - held
 * 
*/

