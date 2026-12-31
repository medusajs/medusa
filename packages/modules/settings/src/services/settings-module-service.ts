import {
  Context,
  DAL,
  HttpTypes,
  InferEntityType,
  InternalModuleDeclaration,
  ModulesSdkTypes,
  SettingsTypes,
} from "@medusajs/framework/types"
import {
  EmitEvents,
  InjectManager,
  InjectTransactionManager,
  MedusaContext,
  MedusaError,
  MedusaService,
  normalizeBulkUpdateInput,
  NormalizeUpdateArgs,
  partitionArray,
} from "@medusajs/framework/utils"
import { MedusaModule } from "@medusajs/framework/modules-sdk"
import {
  ViewConfiguration,
  UserPreference,
  PropertyLabel,
  LayoutConfiguration,
} from "@/models"
import {
  EntityDiscoveryService,
  generateEntityColumns,
  getComputedColumnRegistry,
  getEntityOverrideRegistry,
  PropertyLabel as PropertyLabelType,
} from "@/utils"
import { SettingsModuleOptions } from "@/types"

type InjectedDependencies = {
  baseRepository: DAL.RepositoryService
  viewConfigurationService: ModulesSdkTypes.IMedusaInternalService<any>
  propertyLabelService: ModulesSdkTypes.IMedusaInternalService<any>
  layoutConfigurationService: ModulesSdkTypes.IMedusaInternalService<any>
}

const withConfigurationDefaults = (
  configuration: NonNullable<
    SettingsTypes.UpdateViewConfigurationDTO["configuration"]
  >
) => ({
  visible_columns: configuration.visible_columns ?? [],
  column_order: configuration.column_order ?? [],
  column_widths:
    configuration.column_widths !== undefined
      ? configuration.column_widths
      : {},
  filters: configuration.filters !== undefined ? configuration.filters : {},
  sorting: configuration.sorting !== undefined ? configuration.sorting : null,
  search: configuration.search !== undefined ? configuration.search : "",
})

