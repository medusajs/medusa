// Events aren't queried through `query.graph`: only the pagination and order
// of these are read.
const defaults = ["id"]

export const listFailedTransformQueryConfig = {
  defaults,
  allowed: [...defaults, "failed_at"],
  defaultLimit: 20,
  isList: true,
}

export const listDeliveredTransformQueryConfig = {
  defaults,
  allowed: [...defaults, "delivered_at"],
  defaultLimit: 20,
  isList: true,
}

export const listQueuedTransformQueryConfig = {
  defaults,
  allowed: defaults,
  defaultLimit: 20,
  isList: true,
}
