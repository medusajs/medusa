/**
 * @oas [post] /admin/customers/export
 * operationId: PostCustomersExport
 * summary: Export Customers
 * description: |
 *   Start a customer export process to retrieve a file of exported customers. Use the query parameters to filter the exported customers and select the fields to include.
 * 
 *   You'll receive in the response the transaction ID of the workflow generating the file. To check the status of the execution, send a GET request to `/admin/workflows-executions/export-customers/:transaction-id`.
 * 
 *   Once the execution finishes successfully, a notification is created for the export. You can retrieve the notifications using the `/admin/notification` API route to retrieve the file's download URL.
 * x-authenticated: true
 * parameters:
 *   - name: groups
 *     in: query
 *     required: false
 *     schema:
 *       oneOf:
 *         - type: string
 *           title: groups
 *           description: Filter by a customer group's ID to retrieve customers that belong to it.
 *         - $ref: "#/components/schemas/CustomerGroupInCustomerFilters"
 *         - type: array
 *           description: Filter by customer group IDs to retrieve customers that belong to them.
 *           items:
 *             type: string
 *             title: groups
 *             description: The customer group's ID.
 *   - name: has_account
 *     in: query
 *     description: Filter by whether the customer is registered.
 *     required: false
 *     schema:
 *       type: boolean
 *       title: has_account
 *       description: Filter by whether the customer is registered.
 *   - name: q
 *     in: query
 *     description: Search term to filter the customer's searchable properties by.
 *     required: false
 *     schema:
 *       type: string
 *       title: q
 *       description: Search term to filter the customer's searchable properties by.
 *   - name: id
 *     in: query
 *     required: false
 *     schema:
 *       oneOf:
 *         - type: string
 *           title: id
 *           description: Filter by a customer's ID.
 *         - type: array
 *           description: Filter by customer IDs.
 *           items:
 *             type: string
 *             title: id
 *             description: A customer's ID.
 *         - type: object
 *           properties:
 *             $and:
 *               type: array
 *               description: Join query parameters with an AND condition. Each object's content is the same type as the expected query parameters.
 *               items:
 *                 type: object
 *             $or:
 *               type: array
 *               description: Join query parameters with an OR condition. Each object's content is the same type as the expected query parameters.
 *               items:
 *                 type: object
 *             $eq:
 *               oneOf:
 *                 - type: string
 *                   title: $eq
 *                   description: Filter by exact value.
 *                 - type: array
 *                   title: $eq
 *                   description: Filter by exact value.
 *                   items:
 *                     type: string
 *             $ne:
 *               type: string
 *               title: $ne
 *               description: Filter by not equal to the given value.
 *             $in:
 *               type: array
 *               title: $in
 *               description: Filter by values included in the given array.
 *               items:
 *                 type: string
 *             $nin:
 *               type: array
 *               title: $nin
 *               description: Filter by values not included in the given array.
 *               items:
 *                 type: string
 *             $not:
 *               oneOf:
 *                 - type: string
 *                   title: $not
 *                   description: Filter by not equal to the given value.
 *                 - type: object
 *                   title: $not
 *                   description: Filter by values not matching the conditions in this parameter.
 *                 - type: array
 *                   title: $not
 *                   description: Filter by values not matching the conditions in this parameter.
 *                   items:
 *                     type: string
 *             $gt:
 *               type: string
 *               title: $gt
 *               description: Filter by values greater than the given value.
 *             $gte:
 *               type: string
 *               title: $gte
 *               description: Filter by values greater than or equal to the given value.
 *             $lt:
 *               type: string
 *               title: $lt
 *               description: Filter by values less than the given value.
 *             $lte:
 *               type: string
 *               title: $lte
 *               description: Filter by values less than or equal to the given value.
 *             $like:
 *               type: string
 *               title: $like
 *               description: Apply a `like` filter. Useful for strings only.
 *             $re:
 *               type: string
 *               title: $re
 *               description: Apply a regex filter. Useful for strings only.
 *             $ilike:
 *               type: string
 *               title: $ilike
 *               description: Apply a case-insensitive `like` filter. Useful for strings only.
 *             $fulltext:
 *               type: string
 *               title: $fulltext
 *               description: Filter to apply on full-text properties.
 *             $overlap:
 *               type: array
 *               title: $overlap
 *               description: Filter to apply on array properties to find overlapping values.
 *               items:
 *                 type: string
 *             $contains:
 *               type: array
 *               title: $contains
 *               description: Filter to apply on array properties to find contained values.
 *               items:
 *                 type: string
 *             $contained:
 *               type: array
 *               title: $contained
 *               description: Filter to apply on array properties to find contained values.
 *               items:
 *                 type: string
 *             $exists:
 *               type: boolean
 *               title: $exists
 *               description: Filter by whether a value exists or not.
 *           title: id
 *           description: Filter by conditions on the customer's ID.
 *   - name: email
 *     in: query
 *     required: false
 *     schema:
 *       oneOf:
 *         - type: string
 *           title: email
 *           description: Filter by a customer email.
 *           format: email
 *         - type: array
 *           description: Filter by customer emails.
 *           items:
 *             type: string
 *             title: email
 *             description: A customer's email.
 *             format: email
 *         - type: object
 *           properties:
 *             $and:
 *               type: array
 *               description: Join query parameters with an AND condition. Each object's content is the same type as the expected query parameters.
 *               items:
 *                 type: object
 *             $or:
 *               type: array
 *               description: Join query parameters with an OR condition. Each object's content is the same type as the expected query parameters.
 *               items:
 *                 type: object
 *             $eq:
 *               oneOf:
 *                 - type: string
 *                   title: $eq
 *                   description: Filter by exact value.
 *                 - type: array
 *                   title: $eq
 *                   description: Filter by exact value.
 *                   items:
 *                     type: string
 *             $ne:
 *               type: string
 *               title: $ne
 *               description: Filter by not equal to the given value.
 *             $in:
 *               type: array
 *               title: $in
 *               description: Filter by values included in the given array.
 *               items:
 *                 type: string
 *             $nin:
 *               type: array
 *               title: $nin
 *               description: Filter by values not included in the given array.
 *               items:
 *                 type: string
 *             $not:
 *               oneOf:
 *                 - type: string
 *                   title: $not
 *                   description: Filter by not equal to the given value.
 *                 - type: object
 *                   title: $not
 *                   description: Filter by values not matching the conditions in this parameter.
 *                 - type: array
 *                   title: $not
 *                   description: Filter by values not matching the conditions in this parameter.
 *                   items:
 *                     type: string
 *             $gt:
 *               type: string
 *               title: $gt
 *               description: Filter by values greater than the given value.
 *             $gte:
 *               type: string
 *               title: $gte
 *               description: Filter by values greater than or equal to the given value.
 *             $lt:
 *               type: string
 *               title: $lt
 *               description: Filter by values less than the given value.
 *             $lte:
 *               type: string
 *               title: $lte
 *               description: Filter by values less than or equal to the given value.
 *             $like:
 *               type: string
 *               title: $like
 *               description: Apply a `like` filter. Useful for strings only.
 *             $re:
 *               type: string
 *               title: $re
 *               description: Apply a regex filter. Useful for strings only.
 *             $ilike:
 *               type: string
 *               title: $ilike
 *               description: Apply a case-insensitive `like` filter. Useful for strings only.
 *             $fulltext:
 *               type: string
 *               title: $fulltext
 *               description: Filter to apply on full-text properties.
 *             $overlap:
 *               type: array
 *               title: $overlap
 *               description: Filter to apply on array properties to find overlapping values.
 *               items:
 *                 type: string
 *             $contains:
 *               type: array
 *               title: $contains
 *               description: Filter to apply on array properties to find contained values.
 *               items:
 *                 type: string
 *             $contained:
 *               type: array
 *               title: $contained
 *               description: Filter to apply on array properties to find contained values.
 *               items:
 *                 type: string
 *             $exists:
 *               type: boolean
 *               title: $exists
 *               description: Filter by whether a value exists or not.
 *           title: email
 *           description: Filter by conditions on the customer's email.
 *   - name: company_name
 *     in: query
 *     required: false
 *     schema:
 *       oneOf:
 *         - type: string
 *           title: company_name
 *           description: Filter by a customer's company name.
 *         - type: array
 *           description: Filter by customer company names.
 *           items:
 *             type: string
 *             title: company_name
 *             description: A customer's company name.
 *         - type: object
 *           properties:
 *             $and:
 *               type: array
 *               description: Join query parameters with an AND condition. Each object's content is the same type as the expected query parameters.
 *               items:
 *                 type: object
 *             $or:
 *               type: array
 *               description: Join query parameters with an OR condition. Each object's content is the same type as the expected query parameters.
 *               items:
 *                 type: object
 *             $eq:
 *               oneOf:
 *                 - type: string
 *                   title: $eq
 *                   description: Filter by exact value.
 *                 - type: array
 *                   title: $eq
 *                   description: Filter by exact value.
 *                   items:
 *                     type: string
 *             $ne:
 *               type: string
 *               title: $ne
 *               description: Filter by not equal to the given value.
 *             $in:
 *               type: array
 *               title: $in
 *               description: Filter by values included in the given array.
 *               items:
 *                 type: string
 *             $nin:
 *               type: array
 *               title: $nin
 *               description: Filter by values not included in the given array.
 *               items:
 *                 type: string
 *             $not:
 *               oneOf:
 *                 - type: string
 *                   title: $not
 *                   description: Filter by not equal to the given value.
 *                 - type: object
 *                   title: $not
 *                   description: Filter by values not matching the conditions in this parameter.
 *                 - type: array
 *                   title: $not
 *                   description: Filter by values not matching the conditions in this parameter.
 *                   items:
 *                     type: string
 *             $gt:
 *               type: string
 *               title: $gt
 *               description: Filter by values greater than the given value.
 *             $gte:
 *               type: string
 *               title: $gte
 *               description: Filter by values greater than or equal to the given value.
 *             $lt:
 *               type: string
 *               title: $lt
 *               description: Filter by values less than the given value.
 *             $lte:
 *               type: string
 *               title: $lte
 *               description: Filter by values less than or equal to the given value.
 *             $like:
 *               type: string
 *               title: $like
 *               description: Apply a `like` filter. Useful for strings only.
 *             $re:
 *               type: string
 *               title: $re
 *               description: Apply a regex filter. Useful for strings only.
 *             $ilike:
 *               type: string
 *               title: $ilike
 *               description: Apply a case-insensitive `like` filter. Useful for strings only.
 *             $fulltext:
 *               type: string
 *               title: $fulltext
 *               description: Filter to apply on full-text properties.
 *             $overlap:
 *               type: array
 *               title: $overlap
 *               description: Filter to apply on array properties to find overlapping values.
 *               items:
 *                 type: string
 *             $contains:
 *               type: array
 *               title: $contains
 *               description: Filter to apply on array properties to find contained values.
 *               items:
 *                 type: string
 *             $contained:
 *               type: array
 *               title: $contained
 *               description: Filter to apply on array properties to find contained values.
 *               items:
 *                 type: string
 *             $exists:
 *               type: boolean
 *               title: $exists
 *               description: Filter by whether a value exists or not.
 *           title: company_name
 *           description: Filter by conditions on the customer's company name.
 *   - name: first_name
 *     in: query
 *     required: false
 *     schema:
 *       oneOf:
 *         - type: string
 *           title: first_name
 *           description: Filter by a customer's first name.
 *         - type: array
 *           description: Filter by customer first names.
 *           items:
 *             type: string
 *             title: first_name
 *             description: A customer's first name.
 *         - type: object
 *           properties:
 *             $and:
 *               type: array
 *               description: Join query parameters with an AND condition. Each object's content is the same type as the expected query parameters.
 *               items:
 *                 type: object
 *             $or:
 *               type: array
 *               description: Join query parameters with an OR condition. Each object's content is the same type as the expected query parameters.
 *               items:
 *                 type: object
 *             $eq:
 *               oneOf:
 *                 - type: string
 *                   title: $eq
 *                   description: Filter by exact value.
 *                 - type: array
 *                   title: $eq
 *                   description: Filter by exact value.
 *                   items:
 *                     type: string
 *             $ne:
 *               type: string
 *               title: $ne
 *               description: Filter by not equal to the given value.
 *             $in:
 *               type: array
 *               title: $in
 *               description: Filter by values included in the given array.
 *               items:
 *                 type: string
 *             $nin:
 *               type: array
 *               title: $nin
 *               description: Filter by values not included in the given array.
 *               items:
 *                 type: string
 *             $not:
 *               oneOf:
 *                 - type: string
 *                   title: $not
 *                   description: Filter by not equal to the given value.
 *                 - type: object
 *                   title: $not
 *                   description: Filter by values not matching the conditions in this parameter.
 *                 - type: array
 *                   title: $not
 *                   description: Filter by values not matching the conditions in this parameter.
 *                   items:
 *                     type: string
 *             $gt:
 *               type: string
 *               title: $gt
 *               description: Filter by values greater than the given value.
 *             $gte:
 *               type: string
 *               title: $gte
 *               description: Filter by values greater than or equal to the given value.
 *             $lt:
 *               type: string
 *               title: $lt
 *               description: Filter by values less than the given value.
 *             $lte:
 *               type: string
 *               title: $lte
 *               description: Filter by values less than or equal to the given value.
 *             $like:
 *               type: string
 *               title: $like
 *               description: Apply a `like` filter. Useful for strings only.
 *             $re:
 *               type: string
 *               title: $re
 *               description: Apply a regex filter. Useful for strings only.
 *             $ilike:
 *               type: string
 *               title: $ilike
 *               description: Apply a case-insensitive `like` filter. Useful for strings only.
 *             $fulltext:
 *               type: string
 *               title: $fulltext
 *               description: Filter to apply on full-text properties.
 *             $overlap:
 *               type: array
 *               title: $overlap
 *               description: Filter to apply on array properties to find overlapping values.
 *               items:
 *                 type: string
 *             $contains:
 *               type: array
 *               title: $contains
 *               description: Filter to apply on array properties to find contained values.
 *               items:
 *                 type: string
 *             $contained:
 *               type: array
 *               title: $contained
 *               description: Filter to apply on array properties to find contained values.
 *               items:
 *                 type: string
 *             $exists:
 *               type: boolean
 *               title: $exists
 *               description: Filter by whether a value exists or not.
 *           title: first_name
 *           description: Filter by conditions on the customer's first name.
 *   - name: last_name
 *     in: query
 *     required: false
 *     schema:
 *       oneOf:
 *         - type: string
 *           title: last_name
 *           description: Filter by a customer's last name.
 *         - type: array
 *           description: Filter by customer last names.
 *           items:
 *             type: string
 *             title: last_name
 *             description: A customer's last name.
 *         - type: object
 *           properties:
 *             $and:
 *               type: array
 *               description: Join query parameters with an AND condition. Each object's content is the same type as the expected query parameters.
 *               items:
 *                 type: object
 *             $or:
 *               type: array
 *               description: Join query parameters with an OR condition. Each object's content is the same type as the expected query parameters.
 *               items:
 *                 type: object
 *             $eq:
 *               oneOf:
 *                 - type: string
 *                   title: $eq
 *                   description: Filter by exact value.
 *                 - type: array
 *                   title: $eq
 *                   description: Filter by exact value.
 *                   items:
 *                     type: string
 *             $ne:
 *               type: string
 *               title: $ne
 *               description: Filter by not equal to the given value.
 *             $in:
 *               type: array
 *               title: $in
 *               description: Filter by values included in the given array.
 *               items:
 *                 type: string
 *             $nin:
 *               type: array
 *               title: $nin
 *               description: Filter by values not included in the given array.
 *               items:
 *                 type: string
 *             $not:
 *               oneOf:
 *                 - type: string
 *                   title: $not
 *                   description: Filter by not equal to the given value.
 *                 - type: object
 *                   title: $not
 *                   description: Filter by values not matching the conditions in this parameter.
 *                 - type: array
 *                   title: $not
 *                   description: Filter by values not matching the conditions in this parameter.
 *                   items:
 *                     type: string
 *             $gt:
 *               type: string
 *               title: $gt
 *               description: Filter by values greater than the given value.
 *             $gte:
 *               type: string
 *               title: $gte
 *               description: Filter by values greater than or equal to the given value.
 *             $lt:
 *               type: string
 *               title: $lt
 *               description: Filter by values less than the given value.
 *             $lte:
 *               type: string
 *               title: $lte
 *               description: Filter by values less than or equal to the given value.
 *             $like:
 *               type: string
 *               title: $like
 *               description: Apply a `like` filter. Useful for strings only.
 *             $re:
 *               type: string
 *               title: $re
 *               description: Apply a regex filter. Useful for strings only.
 *             $ilike:
 *               type: string
 *               title: $ilike
 *               description: Apply a case-insensitive `like` filter. Useful for strings only.
 *             $fulltext:
 *               type: string
 *               title: $fulltext
 *               description: Filter to apply on full-text properties.
 *             $overlap:
 *               type: array
 *               title: $overlap
 *               description: Filter to apply on array properties to find overlapping values.
 *               items:
 *                 type: string
 *             $contains:
 *               type: array
 *               title: $contains
 *               description: Filter to apply on array properties to find contained values.
 *               items:
 *                 type: string
 *             $contained:
 *               type: array
 *               title: $contained
 *               description: Filter to apply on array properties to find contained values.
 *               items:
 *                 type: string
 *             $exists:
 *               type: boolean
 *               title: $exists
 *               description: Filter by whether a value exists or not.
 *           title: last_name
 *           description: Filter by conditions on the customer's last name.
 *   - name: created_by
 *     in: query
 *     required: false
 *     schema:
 *       oneOf:
 *         - type: string
 *           title: created_by
 *           description: Filter by a user ID to retrieve the customers they created.
 *         - type: array
 *           description: Filter by user IDs to retrieve customers they created.
 *           items:
 *             type: string
 *             title: created_by
 *             description: A user's ID.
 *         - type: object
 *           properties:
 *             $and:
 *               type: array
 *               description: Join query parameters with an AND condition. Each object's content is the same type as the expected query parameters.
 *               items:
 *                 type: object
 *             $or:
 *               type: array
 *               description: Join query parameters with an OR condition. Each object's content is the same type as the expected query parameters.
 *               items:
 *                 type: object
 *             $eq:
 *               oneOf:
 *                 - type: string
 *                   title: $eq
 *                   description: Filter by exact value.
 *                 - type: array
 *                   title: $eq
 *                   description: Filter by exact value.
 *                   items:
 *                     type: string
 *             $ne:
 *               type: string
 *               title: $ne
 *               description: Filter by not equal to the given value.
 *             $in:
 *               type: array
 *               title: $in
 *               description: Filter by values included in the given array.
 *               items:
 *                 type: string
 *             $nin:
 *               type: array
 *               title: $nin
 *               description: Filter by values not included in the given array.
 *               items:
 *                 type: string
 *             $not:
 *               oneOf:
 *                 - type: string
 *                   title: $not
 *                   description: Filter by not equal to the given value.
 *                 - type: object
 *                   title: $not
 *                   description: Filter by values not matching the conditions in this parameter.
 *                 - type: array
 *                   title: $not
 *                   description: Filter by values not matching the conditions in this parameter.
 *                   items:
 *                     type: string
 *             $gt:
 *               type: string
 *               title: $gt
 *               description: Filter by values greater than the given value.
 *             $gte:
 *               type: string
 *               title: $gte
 *               description: Filter by values greater than or equal to the given value.
 *             $lt:
 *               type: string
 *               title: $lt
 *               description: Filter by values less than the given value.
 *             $lte:
 *               type: string
 *               title: $lte
 *               description: Filter by values less than or equal to the given value.
 *             $like:
 *               type: string
 *               title: $like
 *               description: Apply a `like` filter. Useful for strings only.
 *             $re:
 *               type: string
 *               title: $re
 *               description: Apply a regex filter. Useful for strings only.
 *             $ilike:
 *               type: string
 *               title: $ilike
 *               description: Apply a case-insensitive `like` filter. Useful for strings only.
 *             $fulltext:
 *               type: string
 *               title: $fulltext
 *               description: Filter to apply on full-text properties.
 *             $overlap:
 *               type: array
 *               title: $overlap
 *               description: Filter to apply on array properties to find overlapping values.
 *               items:
 *                 type: string
 *             $contains:
 *               type: array
 *               title: $contains
 *               description: Filter to apply on array properties to find contained values.
 *               items:
 *                 type: string
 *             $contained:
 *               type: array
 *               title: $contained
 *               description: Filter to apply on array properties to find contained values.
 *               items:
 *                 type: string
 *             $exists:
 *               type: boolean
 *               title: $exists
 *               description: Filter by whether a value exists or not.
 *           title: created_by
 *           description: Filter by conditions on the user ID that created the customer.
 *   - name: created_at
 *     in: query
 *     description: Filter by the customer's creation date.
 *     required: false
 *     schema:
 *       type: object
 *       properties:
 *         $and:
 *           type: array
 *           description: Join query parameters with an AND condition. Each object's content is the same type as the expected query parameters.
 *           items:
 *             type: object
 *         $or:
 *           type: array
 *           description: Join query parameters with an OR condition. Each object's content is the same type as the expected query parameters.
 *           items:
 *             type: object
 *         $eq:
 *           oneOf:
 *             - type: string
 *               title: $eq
 *               description: Filter by exact value.
 *             - type: array
 *               title: $eq
 *               description: Filter by exact value.
 *               items:
 *                 type: string
 *         $ne:
 *           type: string
 *           title: $ne
 *           description: Filter by not equal to the given value.
 *         $in:
 *           type: array
 *           title: $in
 *           description: Filter by values included in the given array.
 *           items:
 *             type: string
 *         $nin:
 *           type: array
 *           title: $nin
 *           description: Filter by values not included in the given array.
 *           items:
 *             type: string
 *         $not:
 *           oneOf:
 *             - type: string
 *               title: $not
 *               description: Filter by not equal to the given value.
 *             - type: object
 *               title: $not
 *               description: Filter by values not matching the conditions in this parameter.
 *             - type: array
 *               title: $not
 *               description: Filter by values not matching the conditions in this parameter.
 *               items:
 *                 type: string
 *         $gt:
 *           type: string
 *           title: $gt
 *           description: Filter by values greater than the given value.
 *         $gte:
 *           type: string
 *           title: $gte
 *           description: Filter by values greater than or equal to the given value.
 *         $lt:
 *           type: string
 *           title: $lt
 *           description: Filter by values less than the given value.
 *         $lte:
 *           type: string
 *           title: $lte
 *           description: Filter by values less than or equal to the given value.
 *         $like:
 *           type: string
 *           title: $like
 *           description: Apply a `like` filter. Useful for strings only.
 *         $re:
 *           type: string
 *           title: $re
 *           description: Apply a regex filter. Useful for strings only.
 *         $ilike:
 *           type: string
 *           title: $ilike
 *           description: Apply a case-insensitive `like` filter. Useful for strings only.
 *         $fulltext:
 *           type: string
 *           title: $fulltext
 *           description: Filter to apply on full-text properties.
 *         $overlap:
 *           type: array
 *           title: $overlap
 *           description: Filter to apply on array properties to find overlapping values.
 *           items:
 *             type: string
 *         $contains:
 *           type: array
 *           title: $contains
 *           description: Filter to apply on array properties to find contained values.
 *           items:
 *             type: string
 *         $contained:
 *           type: array
 *           title: $contained
 *           description: Filter to apply on array properties to find contained values.
 *           items:
 *             type: string
 *         $exists:
 *           type: boolean
 *           title: $exists
 *           description: Filter by whether a value exists or not.
 *       title: created_at
 *       description: Filter by the customer's creation date.
 *   - name: updated_at
 *     in: query
 *     description: Filter by the customer's update date.
 *     required: false
 *     schema:
 *       type: object
 *       properties:
 *         $and:
 *           type: array
 *           description: Join query parameters with an AND condition. Each object's content is the same type as the expected query parameters.
 *           items:
 *             type: object
 *         $or:
 *           type: array
 *           description: Join query parameters with an OR condition. Each object's content is the same type as the expected query parameters.
 *           items:
 *             type: object
 *         $eq:
 *           oneOf:
 *             - type: string
 *               title: $eq
 *               description: Filter by exact value.
 *             - type: array
 *               title: $eq
 *               description: Filter by exact value.
 *               items:
 *                 type: string
 *         $ne:
 *           type: string
 *           title: $ne
 *           description: Filter by not equal to the given value.
 *         $in:
 *           type: array
 *           title: $in
 *           description: Filter by values included in the given array.
 *           items:
 *             type: string
 *         $nin:
 *           type: array
 *           title: $nin
 *           description: Filter by values not included in the given array.
 *           items:
 *             type: string
 *         $not:
 *           oneOf:
 *             - type: string
 *               title: $not
 *               description: Filter by not equal to the given value.
 *             - type: object
 *               title: $not
 *               description: Filter by values not matching the conditions in this parameter.
 *             - type: array
 *               title: $not
 *               description: Filter by values not matching the conditions in this parameter.
 *               items:
 *                 type: string
 *         $gt:
 *           type: string
 *           title: $gt
 *           description: Filter by values greater than the given value.
 *         $gte:
 *           type: string
 *           title: $gte
 *           description: Filter by values greater than or equal to the given value.
 *         $lt:
 *           type: string
 *           title: $lt
 *           description: Filter by values less than the given value.
 *         $lte:
 *           type: string
 *           title: $lte
 *           description: Filter by values less than or equal to the given value.
 *         $like:
 *           type: string
 *           title: $like
 *           description: Apply a `like` filter. Useful for strings only.
 *         $re:
 *           type: string
 *           title: $re
 *           description: Apply a regex filter. Useful for strings only.
 *         $ilike:
 *           type: string
 *           title: $ilike
 *           description: Apply a case-insensitive `like` filter. Useful for strings only.
 *         $fulltext:
 *           type: string
 *           title: $fulltext
 *           description: Filter to apply on full-text properties.
 *         $overlap:
 *           type: array
 *           title: $overlap
 *           description: Filter to apply on array properties to find overlapping values.
 *           items:
 *             type: string
 *         $contains:
 *           type: array
 *           title: $contains
 *           description: Filter to apply on array properties to find contained values.
 *           items:
 *             type: string
 *         $contained:
 *           type: array
 *           title: $contained
 *           description: Filter to apply on array properties to find contained values.
 *           items:
 *             type: string
 *         $exists:
 *           type: boolean
 *           title: $exists
 *           description: Filter by whether a value exists or not.
 *       title: updated_at
 *       description: Filter by the customer's update date.
 *   - name: deleted_at
 *     in: query
 *     description: Filter by the customer's deletion date.
 *     required: false
 *     schema:
 *       type: object
 *       properties:
 *         $and:
 *           type: array
 *           description: Join query parameters with an AND condition. Each object's content is the same type as the expected query parameters.
 *           items:
 *             type: object
 *         $or:
 *           type: array
 *           description: Join query parameters with an OR condition. Each object's content is the same type as the expected query parameters.
 *           items:
 *             type: object
 *         $eq:
 *           oneOf:
 *             - type: string
 *               title: $eq
 *               description: Filter by exact value.
 *             - type: array
 *               title: $eq
 *               description: Filter by exact value.
 *               items:
 *                 type: string
 *         $ne:
 *           type: string
 *           title: $ne
 *           description: Filter by not equal to the given value.
 *         $in:
 *           type: array
 *           title: $in
 *           description: Filter by values included in the given array.
 *           items:
 *             type: string
 *         $nin:
 *           type: array
 *           title: $nin
 *           description: Filter by values not included in the given array.
 *           items:
 *             type: string
 *         $not:
 *           oneOf:
 *             - type: string
 *               title: $not
 *               description: Filter by not equal to the given value.
 *             - type: object
 *               title: $not
 *               description: Filter by values not matching the conditions in this parameter.
 *             - type: array
 *               title: $not
 *               description: Filter by values not matching the conditions in this parameter.
 *               items:
 *                 type: string
 *         $gt:
 *           type: string
 *           title: $gt
 *           description: Filter by values greater than the given value.
 *         $gte:
 *           type: string
 *           title: $gte
 *           description: Filter by values greater than or equal to the given value.
 *         $lt:
 *           type: string
 *           title: $lt
 *           description: Filter by values less than the given value.
 *         $lte:
 *           type: string
 *           title: $lte
 *           description: Filter by values less than or equal to the given value.
 *         $like:
 *           type: string
 *           title: $like
 *           description: Apply a `like` filter. Useful for strings only.
 *         $re:
 *           type: string
 *           title: $re
 *           description: Apply a regex filter. Useful for strings only.
 *         $ilike:
 *           type: string
 *           title: $ilike
 *           description: Apply a case-insensitive `like` filter. Useful for strings only.
 *         $fulltext:
 *           type: string
 *           title: $fulltext
 *           description: Filter to apply on full-text properties.
 *         $overlap:
 *           type: array
 *           title: $overlap
 *           description: Filter to apply on array properties to find overlapping values.
 *           items:
 *             type: string
 *         $contains:
 *           type: array
 *           title: $contains
 *           description: Filter to apply on array properties to find contained values.
 *           items:
 *             type: string
 *         $contained:
 *           type: array
 *           title: $contained
 *           description: Filter to apply on array properties to find contained values.
 *           items:
 *             type: string
 *         $exists:
 *           type: boolean
 *           title: $exists
 *           description: Filter by whether a value exists or not.
 *       title: deleted_at
 *       description: Filter by the customer's deletion date.
 *   - name: limit
 *     in: query
 *     description: Limit the number of items returned in the list.
 *     required: false
 *     schema:
 *       type: number
 *       title: limit
 *       description: Limit the number of items returned in the list.
 *       externalDocs:
 *         url: "#pagination"
 *   - name: offset
 *     in: query
 *     description: The number of items to skip when retrieving a list.
 *     required: false
 *     schema:
 *       type: number
 *       title: offset
 *       description: The number of items to skip when retrieving a list.
 *       externalDocs:
 *         url: "#pagination"
 *   - name: order
 *     in: query
 *     description: The field to sort the data by. By default, the sort order is ascending. To change the order to descending, prefix the field name with `-`.
 *     required: false
 *     schema:
 *       type: string
 *       title: order
 *       description: The field to sort the data by. By default, the sort order is ascending. To change the order to descending, prefix the field name with `-`.
 *       externalDocs:
 *         url: "#pagination"
 *   - name: with_deleted
 *     in: query
 *     description: Whether to include deleted records in the result.
 *     required: false
 *     schema:
 *       type: boolean
 *       title: with_deleted
 *       description: Whether to include deleted records in the result.
 *   - name: fields
 *     in: query
 *     description: Comma-separated fields that should be included in the returned data. If a field is prefixed with `+` it will be added to the default fields, using `-` will remove it from the default
 *       fields. Without prefix it will replace the entire default fields.
 *     required: false
 *     schema:
 *       type: string
 *       title: fields
 *       description: Comma-separated fields that should be included in the returned data. If a field is prefixed with `+` it will be added to the default fields, using `-` will remove it from the default
 *         fields. Without prefix it will replace the entire default fields.
 *       externalDocs:
 *         url: "#select-fields-and-relations"
 *   - name: $and
 *     in: query
 *     description: Join query parameters with an AND condition. Each object's content is the same type as the expected query parameters.
 *     required: false
 *     schema:
 *       type: array
 *       description: Join query parameters with an AND condition. Each object's content is the same type as the expected query parameters.
 *       items:
 *         type: object
 *       title: $and
 *   - name: $or
 *     in: query
 *     description: Join query parameters with an OR condition. Each object's content is the same type as the expected query parameters.
 *     required: false
 *     schema:
 *       type: array
 *       description: Join query parameters with an OR condition. Each object's content is the same type as the expected query parameters.
 *       items:
 *         type: object
 *       title: $or
 *   - name: phone
 *     in: query
 *     required: false
 *     schema:
 *       oneOf:
 *         - type: string
 *           title: phone
 *           description: Filter by a customer phone number.
 *         - type: array
 *           description: Filter by customer phone numbers.
 *           items:
 *             type: string
 *             title: phone
 *             description: A customer's phone number.
 *         - type: object
 *           properties:
 *             $and:
 *               type: array
 *               description: Join query parameters with an AND condition. Each object's content is the same type as the expected query parameters.
 *               items:
 *                 type: object
 *             $or:
 *               type: array
 *               description: Join query parameters with an OR condition. Each object's content is the same type as the expected query parameters.
 *               items:
 *                 type: object
 *             $eq:
 *               oneOf:
 *                 - type: string
 *                   title: $eq
 *                   description: Filter by exact value.
 *                 - type: array
 *                   title: $eq
 *                   description: Filter by exact value.
 *                   items:
 *                     type: string
 *             $ne:
 *               type: string
 *               title: $ne
 *               description: Filter by not equal to the given value.
 *             $in:
 *               type: array
 *               title: $in
 *               description: Filter by values included in the given array.
 *               items:
 *                 type: string
 *             $nin:
 *               type: array
 *               title: $nin
 *               description: Filter by values not included in the given array.
 *               items:
 *                 type: string
 *             $not:
 *               oneOf:
 *                 - type: string
 *                   title: $not
 *                   description: Filter by not equal to the given value.
 *                 - type: object
 *                   title: $not
 *                   description: Filter by values not matching the conditions in this parameter.
 *                 - type: array
 *                   title: $not
 *                   description: Filter by values not matching the conditions in this parameter.
 *                   items:
 *                     type: string
 *             $gt:
 *               type: string
 *               title: $gt
 *               description: Filter by values greater than the given value.
 *             $gte:
 *               type: string
 *               title: $gte
 *               description: Filter by values greater than or equal to the given value.
 *             $lt:
 *               type: string
 *               title: $lt
 *               description: Filter by values less than the given value.
 *             $lte:
 *               type: string
 *               title: $lte
 *               description: Filter by values less than or equal to the given value.
 *             $like:
 *               type: string
 *               title: $like
 *               description: Apply a `like` filter. Useful for strings only.
 *             $re:
 *               type: string
 *               title: $re
 *               description: Apply a regex filter. Useful for strings only.
 *             $ilike:
 *               type: string
 *               title: $ilike
 *               description: Apply a case-insensitive `like` filter. Useful for strings only.
 *             $fulltext:
 *               type: string
 *               title: $fulltext
 *               description: Filter to apply on full-text properties.
 *             $overlap:
 *               type: array
 *               title: $overlap
 *               description: Filter to apply on array properties to find overlapping values.
 *               items:
 *                 type: string
 *             $contains:
 *               type: array
 *               title: $contains
 *               description: Filter to apply on array properties to find contained values.
 *               items:
 *                 type: string
 *             $contained:
 *               type: array
 *               title: $contained
 *               description: Filter to apply on array properties to find contained values.
 *               items:
 *                 type: string
 *             $exists:
 *               type: boolean
 *               title: $exists
 *               description: Filter by whether a value exists or not.
 *           title: phone
 *           description: Filter by conditions on the customer phone number.
 * security:
 *   - api_token: []
 *   - cookie_auth: []
 *   - jwt_token: []
 * requestBody:
 *   content:
 *     application/json:
 *       schema:
 *         $ref: "#/components/schemas/AdminExportCustomerRequest"
 * x-codeSamples:
 *   - lang: JavaScript
 *     label: JS SDK
 *     source: |-
 *       import Medusa from "@medusajs/js-sdk"
 * 
 *       export const sdk = new Medusa({
 *         baseUrl: import.meta.env.VITE_BACKEND_URL || "/",
 *         debug: import.meta.env.DEV,
 *         auth: {
 *           type: "session",
 *         },
 *       })
 * 
 *       sdk.admin.customer.export({
 *         format: "json"
 *       }, {
 *         fields: "id,email,*addresses,*orders",
 *         id: "cus_123"
 *       })
 *       .then(({ transaction_id }) => {
 *         console.log(transaction_id)
 *       })
 *   - lang: Shell
 *     label: cURL
 *     source: |-
 *       curl -X POST '{backend_url}/admin/customers/export' \
 *       -H 'Authorization: Bearer {access_token}' \
 *       -H 'Content-Type: application/json' \
 *       --data-raw '{
 *         "format": "json"
 *       }'
 * tags:
 *   - Customers
 * responses:
 *   "202":
 *     description: OK
 *     content:
 *       application/json:
 *         schema:
 *           $ref: "#/components/schemas/AdminExportCustomerResponse"
 *   "400":
 *     $ref: "#/components/responses/400_error"
 *   "401":
 *     $ref: "#/components/responses/unauthorized"
 *   "404":
 *     $ref: "#/components/responses/not_found_error"
 *   "409":
 *     $ref: "#/components/responses/invalid_state_error"
 *   "422":
 *     $ref: "#/components/responses/invalid_request_error"
 *   "500":
 *     $ref: "#/components/responses/500_error"
 * x-workflow: exportCustomersWorkflow
 * x-events: []
 * 
*/

