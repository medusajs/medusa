import { IModuleService, ModuleResolution } from "@medusajs/types"
import {
  createMedusaContainer,
  getProviderRegistrationKey,
  upperCaseFirst,
} from "@medusajs/utils"
import { join } from "path"
import {
  ModuleWithDmlMixedWithoutJoinerConfigFixtures,
  ModuleWithDmlWithoutJoinerConfigFixtures,
  ModuleWithJoinerConfigFixtures,
  ModuleWithoutJoinerConfigFixtures,
} from "../__fixtures__"
import { ModuleService as ModuleServiceWithProvider } from "../__fixtures__/module-with-providers"
import { ModuleProviderService as ModuleServiceWithProviderProvider1 } from "../__fixtures__/module-with-providers/provider-1"
import { ModuleProvider2Service as ModuleServiceWithProviderProvider2 } from "../__fixtures__/module-with-providers/provider-2"
import { loaderCalls as providerLoaderCalls } from "../__fixtures__/module-with-providers/provider-with-loader"
import { loadInternalModule, loadResources } from "../load-internal"

const container = createMedusaContainer()
describe("load internal", () => {
  describe("loadResources", () => {
    describe("when loading the module resources from a path", () => {
      test("should return the correct resources and generate the correct joiner config from a mix of DML entities and mikro orm entities", async () => {
        const { ModuleService, EntityModel, dmlEntity } =
          ModuleWithDmlMixedWithoutJoinerConfigFixtures

        const moduleResolution: ModuleResolution = {
          resolutionPath: join(
            __dirname,
            "../__fixtures__/module-with-dml-mixed-without-joiner-config"
          ),
          definition: {
            key: "module-with-dml-mixed-without-joiner-config",
            label: "Module with DML mixed without joiner config",
            defaultPackage: false,
            defaultModuleDeclaration: {
              scope: "internal",
            },
          },
        }

        expect(
          (ModuleService.prototype as IModuleService).__joinerConfig
        ).toBeUndefined()

        const resources = await loadResources({
          container,
          moduleResolution,
          discoveryPath: moduleResolution.resolutionPath as string,
        })

        expect(resources).toBeDefined()
        expect(resources.services).toHaveLength(1)
        expect(resources.services[0]).toEqual(ModuleService)
        expect(resources.models).toHaveLength(2)
        expect(resources.models.map((model) => model.name)).toEqual(
          expect.arrayContaining([
            upperCaseFirst(dmlEntity.name),
            upperCaseFirst(EntityModel.name),
          ])
        )
        expect(resources.repositories).toHaveLength(0)
        expect(resources.loaders).toHaveLength(2)
        expect(resources.loaders.map((loader) => loader.name)).toEqual([
          "connectionLoader",
          "containerLoader",
        ])
        expect(resources.moduleService).toEqual(ModuleService)

        expect(
          (resources.moduleService.prototype as IModuleService).__joinerConfig
        ).toBeDefined()

        const generatedJoinerConfig = (
          resources.moduleService.prototype as IModuleService
        ).__joinerConfig?.()!

        expect(generatedJoinerConfig).toEqual(
          expect.objectContaining({
            serviceName: "module-with-dml-mixed-without-joiner-config",
            primaryKeys: ["id"],
            linkableKeys: {
              dml_entity_id: "DmlEntity",
              entity_model_id: "EntityModel",
            },
            alias: [
              {
                name: ["dml_entity", "dml_entities"],
                entity: "DmlEntity",
                __internal: {
                  crossjoinable: [
                    "id",
                    "name",
                    "created_at",
                    "updated_at",
                    "deleted_at",
                  ],
                  tableName: "dml_entity",
                },
                args: {
                  methodSuffix: "DmlEntities",
                },
              },
              {
                name: ["entity_model", "entity_models"],
                entity: "EntityModel",
                args: {
                  methodSuffix: "EntityModels",
                },
              },
            ],
          })
        )
      })

      test("should return the correct resources and generate the correct joiner config from DML entities", async () => {
        const { ModuleService, entityModel, dmlEntity } =
          ModuleWithDmlWithoutJoinerConfigFixtures

        const moduleResolution: ModuleResolution = {
          resolutionPath: join(
            __dirname,
            "../__fixtures__/module-with-dml-without-joiner-config"
          ),
          definition: {
            key: "module-with-dml-without-joiner-config",
            label: "Module with DML without joiner config",
            defaultPackage: false,
            defaultModuleDeclaration: {
              scope: "internal",
            },
          },
        }

        expect(
          (ModuleService.prototype as IModuleService).__joinerConfig
        ).toBeUndefined()

        const resources = await loadResources({
          container,
          moduleResolution,
          discoveryPath: moduleResolution.resolutionPath as string,
        })

        expect(resources).toBeDefined()
        expect(resources.services).toHaveLength(1)
        expect(resources.services[0]).toEqual(ModuleService)
        expect(resources.models).toHaveLength(2)
        expect(resources.models.map((model) => model.name)).toEqual(
          expect.arrayContaining([
            upperCaseFirst(dmlEntity.name),
            upperCaseFirst(entityModel.name),
          ])
        )
        expect(resources.repositories).toHaveLength(0)
        expect(resources.loaders).toHaveLength(2)
        expect(resources.loaders.map((loader) => loader.name)).toEqual([
          "connectionLoader",
          "containerLoader",
        ])
        expect(resources.moduleService).toEqual(ModuleService)

        expect(
          (resources.moduleService.prototype as IModuleService).__joinerConfig
        ).toBeDefined()

        const generatedJoinerConfig = (
          resources.moduleService.prototype as IModuleService
        ).__joinerConfig?.()!

        expect(generatedJoinerConfig).toEqual(
          expect.objectContaining({
            serviceName: "module-with-dml-without-joiner-config",
            primaryKeys: ["id"],
            linkableKeys: {
              entity_model_id: "EntityModel",
              dml_entity_id: "DmlEntity",
            },
            alias: [
              {
                name: ["entity_model", "entity_models"],
                entity: "EntityModel",
                __internal: {
                  crossjoinable: [
                    "id",
                    "name",
                    "created_at",
                    "updated_at",
                    "deleted_at",
                  ],
                  tableName: "entity_model",
                },
                args: {
                  methodSuffix: "EntityModels",
                },
              },
              {
                name: ["dml_entity", "dml_entities"],
                entity: "DmlEntity",
                __internal: {
                  crossjoinable: [
                    "id",
                    "name",
                    "created_at",
                    "updated_at",
                    "deleted_at",
                  ],
                  tableName: "dml_entity",
                },
                args: {
                  methodSuffix: "DmlEntities",
                },
              },
            ],
          })
        )
      })

      test("should return the correct resources and generate the correct joiner config from mikro orm entities", async () => {
        const { ModuleService, EntityModel, Entity2 } =
          ModuleWithoutJoinerConfigFixtures

        const moduleResolution: ModuleResolution = {
          resolutionPath: join(
            __dirname,
            "../__fixtures__/module-without-joiner-config"
          ),
          definition: {
            key: "module-without-joiner-config",
            label: "Module without joiner config",
            defaultPackage: false,
            defaultModuleDeclaration: {
              scope: "internal",
            },
          },
        }

        expect(
          (ModuleService.prototype as IModuleService).__joinerConfig
        ).toBeUndefined()

        const resources = await loadResources({
          container,
          moduleResolution,
          discoveryPath: moduleResolution.resolutionPath as string,
        })

        expect(resources).toBeDefined()
        expect(resources.services).toHaveLength(1)
        expect(resources.services[0]).toEqual(ModuleService)
        expect(resources.models).toHaveLength(2)
        expect(resources.models.map((model) => model.name)).toEqual(
          expect.arrayContaining([
            upperCaseFirst(EntityModel.name),
            upperCaseFirst(Entity2.name),
          ])
        )
        expect(resources.repositories).toHaveLength(0)
        expect(resources.loaders).toHaveLength(2)
        expect(resources.loaders.map((loader) => loader.name)).toEqual([
          "connectionLoader",
          "containerLoader",
        ])
        expect(resources.moduleService).toEqual(ModuleService)

        expect(
          (resources.moduleService.prototype as IModuleService).__joinerConfig
        ).toBeDefined()

        const generatedJoinerConfig = (
          resources.moduleService.prototype as IModuleService
        ).__joinerConfig?.()!

        expect(generatedJoinerConfig).toEqual({
          serviceName: "module-without-joiner-config",
          primaryKeys: ["id"],
          idPrefixToEntityName: {},
          linkableKeys: {
            entity2_id: "Entity2",
            entity_model_id: "EntityModel",
          },
          schema: "",
          alias: [
            {
              name: ["entity2", "entity2s"],
              entity: "Entity2",
              args: {
                methodSuffix: "Entity2s",
              },
            },
            {
              name: ["entity_model", "entity_models"],
              entity: "EntityModel",
              args: {
                methodSuffix: "EntityModels",
              },
            },
          ],
        })
      })

      test("should return the correct resources and use the given joiner config", async () => {
        const { ModuleService, EntityModel, Entity2 } =
          ModuleWithJoinerConfigFixtures

        const moduleResolution: ModuleResolution = {
          resolutionPath: join(
            __dirname,
            "../__fixtures__/module-with-joiner-config"
          ),
          definition: {
            key: "module-without-joiner-config",
            label: "Module without joiner config",
            defaultPackage: false,
            defaultModuleDeclaration: {
              scope: "internal",
            },
          },
        }

        expect(
          (ModuleService.prototype as IModuleService).__joinerConfig
        ).toBeDefined()

        const resources = await loadResources({
          container,
          moduleResolution,
          discoveryPath: moduleResolution.resolutionPath as string,
        })

        expect(resources).toBeDefined()
        expect(resources.services).toHaveLength(1)
        expect(resources.services[0]).toEqual(ModuleService)
        expect(resources.models).toHaveLength(2)
        expect(resources.models.map((model) => model.name)).toEqual(
          expect.arrayContaining([
            upperCaseFirst(EntityModel.name),
            upperCaseFirst(Entity2.name),
          ])
        )
        expect(resources.repositories).toHaveLength(0)
        expect(resources.loaders).toHaveLength(2)
        expect(resources.loaders.map((loader) => loader.name)).toEqual([
          "connectionLoader",
          "containerLoader",
        ])
        expect(resources.moduleService).toEqual(ModuleService)

        const generatedJoinerConfig = (
          resources.moduleService.prototype as IModuleService
        ).__joinerConfig?.()!

        expect(generatedJoinerConfig).toEqual({
          serviceName: "module-service",
          primaryKeys: ["id"],
          idPrefixToEntityName: {},
          linkableKeys: {},
          schema: "",
          alias: [
            {
              name: ["custom_name"],
              entity: "Custom",
              args: {
                methodSuffix: "Customs",
              },
            },
          ],
        })
      })
    })
  })

  describe("loadInternalModule", () => {
    test("should load the module and its providers using their identifier", async () => {
      const moduleResolution: ModuleResolution = {
        resolutionPath: join(
          __dirname,
          "../__fixtures__/module-with-providers"
        ),
        moduleDeclaration: {
          scope: "internal",
        },
        definition: {
          key: "module-with-providers",
          label: "Module with providers",
          defaultPackage: false,
          defaultModuleDeclaration: {
            scope: "internal",
          },
        },
        options: {
          providers: [
            {
              resolve: join(
                __dirname,
                "../__fixtures__/module-with-providers/provider-1"
              ),
              id: "provider-1-id",
              options: {
                api_key: "test",
              },
            },
          ],
        },
      }

      const container = createMedusaContainer()
      await loadInternalModule({
        container: container,
        resolution: moduleResolution,
        logger: console as any,
      })

      const moduleService = container.resolve(moduleResolution.definition.key)
      const provider = (moduleService as any).container[
        getProviderRegistrationKey({
          providerId: moduleResolution.options!.providers![0].id,
          providerIdentifier: ModuleServiceWithProviderProvider1.identifier,
        })
      ]

      expect(moduleService).toBeInstanceOf(ModuleServiceWithProvider)
      expect(provider).toBeInstanceOf(ModuleServiceWithProviderProvider1)
    })

    test("should load the module and its providers using the provided id", async () => {
      const moduleResolution: ModuleResolution = {
        resolutionPath: join(
          __dirname,
          "../__fixtures__/module-with-providers"
        ),
        moduleDeclaration: {
          scope: "internal",
        },
        definition: {
          key: "module-with-providers",
          label: "Module with providers",
          defaultPackage: false,
          defaultModuleDeclaration: {
            scope: "internal",
          },
        },
        options: {
          providers: [
            {
              resolve: join(
                __dirname,
                "../__fixtures__/module-with-providers/provider-2"
              ),
              id: "provider-2-id",
              options: {
                api_key: "test",
              },
            },
          ],
        },
      }

      const container = createMedusaContainer()
      await loadInternalModule({
        container: container,
        resolution: moduleResolution,
        logger: console as any,
      })

      const moduleService = container.resolve(moduleResolution.definition.key)
      const provider = (moduleService as any).container[
        getProviderRegistrationKey({
          providerId: moduleResolution.options!.providers![0].id,
          providerIdentifier: ModuleServiceWithProviderProvider2.identifier,
        })
      ]

      expect(moduleService).toBeInstanceOf(ModuleServiceWithProvider)
      expect(provider).toBeInstanceOf(ModuleServiceWithProviderProvider2)
    })

    describe("migrationOnly mode", () => {
      const buildResolution = (key: string): ModuleResolution => ({
        resolutionPath: join(
          __dirname,
          "../__fixtures__/module-with-providers"
        ),
        moduleDeclaration: {
          scope: "internal",
        },
        definition: {
          key,
          label: "Module migration only with provider loader",
          defaultPackage: false,
          defaultModuleDeclaration: {
            scope: "internal",
          },
        },
        options: {
          providers: [
            {
              resolve: join(
                __dirname,
                "../__fixtures__/module-with-providers/provider-with-loader"
              ),
              id: "provider-with-loader-id",
            },
          ],
        },
      })

      beforeEach(() => {
        providerLoaderCalls.count = 0
      })

      test("should run the provider loaders when fully loading the module", async () => {
        await loadInternalModule({
          container: createMedusaContainer(),
          resolution: buildResolution("module-full-load-provider-loader"),
          logger: console as any,
        })

        expect(providerLoaderCalls.count).toBe(1)
      })

      test("should not run the provider loaders when migrationOnly is true", async () => {
        const container = createMedusaContainer()
        await loadInternalModule({
          container,
          resolution: buildResolution("module-migration-only-provider-loader"),
          logger: console as any,
          migrationOnly: true,
        })

        expect(providerLoaderCalls.count).toBe(0)
        expect(
          container.resolve("module-migration-only-provider-loader")
        ).toHaveProperty("__joinerConfig")
      })
    })

    describe("schemaOnly mode", () => {
      test("should only register __joinerConfig when schemaOnly is true", async () => {
        const { ModuleService } = ModuleWithJoinerConfigFixtures

        const moduleResolution: ModuleResolution = {
          resolutionPath: join(
            __dirname,
            "../__fixtures__/module-with-joiner-config"
          ),
          moduleDeclaration: {
            scope: "internal",
          },
          definition: {
            key: "module-schema-only-test",
            label: "Module schema only test",
            defaultPackage: false,
            defaultModuleDeclaration: {
              scope: "internal",
            },
          },
        }

        const container = createMedusaContainer()
        await loadInternalModule({
          container: container,
          resolution: moduleResolution,
          logger: console as any,
          schemaOnly: true,
        })

        const registeredModule = container.resolve<{
          __joinerConfig?: () => Record<string, unknown>
        }>(moduleResolution.definition.key)

        // Should NOT be an instance of the full ModuleService
        expect(registeredModule).not.toBeInstanceOf(ModuleService)

        // Should have __joinerConfig registered
        expect(registeredModule).toHaveProperty("__joinerConfig")
        expect(typeof registeredModule.__joinerConfig).toBe("function")

        // __joinerConfig should return the expected config
        const joinerConfig = registeredModule.__joinerConfig!()
        expect(joinerConfig).toEqual(
          expect.objectContaining({
            serviceName: "module-service",
            primaryKeys: ["id"],
          })
        )
      })

      test("should not instantiate the full module service when schemaOnly is true", async () => {
        const moduleResolution: ModuleResolution = {
          resolutionPath: join(
            __dirname,
            "../__fixtures__/module-with-providers"
          ),
          moduleDeclaration: {
            scope: "internal",
          },
          definition: {
            key: "module-schema-only-no-instance",
            label: "Module schema only no instance",
            defaultPackage: false,
            defaultModuleDeclaration: {
              scope: "internal",
            },
          },
          options: {
            providers: [
              {
                resolve: join(
                  __dirname,
                  "../__fixtures__/module-with-providers/provider-1"
                ),
                id: "provider-schema-only",
                options: {
                  api_key: "test",
                },
              },
            ],
          },
        }

        const container = createMedusaContainer()
        await loadInternalModule({
          container: container,
          resolution: moduleResolution,
          logger: console as any,
          schemaOnly: true,
        })

        const registeredModule = container.resolve(
          moduleResolution.definition.key
        )

        // Should NOT be an instance of the full ModuleService
        expect(registeredModule).not.toBeInstanceOf(ModuleServiceWithProvider)

        // Should only have __joinerConfig
        expect(registeredModule).toHaveProperty("__joinerConfig")

        // Should NOT have other service methods/properties
        expect(registeredModule).not.toHaveProperty("container")
      })

      test("should not register providers when schemaOnly is true", async () => {
        const moduleResolution: ModuleResolution = {
          resolutionPath: join(
            __dirname,
            "../__fixtures__/module-with-providers"
          ),
          moduleDeclaration: {
            scope: "internal",
          },
          definition: {
            key: "module-schema-only-no-providers",
            label: "Module schema only no providers",
            defaultPackage: false,
            defaultModuleDeclaration: {
              scope: "internal",
            },
          },
          options: {
            providers: [
              {
                resolve: join(
                  __dirname,
                  "../__fixtures__/module-with-providers/provider-1"
                ),
                id: "provider-schema-only-test",
                options: {
                  api_key: "test",
                },
              },
            ],
          },
        }

        const container = createMedusaContainer()
        await loadInternalModule({
          container: container,
          resolution: moduleResolution,
          logger: console as any,
          schemaOnly: true,
        })

        // Provider should NOT be registered in the container
        const providerKey = getProviderRegistrationKey({
          providerId: "provider-schema-only-test",
          providerIdentifier: ModuleServiceWithProviderProvider1.identifier,
        })

        expect(container.hasRegistration(providerKey)).toBe(false)
      })
    })
  })
})
