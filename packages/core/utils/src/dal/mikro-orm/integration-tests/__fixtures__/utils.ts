import {
  Collection,
  Entity,
  ManyToOne,
  OneToMany,
  PrimaryKey,
  Property,
  Rel,
} from "@medusajs/deps/mikro-orm/core"
import { Searchable } from "../../decorators/searchable"

// Several cascading to-many relations
@Entity()
class MultipleRelationsParent {
  @PrimaryKey()
  id: string

  @Property({ nullable: true })
  deleted_at: Date | null = null

  @OneToMany(() => MultipleRelationsChild1, (child) => child.parent, {
    cascade: ["soft-remove"] as any,
  })
  children1 = new Collection<MultipleRelationsChild1>(this)

  @OneToMany(() => MultipleRelationsChild2, (child) => child.parent, {
    cascade: ["soft-remove"] as any,
  })
  children2 = new Collection<MultipleRelationsChild2>(this)
}

@Entity()
class MultipleRelationsChild1 {
  @PrimaryKey()
  id: string

  @Property({ nullable: true })
  deleted_at: Date | null = null

  @ManyToOne(() => MultipleRelationsParent)
  parent: Rel<MultipleRelationsParent>
}

@Entity()
class MultipleRelationsChild2 {
  @PrimaryKey()
  id: string

  @Property({ nullable: true })
  deleted_at: Date | null = null

  @ManyToOne(() => MultipleRelationsParent)
  parent: Rel<MultipleRelationsParent>
}

// Circular dependency one level
@Entity()
class RecursiveEntity1 {
  constructor(props: { id: string; deleted_at: Date | null }) {
    this.id = props.id
    this.deleted_at = props.deleted_at
  }

  @PrimaryKey()
  id: string

  @Property({ nullable: true })
  deleted_at: Date | null

  @OneToMany(() => RecursiveEntity2, (entity2) => entity2.entity1, {
    cascade: ["soft-remove"] as any,
  })
  entity2 = new Collection<RecursiveEntity2>(this)
}

@Entity()
class RecursiveEntity2 {
  constructor(props: {
    id: string
    deleted_at: Date | null
    entity1: RecursiveEntity1
  }) {
    this.id = props.id
    this.deleted_at = props.deleted_at
    this.entity1 = props.entity1
  }

  @PrimaryKey()
  id: string

  @Property({ nullable: true })
  deleted_at: Date | null

  @ManyToOne(() => RecursiveEntity1, {
    cascade: ["soft-remove"] as any,
  })
  entity1: Rel<RecursiveEntity1>
}

// No circular dependency
@Entity()
class Entity1 {
  constructor(props: { id: string; deleted_at: Date | null }) {
    this.id = props.id
    this.deleted_at = props.deleted_at
  }

  @PrimaryKey()
  id: string

  @Property({ nullable: true })
  deleted_at: Date | null

  @OneToMany(() => Entity2, (entity2) => entity2.entity1, {
    cascade: ["soft-remove"] as any,
  })
  entity2 = new Collection<Entity2>(this)
}

@Entity()
class Entity2 {
  constructor(props: {
    id: string
    deleted_at: Date | null
    entity1: Rel<Entity1>
  }) {
    this.id = props.id
    this.deleted_at = props.deleted_at
    this.entity1 = props.entity1
    this.entity1_id = props.entity1.id
  }

  @PrimaryKey()
  id: string

  @Property({ nullable: true })
  deleted_at: Date | null

  @ManyToOne(() => Entity1, { mapToPk: true, fieldName: "entity1_id" })
  entity1_id: string

  @ManyToOne(() => Entity1, { persist: false })
  entity1: Entity1
}

// Circular dependency deep level

@Entity()
class DeepRecursiveEntity1 {
  constructor(props: { id: string; deleted_at: Date | null }) {
    this.id = props.id
    this.deleted_at = props.deleted_at
  }

  @PrimaryKey()
  id: string

