export type RunKey = { workflowId: string; transactionId: string }

// Ids may contain any character, so they are encoded as a JSON pair.
export const runKey = ({ workflowId, transactionId }: RunKey) =>
  JSON.stringify([workflowId, transactionId])
