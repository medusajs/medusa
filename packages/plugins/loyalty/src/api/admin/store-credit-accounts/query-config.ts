export const storeCreditAccountFields = [
  "id",
  "currency_code",
  "customer_id",
  "code",
  "*customer",
  "credits",
  "debits",
  "balance",
  "updated_at",
  "created_at",
  "metadata",
];

export const retrieveStoreCreditAccountTransformQueryConfig = {
  defaults: storeCreditAccountFields,
  isList: false,
  entity: "store_credit_account",
};

export const listStoreCreditAccountsTransformQueryConfig = {
  defaults: storeCreditAccountFields,
  isList: true,
  entity: "store_credit_account",
};

export const storeCreditAccountTransactionsFields = [
  "id",
  "amount",
  "type",
  "reference",
  "reference_id",
  "note",
  "updated_at",
  "created_at",
  "metadata",
];

export const retrieveStoreCreditAccountTransactionsTransformQueryConfig = {
  defaults: storeCreditAccountTransactionsFields,
  isList: false,
  entity: "account_transaction",
};

export const listStoreCreditAccountTransactionsTransformQueryConfig = {
  defaults: storeCreditAccountTransactionsFields,
  isList: true,
  entity: "account_transaction",
};
