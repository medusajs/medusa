import { ModuleJoinerConfig } from "@medusajs/types"
import { IRemoteDataFetcher, RemoteExpandProperty, RemoteJoiner } from ".."

const orderPromotionLinkConfig: ModuleJoinerConfig = {
  serviceName: "orderPromotion",
  isLink: true,
  primaryKeys: ["id", "order_id", "promotion_id"],
  alias: [
    {
      name: ["order_promotion", "order_promotions"],
      entity: "LinkOrderPromotion",
    },
  ],
  relationships: [
    {
      serviceName: "order",
      entity: "Order",
      primaryKey: "id",
      foreignKey: "order_id",
      alias: "order",
      hasMany: true,
    },
    {
      serviceName: "promotion",
      entity: "Promotion",
      primaryKey: "id",
      foreignKey: "promotion_id",
      alias: "promotions",
      hasMany: true,
    },
  ],
  extends: [
    {
      serviceName: "order",
      entity: "Order",
      fieldAlias: {
        promotions: {
          path: "promotion_link.promotions",
          isList: true,
        },
      },
      relationship: {
        serviceName: "orderPromotion",
        primaryKey: "order_id",
        foreignKey: "id",
        alias: "promotion_link",
        isList: true,
      },
    },
  ],
}

const serviceConfigs: ModuleJoinerConfig[] = [
  {
    serviceName: "order",
    primaryKeys: ["id"],
    alias: [{ name: ["order", "orders"], entity: "Order" }],
    relationships: [],
  },
  {
    serviceName: "promotion",
    primaryKeys: ["id"],
    alias: [{ name: ["promotion", "promotions"], entity: "Promotion" }],
    relationships: [],
  },
  orderPromotionLinkConfig,
]

const orders = [
  { id: "order_1", display_id: 1 },
  { id: "order_2", display_id: 2 },
]

const orderPromotionLinks = [
  { id: "link_1", order_id: "order_1", promotion_id: "promo_deleted" },
  { id: "link_2", order_id: "order_2", promotion_id: "promo_active" },
  { id: "link_3", order_id: "order_2", promotion_id: "promo_deleted" },
]

// promo_deleted is soft-deleted, so the promotion module doesn't return it
const promotions = [{ id: "promo_active", code: "ACTIVE" }]

const filterByIds = (rows: any[], field: string, ids?: unknown[]) => {
  if (!ids) {
    return rows
  }
  const flatIds = ids.flat()
  return rows.filter((row) => flatIds.includes(row[field]))
}

const dataFetcher: IRemoteDataFetcher = {
  fetch: async (
    expand: RemoteExpandProperty,
    pkField: string,
    ids?: (unknown | unknown[])[]
  ) => {
    const sources = {
      order: orders,
      promotion: promotions,
      orderPromotion: orderPromotionLinks,
    }
    const rows = sources[expand.serviceConfig.serviceName]
    return {
      data: JSON.parse(JSON.stringify(filterByIds(rows, pkField, ids))),
    }
  },
}

describe("RemoteJoiner - missing linked entities", () => {
  let joiner: RemoteJoiner

  beforeAll(() => {
    joiner = new RemoteJoiner(serviceConfigs, dataFetcher)
  })

  it("should not return null entries for linked entities that weren't found through a list field alias", async () => {
    const data = await joiner.query({
      service: "order",
      fields: ["id"],
      expands: [
        {
          property: "promotions",
          fields: ["id", "code"],
        },
      ],
    })

    expect(data).toStrictEqual([
      { id: "order_1", promotions: [] },
      { id: "order_2", promotions: [{ id: "promo_active", code: "ACTIVE" }] },
    ])
  })
})
