/**
 * @schema AdminDiscardFailedEvents
 * type: object
 * description: The failed events to discard.
 * x-schemaName: AdminDiscardFailedEvents
 * required:
 *   - ids
 * properties:
 *   ids:
 *     type: array
 *     description: The IDs of the failed events to delete. You can pass up to 500 IDs.
 *     items:
 *       type: string
 *       title: ids
 *       description: A failed event's ID.
 * 
*/

