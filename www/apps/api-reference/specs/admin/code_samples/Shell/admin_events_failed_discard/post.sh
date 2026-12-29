curl -X POST '{backend_url}/admin/events/failed/discard' \
-H 'Authorization: Bearer {access_token}' \
-H 'Content-Type: application/json' \
--data-raw '{
  "ids": [
    "id_cN7nu4G1xhCxXk"
  ]
}'