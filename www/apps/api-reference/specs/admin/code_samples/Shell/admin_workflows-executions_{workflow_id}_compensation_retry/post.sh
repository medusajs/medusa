curl -X POST '{backend_url}/admin/workflows-executions/{workflow_id}/compensation/retry' \
-H 'Authorization: Bearer {access_token}' \
-H 'Content-Type: application/json' \
--data-raw '{
  "transaction_id": "{value}"
}'