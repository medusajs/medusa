/**
 * @schema AdminDiscardFailedEventsResponse
 * type: object
 * description: The details of the deleted events.
 * x-schemaName: AdminDiscardFailedEventsResponse
 * required:
 *   - ids
 *   - object
 *   - deleted
 * properties:
 *   ids:
 *     type: array
 *     description: The IDs of the deleted events.
 *     items:
 *       type: string
 *       title: ids
 *       description: A deleted event's ID.
 *   object:
 *     type: string
 *     title: object
 *     description: The name of the deleted object.
 *   deleted:
 *     type: boolean
 *     title: deleted
 *     description: Whether the events were deleted.
 * 
*/

