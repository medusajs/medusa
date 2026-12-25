import {
  EntityMetadata,
  FindOptions,
  LoadStrategy,
} from "@medusajs/deps/mikro-orm/core"
import { SqlEntityManager } from "@medusajs/deps/mikro-orm/postgresql"
import { isString } from "../../common/is-string"
import { buildQuery } from "../../modules-sdk/build-query"

function detectCircularDependency(
  manager: SqlEntityManager,
  entityMetadata: EntityMetadata,
  visited: Set<string> = new Set(),
  shouldStop: boolean = false
) {
  if (shouldStop) {
    return
  }

  visited.add(entityMetadata.className)

  const relations = entityMetadata.relations

  const relationsToCascade = relations.filter((relation) =>
    relation.cascade?.includes("soft-remove" as any)
  )

  for (const relation of relationsToCascade) {
    const branchVisited = new Set(Array.from(visited))

    const relationEntity =
      typeof relation.entity === "function"
        ? relation.entity()
        : relation.entity
    const isSelfCircularDependency = isString(relationEntity)
      ? entityMetadata.className === relationEntity
      : entityMetadata.class === relationEntity

    if (!isSelfCircularDependency && branchVisited.has(relation.name)) {
      const dependencies = Array.from(visited)
      dependencies.push(entityMetadata.className)
      const circularDependencyStr = dependencies.join(" -> ")

      throw new Error(
        `Unable to soft delete the ${relation.name}. Circular dependency detected: ${circularDependencyStr}`
      )
    }
    branchVisited.add(relation.name)

    const relationEntityMetadata = manager
      .getDriver()
      .getMetadata()
      .get(relation.type)

    detectCircularDependency(
      manager,
      relationEntityMetadata,
      branchVisited,
      isSelfCircularDependency
    )
  }
}

type SoftDeletableEntity = { id: string; deleted_at?: string | Date | null }

// Keeps each cascade lookup well below Postgres' 65,535 bind parameter limit
const CASCADE_LOOKUP_BATCH_SIZE = 1000

/**
 * Marks one level of the cascade tree as deleted and returns the entities of
 * the next level. Cascading relations are loaded with one query per entity
 * type and relation (per batch of ids), rather than one query per entity.
 */
async function performCascadingSoftDeletion<T>(
  manager: SqlEntityManager,
  entities: (T & SoftDeletableEntity)[],
  value: Date | null,
  softDeletedEntitiesMap: Map<string, (T & SoftDeletableEntity)[]>,
  visited: Set<T & SoftDeletableEntity>
): Promise<(T & SoftDeletableEntity)[]> {
  const entitiesByType = new Map<string, (T & SoftDeletableEntity)[]>()

  for (const entity of entities) {
    // An entity can be reached through more than one relation, process it once
    if (visited.has(entity) || !("deleted_at" in entity)) continue
    visited.add(entity)

    entity.deleted_at = value

    const entityName = entity.constructor.name

    const softDeletedEntityMapItem = softDeletedEntitiesMap.get(entityName)
    if (!softDeletedEntityMapItem) {
      softDeletedEntitiesMap.set(entityName, [entity])
    } else {
      softDeletedEntityMapItem.push(entity)
    }

    const entitiesOfType = entitiesByType.get(entityName)
    if (!entitiesOfType) {
      entitiesByType.set(entityName, [entity])
    } else {
      entitiesOfType.push(entity)
    }
  }

  const nextLevel: (T & SoftDeletableEntity)[] = []

  for (const [entityName, entitiesOfType] of entitiesByType) {
    const entityMetadata = manager.getDriver().getMetadata().get(entityName)

    const relationsToCascade = entityMetadata.relations.filter((relation) =>
      relation.cascade?.includes("soft-remove" as any)
    )

    if (relationsToCascade.length) {
      // The loaded entities are the same instances as the ones in the identity
      // map, so the relations are read from `entitiesOfType` below.
      for (
        let i = 0;
        i < entitiesOfType.length;
        i += CASCADE_LOOKUP_BATCH_SIZE
      ) {
        const ids = entitiesOfType
          .slice(i, i + CASCADE_LOOKUP_BATCH_SIZE)
          .map((entity) => entity.id)

        for (const { name } of relationsToCascade) {
          const query = buildQuery(
            { id: ids },
            {
              select: ["id", "deleted_at", `${name}.id`, `${name}.deleted_at`],
              relations: [name],
              withDeleted: true,
            }
          )

          await manager.find(entityName, query.where, {
            ...query.options,
            // Joining one relation at a time avoids loading every combination of
            // their rows. Unlike the other strategies, a join also completes
            // relations that were already loaded with a filter.
            strategy: LoadStrategy.JOINED,
            populateFilter: {
              withDeleted: true,
            },
          } as FindOptions<any>)
        }
      }

      for (const entity of entitiesOfType) {
        for (const relation of relationsToCascade) {
          const entityRelation = entity[relation.name]

          // Skip if relation is null or undefined
          if (!entityRelation) {
            continue
          }

          let relationEntities = [entityRelation]
          if ("toArray" in entityRelation) {
            // Not initialized when the entity doesn't exist in the database
            relationEntities = entityRelation.isInitialized()
              ? entityRelation.getItems()
              : []
          }

          for (const relationEntity of relationEntities) {
            // Keep the original deletion date of what is already deleted
            if (!value || !relationEntity.deleted_at) {
              nextLevel.push(relationEntity)
            }
          }
        }
      }
    }

    manager.persist(entitiesOfType)
  }

  return nextLevel
}

/**
 * Updates the deleted_at field for all entities in the given array and their
 * cascaded relations and returns a map of entity IDs to their corresponding
 * entity types.
 *
 * @param manager - The Mikro ORM manager instance.
 * @param entities - An array of entities to update.
 * @param value - The value to set for the deleted_at field.
 * @returns A map of entity IDs to their corresponding entity types.
 */
export const mikroOrmUpdateDeletedAtRecursively = async <
  T extends object = any,
>(
  manager: SqlEntityManager,
  entities: (T & { id: string; deleted_at?: string | Date | null })[],
  value: Date | null
): Promise<
  Map<string, (T & { id: string; deleted_at?: string | Date | null })[]>
> => {
  const softDeletedEntitiesMap = new Map<
    string,
    (T & { id: string; deleted_at?: string | Date | null })[]
  >()

  if (!entities.length) return softDeletedEntitiesMap

  const entityMetadata = manager
    .getDriver()
    .getMetadata()
    .get(entities[0].constructor.name)
  detectCircularDependency(manager, entityMetadata)

  // Walk the cascade tree level by level, so each level costs one query per
  // entity type instead of one query per entity
  const visited = new Set<T & SoftDeletableEntity>()
  let level = entities

  while (level.length) {
    level = await performCascadingSoftDeletion(
      manager,
      level,
      value,
      softDeletedEntitiesMap,
      visited
    )
  }

  return softDeletedEntitiesMap
}