  @Property({ nullable: true })
  deleted_at: Date | null

  @OneToMany(() => DeepRecursiveEntity2, (entity2) => entity2.entity1, {
    cascade: ["soft-remove"] as any,
  })
  entity2 = new Collection<DeepRecursiveEntity2>(this)
}

@Entity()
class DeepRecursiveEntity2 {
  constructor(props: {
    id: string
    deleted_at: Date | null
    entity1: Rel<DeepRecursiveEntity1>
    entity3: Rel<DeepRecursiveEntity3>
  }) {
    this.id = props.id
    this.deleted_at = props.deleted_at
    this.entity3 = props.entity3
  }

  @PrimaryKey()
  id: string

  @Property({ nullable: true })
  deleted_at: Date | null

  @ManyToOne(() => DeepRecursiveEntity1)
  entity1: DeepRecursiveEntity1

  @ManyToOne(() => DeepRecursiveEntity3, {
    cascade: ["soft-remove"] as any,
  })
  entity3: Rel<DeepRecursiveEntity3>
}

@Entity()
class DeepRecursiveEntity3 {
  constructor(props: {
    id: string
    deleted_at: Date | null
    entity1: Rel<DeepRecursiveEntity1>
  }) {
    this.id = props.id
    this.deleted_at = props.deleted_at
    this.entity1 = props.entity1
  }

  @PrimaryKey()
  id: string

  @Property({ nullable: true })
  deleted_at: Date | null

  @ManyToOne(() => DeepRecursiveEntity1, {
    cascade: ["soft-remove"] as any,
  })
  entity1: Rel<DeepRecursiveEntity1>
}

@Entity()
class DeepRecursiveEntity4 {
  constructor(props: {
    id: string
    deleted_at: Date | null
    entity1: Rel<DeepRecursiveEntity1>
  }) {
    this.id = props.id
    this.deleted_at = props.deleted_at
    this.entity1 = props.entity1
  }

  @PrimaryKey()
  id: string

  @Property({ nullable: true })
  deleted_at: Date | null

  @ManyToOne(() => DeepRecursiveEntity1)
  entity1: Rel<DeepRecursiveEntity1>
}

// Internal circular dependency

@Entity()
class InternalCircularDependencyEntity1 {
  constructor(props: {
    id: string
    deleted_at: Date | null
    parent?: InternalCircularDependencyEntity1
  }) {
    this.id = props.id
    this.deleted_at = props.deleted_at

    if (props.parent) {
      this.parent = props.parent
    }
  }

  @PrimaryKey()
  id: string

  @Property({ nullable: true })
  deleted_at: Date | null

  @OneToMany(
    () => InternalCircularDependencyEntity1,
    (entity) => entity.parent,
    {
      cascade: ["soft-remove"] as any,
    }
  )
  children = new Collection<InternalCircularDependencyEntity1>(this)

  @ManyToOne(() => InternalCircularDependencyEntity1, { nullable: true })
  parent: Rel<InternalCircularDependencyEntity1>
}

// With un decorated prop

@Entity()
class Entity1WithUnDecoratedProp {
  constructor(props: { id: string; deleted_at: Date | null }) {
    this.id = props.id
    this.deleted_at = props.deleted_at
  }

  unknownProp: string

  @PrimaryKey()
  id: string

  @Property({ nullable: true })
  deleted_at: Date | null

  @OneToMany(() => Entity2WithUnDecoratedProp, (entity2) => entity2.entity1, {
    cascade: ["soft-remove"] as any,
  })
  entity2 = new Collection<Entity2WithUnDecoratedProp>(this)
}

@Entity()
class Entity2WithUnDecoratedProp {
  constructor(props: {
    id: string
    deleted_at: Date | null
    entity1: Rel<Entity1WithUnDecoratedProp>
  }) {
    this.id = props.id
    this.deleted_at = props.deleted_at
    this.entity1 = props.entity1
    this.entity1_id = props.entity1.id
  }

  unknownProp: string