export default class SettingsModuleService
  extends MedusaService<{
    ViewConfiguration: { dto: SettingsTypes.ViewConfigurationDTO }
    UserPreference: { dto: SettingsTypes.UserPreferenceDTO }
    PropertyLabel: { dto: SettingsTypes.PropertyLabelDTO }
    LayoutConfiguration: { dto: SettingsTypes.LayoutConfigurationDTO }
  }>({ ViewConfiguration, UserPreference, PropertyLabel, LayoutConfiguration })
  implements SettingsTypes.ISettingsModuleService
{
  protected baseRepository_: DAL.RepositoryService
  // viewConfigurationService_ is needed for special JSON update handling (upsertWithReplace)
  protected readonly viewConfigurationService_: ModulesSdkTypes.IMedusaInternalService<
    InferEntityType<typeof ViewConfiguration>
  >
  protected readonly propertyLabelService_: ModulesSdkTypes.IMedusaInternalService<
    InferEntityType<typeof PropertyLabel>
  >
  // layoutConfigurationService_ is needed for special JSON update handling (upsertWithReplace)
  protected readonly layoutConfigurationService_: ModulesSdkTypes.IMedusaInternalService<
    InferEntityType<typeof LayoutConfiguration>
  >
  protected entityDiscoveryService_: EntityDiscoveryService

  constructor(
    {
      baseRepository,
      viewConfigurationService,
      propertyLabelService,
      layoutConfigurationService,
    }: InjectedDependencies,
    options: SettingsModuleOptions = {},
    protected readonly moduleDeclaration: InternalModuleDeclaration
  ) {
    super(...arguments)
    this.baseRepository_ = baseRepository
    this.viewConfigurationService_ = viewConfigurationService
    this.propertyLabelService_ = propertyLabelService
    this.layoutConfigurationService_ = layoutConfigurationService
    this.entityDiscoveryService_ = new EntityDiscoveryService()

    this.registerColumnCustomizations_(options)
  }

  /**
   * Merge module-provided entity overrides and computed columns into the shared
   * registries so generated columns reflect user customizations.
   */
  protected registerColumnCustomizations_(
    options: SettingsModuleOptions
  ): void {
    const overrideRegistry = getEntityOverrideRegistry()
    const computedColumnRegistry = getComputedColumnRegistry()

    for (const [entity, override] of Object.entries(
      options.entityOverrides ?? {}
    )) {
      const existingOverride = overrideRegistry.get(entity) ?? {}
      overrideRegistry.register(entity, {
        ...existingOverride,
        ...override,
      })
      if (override.computedColumns?.length) {
        computedColumnRegistry.register(entity, override.computedColumns)
      }
    }
  }

  __hooks = {
    onApplicationStart: async () => {
      // Initialize entity discovery with joiner configs
      const joinerConfigs = MedusaModule.getAllJoinerConfigs()
      this.entityDiscoveryService_.initialize(joinerConfigs)
    },
  }

  @InjectManager()
  @EmitEvents()
  // @ts-expect-error
  async createViewConfigurations(
    data:
      | SettingsTypes.CreateViewConfigurationDTO
      | SettingsTypes.CreateViewConfigurationDTO[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<
    SettingsTypes.ViewConfigurationDTO | SettingsTypes.ViewConfigurationDTO[]
  > {
    // Convert to array for validation only
    const isArrayInput = Array.isArray(data)
    const dataArray = isArrayInput ? data : [data]

    // Validate system defaults
    for (const config of dataArray) {
      if (config.is_system_default && config.user_id) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          "System default view configurations cannot have a user_id"
        )
      }

      if (config.is_system_default) {
        // Check if a system default already exists for this entity
        const existingDefault = await this.viewConfigurationService_.list(
          {
            entity: config.entity,
            is_system_default: true,
          },
          { select: ["id"] },
          sharedContext
        )

        if (existingDefault.length > 0) {
          throw new MedusaError(
            MedusaError.Types.DUPLICATE_ERROR,
            `A system default view configuration already exists for entity: ${config.entity}`
          )
        }
      }
    }

    const result = await super.createViewConfigurations(
      dataArray,
      sharedContext
    )

    return await this.baseRepository_.serialize<
      SettingsTypes.ViewConfigurationDTO[] | SettingsTypes.ViewConfigurationDTO
    >(isArrayInput ? result : result[0])
  }

  @NormalizeUpdateArgs()
  @InjectManager()
  @EmitEvents()
  // @ts-expect-error
  async updateViewConfigurations(
    idOrSelectorOrData:
      | string
      | SettingsTypes.FilterableViewConfigurationProps
      | SettingsTypes.UpdateViewConfigurationWithIdDTO
      | SettingsTypes.UpdateViewConfigurationWithSelectorDTO
      | (
          | SettingsTypes.UpdateViewConfigurationWithIdDTO
          | SettingsTypes.UpdateViewConfigurationWithSelectorDTO
        )[],
    data?: SettingsTypes.UpdateViewConfigurationDTO,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<
    SettingsTypes.ViewConfigurationDTO | SettingsTypes.ViewConfigurationDTO[]
  > {
    const updated = Array.isArray(idOrSelectorOrData)
      ? await this.updateViewConfigurationsBulk_(
          idOrSelectorOrData,
          sharedContext
        )
      : await this.updateViewConfigurations_(
          idOrSelectorOrData as
            string | SettingsTypes.FilterableViewConfigurationProps,
          data!,
          sharedContext
        )

    const serialized = await this.baseRepository_.serialize<
      SettingsTypes.ViewConfigurationDTO[] | SettingsTypes.ViewConfigurationDTO
    >(updated)

    return typeof idOrSelectorOrData === "string" ? serialized[0] : serialized
  }

  @InjectTransactionManager()
  protected async updateViewConfigurationsBulk_(
    data: (
      | SettingsTypes.UpdateViewConfigurationWithIdDTO
      | SettingsTypes.UpdateViewConfigurationWithSelectorDTO
    )[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<InferEntityType<typeof ViewConfiguration>[]> {
    const updates =
      await normalizeBulkUpdateInput<SettingsTypes.UpdateViewConfigurationDTO>(
        data,
        this.viewConfigurationService_,
        sharedContext
      )

    const existing = await this.viewConfigurationService_.list(
      { id: updates.map(({ id }) => id) },
      {},
      sharedContext
    )
    const existingIds = new Set(existing.map(({ id }) => id))
    const missingIds = updates
      .map(({ id }) => id)
      .filter((id) => !existingIds.has(id))

    if (missingIds.length) {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        `ViewConfiguration with id "${missingIds.join(", ")}" not found`
      )
    }

    // `update` merges JSON fields, so configurations are replaced separately
    const [toReplace, toUpdate] = partitionArray(
      updates,
      ({ configuration }) => !!configuration
    )

    const updated = await this.viewConfigurationService_.update(
      toUpdate,
      sharedContext
    )
    const { entities: replaced } =
      await this.viewConfigurationService_.upsertWithReplace(
        toReplace.map((update) => ({
          ...update,
          configuration: withConfigurationDefaults(update.configuration!),
        })),
        { relations: [] },
        sharedContext
      )

    return [...updated, ...replaced]
  }

  @InjectTransactionManager()
  protected async updateViewConfigurations_(
    idOrSelector: string | SettingsTypes.FilterableViewConfigurationProps,
    data: SettingsTypes.UpdateViewConfigurationDTO,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<InferEntityType<typeof ViewConfiguration>[]> {
    let selector: SettingsTypes.FilterableViewConfigurationProps = {}

    if (typeof idOrSelector === "string") {
      selector = { id: idOrSelector }
    } else {
      selector = idOrSelector
    }

    // Special handling for configuration updates to ensure replacement instead of merge
    if (data.configuration) {
      // First, get the entities to update
      const entities = await this.viewConfigurationService_.list(
        selector,
        {},
        sharedContext
      )

      if (entities.length === 0) {
        return typeof idOrSelector === "string" ? [] : []
      }

      // Use upsertWithReplace to update the configuration field without merging
      const updateDataArray = entities.map((entity) => ({
        id: entity.id,
        ...data,
        configuration: withConfigurationDefaults(data.configuration!),
      }))

      // Use upsertWithReplace which uses nativeUpdateMany internally and doesn't merge JSON fields
      const { entities: updatedEntities } =
        await this.viewConfigurationService_.upsertWithReplace(
          updateDataArray,
          { relations: [] },
          sharedContext
        )

      return updatedEntities
    }

    // For non-configuration updates, use the standard update method
    const updated = await this.viewConfigurationService_.update(
      { selector, data },
      sharedContext
    )

    return updated as unknown as InferEntityType<typeof ViewConfiguration>[]
  }

  @InjectManager()
  async getUserPreference(
    userId: string,
    key: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<SettingsTypes.UserPreferenceDTO | null> {
    const prefs = await this.listUserPreferences(
      { user_id: userId, key },
      { take: 1 },
      sharedContext
    )
    return prefs.length > 0 ? prefs[0] : null
  }

  @InjectManager()
  @EmitEvents()
  async setUserPreference(
    userId: string,
    key: string,
    value: any,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<SettingsTypes.UserPreferenceDTO> {
    const existing = await this.listUserPreferences(
      { user_id: userId, key },
      { take: 1, select: ["id"] },
      sharedContext
    )

    if (existing.length > 0) {
      const [updated] = await this.updateUserPreferences(
        [{ id: existing[0].id, value }],
        sharedContext
      )
      return updated
    } else {
      const created = await this.createUserPreferences(
        { user_id: userId, key, value },
        sharedContext
      )
      return Array.isArray(created) ? created[0] : created
    }
  }

  @InjectManager()
  async getActiveViewConfiguration(
    entity: string,
    userId: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<SettingsTypes.ViewConfigurationDTO | null> {
    // Check if user has an active view preference
    const activeViewPref = await this.getUserPreference(
      userId,
      `active_view.${entity}`,
      sharedContext
    )

    // Check if we have a preference with a view configuration ID (not explicitly null)
    if (
      activeViewPref &&
      activeViewPref.value?.viewConfigurationId &&
      activeViewPref.value.viewConfigurationId !== null
    ) {
      try {
        return await this.retrieveViewConfiguration(
          activeViewPref.value.viewConfigurationId,
          {},
          sharedContext
        )
      } catch (error) {
        // View configuration might have been deleted
      }
    }

    // If we have an explicit null preference, or no preference, or a deleted view
    // We should check for defaults in this order:

    // Check if user has any personal views (only if no explicit null preference)
    if (!activeViewPref || activeViewPref.value?.viewConfigurationId !== null) {
      const [personalView] = await this.listViewConfigurations(
        { entity, user_id: userId },
        { take: 1, order: { created_at: "ASC" } },
        sharedContext
      )

      if (personalView) {
        return personalView
      }
    }

    // Fall back to system default
    const systemDefaults = await this.listViewConfigurations(
      { entity, is_system_default: true },
      {},
      sharedContext
    )

    return systemDefaults.length > 0 ? systemDefaults[0] : null
  }

  @InjectManager()
  @EmitEvents()
  async setActiveViewConfiguration(
    entity: string,
    userId: string,
    viewConfigurationId: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<void> {
    // Verify the view configuration exists and user has access
    const viewConfig = await this.retrieveViewConfiguration(
      viewConfigurationId,
      {},
      sharedContext
    )

    if (viewConfig.entity !== entity) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `View configuration ${viewConfigurationId} is not for entity ${entity}`
      )
    }

    if (viewConfig.user_id && viewConfig.user_id !== userId) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        `User ${userId} does not have access to view configuration ${viewConfigurationId}`
      )
    }

    await this.setUserPreference(
      userId,
      `active_view.${entity}`,
      { viewConfigurationId },
      sharedContext
    )
  }

  @InjectManager()
  async getSystemDefaultViewConfiguration(
    entity: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<SettingsTypes.ViewConfigurationDTO | null> {
    const systemDefaults = await this.listViewConfigurations(
      { entity, is_system_default: true },
      {},
      sharedContext
    )

    return systemDefaults.length > 0 ? systemDefaults[0] : null
  }

  @InjectManager()
  @EmitEvents()
  async clearActiveViewConfiguration(
    entity: string,
    userId: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<void> {
    await this.setUserPreference(
      userId,
      `active_view.${entity}`,
      { viewConfigurationId: null },
      sharedContext
    )
  }

  @InjectManager()
  async getSystemDefaultLayoutConfiguration(
    zone: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<SettingsTypes.LayoutConfigurationDTO | null> {
    const [systemDefault] = await this.listLayoutConfigurations(
      { zone, is_system_default: true },
      { take: 1 },
      sharedContext
    )

    return systemDefault ?? null
  }

  @InjectManager()
  @EmitEvents()
  async setLayoutConfiguration(
    zone: string,
    userId: string,
    configuration: SettingsTypes.LayoutConfigurationData,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<SettingsTypes.LayoutConfigurationDTO> {
    const upserted = await this.upsertLayoutConfiguration_(
      { zone, user_id: userId, is_system_default: false },
      configuration,
      sharedContext
    )

    return await this.baseRepository_.serialize<SettingsTypes.LayoutConfigurationDTO>(
      upserted
    )
  }

  @InjectManager()
  @EmitEvents()
  async setSystemDefaultLayoutConfiguration(
    zone: string,
    configuration: SettingsTypes.LayoutConfigurationData,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<SettingsTypes.LayoutConfigurationDTO> {
    const upserted = await this.upsertLayoutConfiguration_(
      { zone, user_id: null, is_system_default: true },
      configuration,
      sharedContext
    )

    return await this.baseRepository_.serialize<SettingsTypes.LayoutConfigurationDTO>(
      upserted
    )
  }

  @InjectTransactionManager()
  protected async upsertLayoutConfiguration_(
    selector: {
      zone: string
      user_id: string | null
      is_system_default: boolean
    },
    configuration: SettingsTypes.LayoutConfigurationData,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<InferEntityType<typeof LayoutConfiguration>> {
    const [existing] = await this.layoutConfigurationService_.list(
      { zone: selector.zone, user_id: selector.user_id },
      { select: ["id"], take: 1 },
      sharedContext
    )

    // Replace the configuration JSON wholesale rather than merging, so removing
    // a widget override actually drops it.
    const normalized = { widgets: configuration?.widgets ?? {} }

    const payload = existing
      ? { id: existing.id, configuration: normalized }
      : {
          zone: selector.zone,
          user_id: selector.user_id,
          is_system_default: selector.is_system_default,
          configuration: normalized,
        }

    const { entities } =
      await this.layoutConfigurationService_.upsertWithReplace(
        [payload],
        { relations: [] },
        sharedContext
      )

    return entities[0]
  }

  @InjectManager()
  @EmitEvents()
  async clearLayoutConfiguration(
    zone: string,
    userId: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<void> {
    const existing = await this.layoutConfigurationService_.list(
      { zone, user_id: userId },
      { select: ["id"] },
      sharedContext
    )

    if (existing.length) {
      await this.deleteLayoutConfigurations(
        existing.map((c) => c.id),
        sharedContext
      )
    }
  }

  protected getActiveLayoutScopeKey(zone: string): string {
    return `active_layout.${zone}`
  }

  @InjectManager()
  async getActiveLayoutScope(
    zone: string,
    userId: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<"personal" | "default" | null> {
    const pref = await this.getUserPreference(
      userId,
      this.getActiveLayoutScopeKey(zone),
      sharedContext
    )

    const scope = pref?.value?.scope
    return scope === "personal" || scope === "default" ? scope : null
  }

  @InjectManager()
  async setActiveLayoutScope(
    zone: string,
    userId: string,
    scope: "personal" | "default" | null,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<void> {
    await this.setUserPreference(
      userId,
      this.getActiveLayoutScopeKey(zone),
      { scope },
      sharedContext
    )
  }

  @InjectManager()
  async upsertPropertyLabels(
    data: SettingsTypes.UpsertPropertyLabelDTO[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<SettingsTypes.PropertyLabelDTO[]> {
    const upserted = await this.propertyLabelService_.upsert(
      data,
      sharedContext
    )
    return await this.baseRepository_.serialize<
      SettingsTypes.PropertyLabelDTO[]
    >(upserted)
  }

  /**
   * Check if entity discovery has been initialized.
   */
  isEntityDiscoveryInitialized(): boolean {
    return this.entityDiscoveryService_.isInitialized()
  }

  /**
   * List all discoverable entities.
   */
  @InjectManager()
  async listDiscoverableEntities(
    @MedusaContext() sharedContext: Context = {}
  ): Promise<HttpTypes.AdminEntityInfo[]> {
    if (!this.entityDiscoveryService_.isInitialized()) {
      return []
    }

    const entities = this.entityDiscoveryService_.discoverEntities()

    const labels = await this.propertyLabelService_.list(
      {},
      { select: ["entity"] },
      sharedContext
    )
    const entitiesWithLabels = new Set(labels.map((label) => label.entity))

    return entities.map((entity) =>
      this.entityDiscoveryService_.getEntityInfo(
        entity,
        entitiesWithLabels.has(entity.name)
      )
    )
  }

  /**
   * Check if an entity exists by name.
   */
  hasEntity(name: string): boolean {
    return this.entityDiscoveryService_.hasEntity(name)
  }

  /**
   * Generate columns for an entity.
   */
  @InjectManager()
  async generateEntityColumns(
    entityKey: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<SettingsTypes.ViewConfigurationColumnDTO[] | null> {
    if (!this.entityDiscoveryService_.isInitialized()) {
      return null
    }

    const entity = this.entityDiscoveryService_.getEntity(entityKey)
    if (!entity) {
      return null
    }

    const labels = await this.propertyLabelService_.list(
      { entity: entity.name },
      {},
      sharedContext
    )

    const propertyLabelsMap = new Map<string, PropertyLabelType>()
    for (const label of labels) {
      propertyLabelsMap.set(label.property, {
        id: label.id,
        entity: label.entity,
        property: label.property,
        label: label.label,
        description: label.description,
      })
    }

    const columns = generateEntityColumns(
      this.entityDiscoveryService_,
      entityKey,
      propertyLabelsMap
    )

    return await this.baseRepository_.serialize<
      SettingsTypes.ViewConfigurationColumnDTO[]
    >(columns)
  }
}