  @PrimaryKey()
  id: string

  @Property({ nullable: true })
  deleted_at: Date | null

  @ManyToOne(() => Entity1WithUnDecoratedProp, { mapToPk: true })
  entity1_id: string

  @ManyToOne(() => Entity1WithUnDecoratedProp, { persist: false })
  entity1: Rel<Entity1WithUnDecoratedProp>
}

// Searchable fields

@Entity()
class SearchableEntity1 {
  constructor(props: { id: string; deleted_at: Date | null }) {
    this.id = props.id
    this.deleted_at = props.deleted_at
  }

  @PrimaryKey()
  id: string

  @Property({ nullable: true })
  deleted_at: Date | null

  @Searchable()
  @Property()
  searchableField: string

  @Searchable()
  @OneToMany(() => SearchableEntity2, (entity2) => entity2.entity1)
  entity2 = new Collection<SearchableEntity2>(this)
}

@Entity()
class SearchableEntity2 {
  constructor(props: {
    id: string
    deleted_at: Date | null
    entity1: SearchableEntity1
  }) {
    this.id = props.id
    this.deleted_at = props.deleted_at
    this.entity1 = props.entity1
    this.entity1_id = props.entity1.id
  }

  @PrimaryKey()
  id: string

  @Property({ nullable: true })
  deleted_at: Date | null

  @Searchable()
  @Property()
  searchableField: string

  @ManyToOne(() => SearchableEntity1, { mapToPk: true })
  entity1_id: string

  @ManyToOne(() => SearchableEntity1, { persist: false })
  entity1: Rel<SearchableEntity1>
}

// Three levels of cascading soft deletion, persisted to the database
@Entity()
class CascadeParentEntity {
  constructor(props: { id: string; deleted_at: Date | null }) {
    this.id = props.id
    this.deleted_at = props.deleted_at
  }

  @PrimaryKey()
  id: string

  @Property({ nullable: true })
  deleted_at: Date | null

  @OneToMany(() => CascadeChildEntity, (child) => child.parent, {
    cascade: ["soft-remove"] as any,
  })
  children = new Collection<CascadeChildEntity>(this)
}

@Entity()
class CascadeChildEntity {
  constructor(props: {
    id: string
    deleted_at: Date | null
    parent: CascadeParentEntity
  }) {
    this.id = props.id
    this.deleted_at = props.deleted_at
    this.parent = props.parent
  }

  @PrimaryKey()
  id: string

  @Property({ nullable: true })
  deleted_at: Date | null

  @ManyToOne(() => CascadeParentEntity)
  parent: Rel<CascadeParentEntity>

  @OneToMany(() => CascadeGrandChildEntity, (grandChild) => grandChild.parent, {
    cascade: ["soft-remove"] as any,
  })
  grandChildren = new Collection<CascadeGrandChildEntity>(this)
}

@Entity()
class CascadeGrandChildEntity {
  constructor(props: {
    id: string
    deleted_at: Date | null
    parent: CascadeChildEntity
  }) {
    this.id = props.id
    this.deleted_at = props.deleted_at
    this.parent = props.parent
  }

  @PrimaryKey()
  id: string

  @Property({ nullable: true })
  deleted_at: Date | null

  @ManyToOne(() => CascadeChildEntity)
  parent: Rel<CascadeChildEntity>
}

export {
  CascadeChildEntity,
  CascadeGrandChildEntity,
  CascadeParentEntity,
  DeepRecursiveEntity1,
  DeepRecursiveEntity2,
  DeepRecursiveEntity3,
  DeepRecursiveEntity4,
  Entity1,
  Entity1WithUnDecoratedProp,
  Entity2,
  Entity2WithUnDecoratedProp,
  InternalCircularDependencyEntity1,
  MultipleRelationsChild1,
  MultipleRelationsChild2,
  MultipleRelationsParent,
  RecursiveEntity1,
  RecursiveEntity2,
  SearchableEntity1,
  SearchableEntity2,
}
