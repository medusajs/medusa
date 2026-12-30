import {
  Context,
  CustomerAddressDTO,
  CustomerDTO,
  CustomerGroupCustomerDTO,
  CustomerGroupDTO,
  CustomerTypes,
  DAL,
  ICustomerModuleService,
  InferEntityType,
  InternalModuleDeclaration,
  ModuleJoinerConfig,
  ModulesSdkTypes,
} from "@medusajs/framework/types"

import {
  EmitEvents,
  InjectManager,
  InjectTransactionManager,
  isObject,
  isString,
  MedusaContext,
  MedusaService,
  normalizeBulkUpdateInput,
  NormalizeUpdateArgs,
} from "@medusajs/framework/utils"
import {
  Customer,
  CustomerAddress,
  CustomerGroup,
  CustomerGroupCustomer,
} from "@models"
import { joinerConfig } from "../joiner-config"

type InjectedDependencies = {
  baseRepository: DAL.RepositoryService
  customerService: ModulesSdkTypes.IMedusaInternalService<any>
  customerAddressService: ModulesSdkTypes.IMedusaInternalService<any>
  customerGroupService: ModulesSdkTypes.IMedusaInternalService<any>
  customerGroupCustomerService: ModulesSdkTypes.IMedusaInternalService<any>
}

export default class CustomerModuleService
  extends MedusaService<{
    CustomerAddress: { dto: CustomerAddressDTO }
    Customer: { dto: CustomerDTO }
    CustomerGroup: { dto: CustomerGroupDTO }
    CustomerGroupCustomer: { dto: CustomerGroupCustomerDTO }
  }>({
    CustomerAddress,
    Customer,
    CustomerGroup,
    CustomerGroupCustomer,
  })
  implements ICustomerModuleService
{
  protected baseRepository_: DAL.RepositoryService
  protected customerService_: ModulesSdkTypes.IMedusaInternalService<
    InferEntityType<typeof Customer>
  >
  protected customerAddressService_: ModulesSdkTypes.IMedusaInternalService<
    InferEntityType<typeof CustomerAddress>
  >
  protected customerGroupService_: ModulesSdkTypes.IMedusaInternalService<
    InferEntityType<typeof CustomerGroup>
  >
  protected customerGroupCustomerService_: ModulesSdkTypes.IMedusaInternalService<
    InferEntityType<typeof CustomerGroupCustomer>
  >

  constructor(
    {
      baseRepository,
      customerService,
      customerAddressService,
      customerGroupService,
      customerGroupCustomerService,
    }: InjectedDependencies,
    protected readonly moduleDeclaration: InternalModuleDeclaration
  ) {
    // @ts-ignore
    super(...arguments)

    this.baseRepository_ = baseRepository
    this.customerService_ = customerService
    this.customerAddressService_ = customerAddressService
    this.customerGroupService_ = customerGroupService
    this.customerGroupCustomerService_ = customerGroupCustomerService
  }

  __joinerConfig(): ModuleJoinerConfig {
    return joinerConfig
  }

  // @ts-expect-error
  async createCustomers(
    data: CustomerTypes.CreateCustomerDTO,
    sharedContext?: Context
  ): Promise<CustomerTypes.CustomerDTO>

  async createCustomers(
    data: CustomerTypes.CreateCustomerDTO[],
    sharedContext?: Context
  ): Promise<CustomerTypes.CustomerDTO[]>

  @InjectManager()
  @EmitEvents()
  async createCustomers(
    dataOrArray:
      CustomerTypes.CreateCustomerDTO | CustomerTypes.CreateCustomerDTO[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<CustomerTypes.CustomerDTO | CustomerTypes.CustomerDTO[]> {
    const customers = await this.createCustomers_(dataOrArray, sharedContext)

    const serialized = await this.baseRepository_.serialize<
      CustomerTypes.CustomerDTO[]
    >(customers, {
      populate: true,
    })

    return Array.isArray(dataOrArray) ? serialized : serialized[0]
  }

  @InjectTransactionManager()
  async createCustomers_(
    dataOrArray:
      CustomerTypes.CreateCustomerDTO | CustomerTypes.CreateCustomerDTO[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<InferEntityType<typeof Customer>[]> {
    const data = Array.isArray(dataOrArray) ? dataOrArray : [dataOrArray]
    const customerAttributes = data.map(({ addresses, ...rest }) => {
      return rest
    })

    const customers = await this.customerService_.create(
      customerAttributes,
      sharedContext
    )

    const addressDataWithCustomerIds = data
      .map(({ addresses }, i) => {
        if (!addresses) {
          return []
        }

        return addresses.map((address) => ({
          ...address,
          customer_id: customers[i].id,
        }))
      })
      .flat()

    await this.createCustomerAddresses(
      addressDataWithCustomerIds,
      sharedContext
    )

    return customers
  }

  // @ts-expect-error
  updateCustomers(
    customerId: string,
    data: CustomerTypes.CustomerUpdatableFields,
    sharedContext?: Context
  ): Promise<CustomerTypes.CustomerDTO>
  // @ts-expect-error
  updateCustomers(
    customerIds: string[],
    data: CustomerTypes.CustomerUpdatableFields,
    sharedContext?: Context
  ): Promise<CustomerTypes.CustomerDTO[]>
  // @ts-expect-error
  updateCustomers(
    selector: CustomerTypes.FilterableCustomerProps,
    data: CustomerTypes.CustomerUpdatableFields,
    sharedContext?: Context
  ): Promise<CustomerTypes.CustomerDTO[]>
  // @ts-expect-error
  updateCustomers(
    data: CustomerTypes.UpdateCustomerWithIdDTO,
    sharedContext?: Context
  ): Promise<CustomerTypes.CustomerDTO>
  // @ts-expect-error
  updateCustomers(
    data: CustomerTypes.UpdateCustomerWithSelectorDTO,
    sharedContext?: Context
  ): Promise<CustomerTypes.CustomerDTO[]>
  // @ts-expect-error
  updateCustomers(
    data: (
      | CustomerTypes.UpdateCustomerWithIdDTO
      | CustomerTypes.UpdateCustomerWithSelectorDTO
    )[],
    sharedContext?: Context
  ): Promise<CustomerTypes.CustomerDTO[]>

  @NormalizeUpdateArgs()
  @InjectManager()
  @EmitEvents()
  // @ts-expect-error
  async updateCustomers(
    idsOrSelectorOrData:
      | string
      | string[]
      | CustomerTypes.FilterableCustomerProps
      | (
          | CustomerTypes.UpdateCustomerWithIdDTO
          | CustomerTypes.UpdateCustomerWithSelectorDTO
        )[],
    data: CustomerTypes.CustomerUpdatableFields,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<CustomerTypes.CustomerDTO | CustomerTypes.CustomerDTO[]> {
    const customers = await this.updateCustomers_(
      idsOrSelectorOrData,
      data,
      sharedContext
    )

    return await this.baseRepository_.serialize<
      CustomerTypes.CustomerDTO | CustomerTypes.CustomerDTO[]
    >(customers)
  }

  @InjectTransactionManager()
  protected async updateCustomers_(
    idsOrSelectorOrData:
      | string
      | string[]
      | CustomerTypes.FilterableCustomerProps
      | (
          | CustomerTypes.UpdateCustomerWithIdDTO
          | CustomerTypes.UpdateCustomerWithSelectorDTO
        )[],
    data: CustomerTypes.CustomerUpdatableFields,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<
    InferEntityType<typeof Customer>[] | InferEntityType<typeof Customer>
  > {
    let updateData:
      | CustomerTypes.UpdateCustomerDTO
      | CustomerTypes.UpdateCustomerDTO[]
      | {
          selector: CustomerTypes.FilterableCustomerProps
          data: CustomerTypes.CustomerUpdatableFields
        }

    if (isString(idsOrSelectorOrData)) {
      updateData = {
        id: idsOrSelectorOrData,
        ...data,
      }
    } else if (
      !data &&
      Array.isArray(idsOrSelectorOrData) &&
      idsOrSelectorOrData.some(isObject)
    ) {
      updateData =
        await normalizeBulkUpdateInput<CustomerTypes.CustomerUpdatableFields>(
          idsOrSelectorOrData as (
            | CustomerTypes.UpdateCustomerWithIdDTO
            | CustomerTypes.UpdateCustomerWithSelectorDTO
          )[],
          this.customerService_,
          sharedContext
        )
    } else if (Array.isArray(idsOrSelectorOrData)) {
      updateData = (idsOrSelectorOrData as string[]).map((id) => ({
        id,
        ...data,
      }))
    } else {
      updateData = {
        selector: idsOrSelectorOrData as CustomerTypes.FilterableCustomerProps,
        data: data,
      }
    }

    const customers = await this.customerService_.update(
      updateData,
      sharedContext
    )

    return customers
  }

  // @ts-expect-error
  async createCustomerGroups(
    dataOrArrayOfData: CustomerTypes.CreateCustomerGroupDTO,
    sharedContext?: Context
  ): Promise<CustomerTypes.CustomerGroupDTO>

  // @ts-expect-error
  async createCustomerGroups(
    dataOrArrayOfData: CustomerTypes.CreateCustomerGroupDTO[],
    sharedContext?: Context
  ): Promise<CustomerTypes.CustomerGroupDTO[]>

  @InjectManager()
  @EmitEvents()
  // @ts-expect-error
  async createCustomerGroups(
    dataOrArrayOfData:
      | CustomerTypes.CreateCustomerGroupDTO
      | CustomerTypes.CreateCustomerGroupDTO[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<
    CustomerTypes.CustomerGroupDTO | CustomerTypes.CustomerGroupDTO[]
  > {
    const groups = await this.createCustomerGroups_(
      dataOrArrayOfData,
      sharedContext
    )

    return await this.baseRepository_.serialize<
      CustomerTypes.CustomerGroupDTO | CustomerTypes.CustomerGroupDTO[]
    >(groups)
  }

  @InjectTransactionManager()
  protected async createCustomerGroups_(
    dataOrArrayOfData:
      | CustomerTypes.CreateCustomerGroupDTO
      | CustomerTypes.CreateCustomerGroupDTO[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<
    | InferEntityType<typeof CustomerGroup>[]
    | InferEntityType<typeof CustomerGroup>
  > {
    const groups = await this.customerGroupService_.create(
      dataOrArrayOfData,
      sharedContext
    )

    return groups
  }

  // @ts-expect-error
  async updateCustomerGroups(
    groupId: string,
    data: CustomerTypes.CustomerGroupUpdatableFields,
    sharedContext?: Context
  ): Promise<CustomerTypes.CustomerGroupDTO>
  // @ts-expect-error
  async updateCustomerGroups(
    groupIds: string[],
    data: CustomerTypes.CustomerGroupUpdatableFields,
    sharedContext?: Context
  ): Promise<CustomerTypes.CustomerGroupDTO[]>
  // @ts-expect-error
  async updateCustomerGroups(
    selector: CustomerTypes.FilterableCustomerGroupProps,
    data: CustomerTypes.CustomerGroupUpdatableFields,
    sharedContext?: Context
  ): Promise<CustomerTypes.CustomerGroupDTO[]>
  // @ts-expect-error
  async updateCustomerGroups(
    data: CustomerTypes.UpdateCustomerGroupWithIdDTO,
    sharedContext?: Context
  ): Promise<CustomerTypes.CustomerGroupDTO>
  // @ts-expect-error
  async updateCustomerGroups(
    data: CustomerTypes.UpdateCustomerGroupWithSelectorDTO,
    sharedContext?: Context
  ): Promise<CustomerTypes.CustomerGroupDTO[]>
  // @ts-expect-error
  async updateCustomerGroups(
    data: (
      | CustomerTypes.UpdateCustomerGroupWithIdDTO
      | CustomerTypes.UpdateCustomerGroupWithSelectorDTO
    )[],
    sharedContext?: Context
  ): Promise<CustomerTypes.CustomerGroupDTO[]>

  @NormalizeUpdateArgs()
  @InjectManager()
  @EmitEvents()
  // @ts-expect-error
  async updateCustomerGroups(
    groupIdOrSelectorOrData:
      | string
      | string[]
      | CustomerTypes.FilterableCustomerGroupProps
      | (
          | CustomerTypes.UpdateCustomerGroupWithIdDTO
          | CustomerTypes.UpdateCustomerGroupWithSelectorDTO
        )[],
    data: CustomerTypes.CustomerGroupUpdatableFields,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<
    CustomerTypes.CustomerGroupDTO | CustomerTypes.CustomerGroupDTO[]
  > {
    const groups = await this.updateCustomerGroups_(
      groupIdOrSelectorOrData,
      data,
      sharedContext
    )

    return await this.baseRepository_.serialize<
      CustomerTypes.CustomerGroupDTO | CustomerTypes.CustomerGroupDTO[]
    >(groups)
  }

  @InjectTransactionManager()
  protected async updateCustomerGroups_(
    groupIdOrSelectorOrData:
      | string
      | string[]
      | CustomerTypes.FilterableCustomerGroupProps
      | (
          | CustomerTypes.UpdateCustomerGroupWithIdDTO
          | CustomerTypes.UpdateCustomerGroupWithSelectorDTO
        )[],
    data: CustomerTypes.CustomerGroupUpdatableFields,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<
    | InferEntityType<typeof CustomerGroup>[]
    | InferEntityType<typeof CustomerGroup>
  > {
    let updateData:
      | CustomerTypes.UpdateCustomerGroupDTO
      | CustomerTypes.UpdateCustomerGroupDTO[]
      | {
          selector: CustomerTypes.FilterableCustomerGroupProps
          data: CustomerTypes.CustomerGroupUpdatableFields
        }

    if (
      !data &&
      Array.isArray(groupIdOrSelectorOrData) &&
      groupIdOrSelectorOrData.some(isObject)
    ) {
      updateData =
        await normalizeBulkUpdateInput<CustomerTypes.CustomerGroupUpdatableFields>(
          groupIdOrSelectorOrData as (
            | CustomerTypes.UpdateCustomerGroupWithIdDTO
            | CustomerTypes.UpdateCustomerGroupWithSelectorDTO
          )[],
          this.customerGroupService_,
          sharedContext
        )
    } else if (
      isString(groupIdOrSelectorOrData) ||
      Array.isArray(groupIdOrSelectorOrData)
    ) {
      const groupIds = Array.isArray(groupIdOrSelectorOrData)
        ? (groupIdOrSelectorOrData as string[])
        : [groupIdOrSelectorOrData]
      updateData = groupIds.map((id) => ({
        id,
        ...data,
      }))
    } else {
      updateData = {
        selector:
          groupIdOrSelectorOrData as CustomerTypes.FilterableCustomerGroupProps,
        data: data,
      }
    }

    const groups = await this.customerGroupService_.update(
      updateData,
      sharedContext
    )

    if (isString(groupIdOrSelectorOrData)) {
      return groups[0]
    }

    return groups
  }

  async addCustomerToGroup(
    groupCustomerPair: CustomerTypes.GroupCustomerPair,
    sharedContext?: Context
  ): Promise<{ id: string }>

  async addCustomerToGroup(
    groupCustomerPairs: CustomerTypes.GroupCustomerPair[],
    sharedContext?: Context
  ): Promise<{ id: string }[]>

  @InjectManager()
  @EmitEvents()
  async addCustomerToGroup(
    data: CustomerTypes.GroupCustomerPair | CustomerTypes.GroupCustomerPair[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ id: string } | { id: string }[]> {
    const groupCustomers = await this.addCustomerToGroup_(data, sharedContext)

    return groupCustomers
  }

  @InjectTransactionManager()
  protected async addCustomerToGroup_(
    data: CustomerTypes.GroupCustomerPair | CustomerTypes.GroupCustomerPair[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<{ id: string } | { id: string }[]> {
    const groupCustomers = await this.customerGroupCustomerService_.create(
      data,
      sharedContext
    )

    if (Array.isArray(data)) {
      return (
        groupCustomers as unknown as InferEntityType<
          typeof CustomerGroupCustomer
        >[]
      ).map((gc) => ({ id: gc.id }))
    }

    return { id: groupCustomers.id }
  }

  // @ts-expect-error
  async createCustomerAddresses(
    addresses: CustomerTypes.CreateCustomerAddressDTO[],
    sharedContext?: Context
  ): Promise<CustomerTypes.CustomerAddressDTO[]>
  // @ts-expect-error
  async createCustomerAddresses(
    address: CustomerTypes.CreateCustomerAddressDTO,
    sharedContext?: Context
  ): Promise<CustomerTypes.CustomerAddressDTO>

  @InjectManager()
  @EmitEvents()
  // @ts-expect-error
  async createCustomerAddresses(
    data:
      | CustomerTypes.CreateCustomerAddressDTO
      | CustomerTypes.CreateCustomerAddressDTO[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<
    CustomerTypes.CustomerAddressDTO | CustomerTypes.CustomerAddressDTO[]
  > {
    const addresses = await this.createCustomerAddresses_(data, sharedContext)

    const serialized = await this.baseRepository_.serialize<
      CustomerTypes.CustomerAddressDTO[]
    >(addresses, { populate: true })

    if (Array.isArray(data)) {
      return serialized
    }

    return serialized[0]
  }

  @InjectTransactionManager()
  private async createCustomerAddresses_(
    data:
      | CustomerTypes.CreateCustomerAddressDTO
      | CustomerTypes.CreateCustomerAddressDTO[],
    @MedusaContext() sharedContext: Context = {}
  ) {
    return await this.customerAddressService_.create(
      Array.isArray(data) ? data : [data],
      sharedContext
    )
  }

  // @ts-expect-error
  async updateCustomerAddresses(
    addressId: string,
    data: CustomerTypes.UpdateCustomerAddressDTO,
    sharedContext?: Context
  ): Promise<CustomerTypes.CustomerAddressDTO>
  // @ts-expect-error
  async updateCustomerAddresses(
    addressIds: string[],
    data: CustomerTypes.UpdateCustomerAddressDTO,
    sharedContext?: Context
  ): Promise<CustomerTypes.CustomerAddressDTO[]>
  // @ts-expect-error
  async updateCustomerAddresses(
    selector: CustomerTypes.FilterableCustomerAddressProps,
    data: CustomerTypes.UpdateCustomerAddressDTO,
    sharedContext?: Context
  ): Promise<CustomerTypes.CustomerAddressDTO[]>
  // @ts-expect-error
  async updateCustomerAddresses(
    data: CustomerTypes.UpdateCustomerAddressWithIdDTO,
    sharedContext?: Context
  ): Promise<CustomerTypes.CustomerAddressDTO>
  // @ts-expect-error
  async updateCustomerAddresses(
    data: CustomerTypes.UpdateCustomerAddressWithSelectorDTO,
    sharedContext?: Context
  ): Promise<CustomerTypes.CustomerAddressDTO[]>
  // @ts-expect-error
  async updateCustomerAddresses(
    data: (
      | CustomerTypes.UpdateCustomerAddressWithIdDTO
      | CustomerTypes.UpdateCustomerAddressWithSelectorDTO
    )[],
    sharedContext?: Context
  ): Promise<CustomerTypes.CustomerAddressDTO[]>

  @NormalizeUpdateArgs()
  @InjectManager()
  @EmitEvents()
  // @ts-expect-error
  async updateCustomerAddresses(
    addressIdOrSelectorOrData:
      | string
      | string[]
      | CustomerTypes.FilterableCustomerAddressProps
      | (
          | CustomerTypes.UpdateCustomerAddressWithIdDTO
          | CustomerTypes.UpdateCustomerAddressWithSelectorDTO
        )[],
    data: CustomerTypes.UpdateCustomerAddressDTO,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<
    CustomerTypes.CustomerAddressDTO | CustomerTypes.CustomerAddressDTO[]
  > {
    const addresses = await this.updateCustomerAddresses_(
      addressIdOrSelectorOrData,
      data,
      sharedContext
    )

    return await this.baseRepository_.serialize<
      CustomerTypes.CustomerAddressDTO | CustomerTypes.CustomerAddressDTO[]
    >(addresses)
  }

  @InjectTransactionManager()
  protected async updateCustomerAddresses_(
    addressIdOrSelectorOrData:
      | string
      | string[]
      | CustomerTypes.FilterableCustomerAddressProps
      | (
          | CustomerTypes.UpdateCustomerAddressWithIdDTO
          | CustomerTypes.UpdateCustomerAddressWithSelectorDTO
        )[],
    data: CustomerTypes.UpdateCustomerAddressDTO,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<
    | InferEntityType<typeof CustomerAddress>[]
    | InferEntityType<typeof CustomerAddress>
  > {
    let updateData:
      | CustomerTypes.UpdateCustomerAddressDTO[]
      | {
          selector: CustomerTypes.FilterableCustomerAddressProps
          data: CustomerTypes.UpdateCustomerAddressDTO
        }
    if (isString(addressIdOrSelectorOrData)) {
      updateData = [
        {
          id: addressIdOrSelectorOrData,
          ...data,
        },
      ]
    } else if (
      !data &&
      Array.isArray(addressIdOrSelectorOrData) &&
      addressIdOrSelectorOrData.some(isObject)
    ) {
      updateData =
        await normalizeBulkUpdateInput<CustomerTypes.UpdateCustomerAddressDTO>(
          addressIdOrSelectorOrData as (
            | CustomerTypes.UpdateCustomerAddressWithIdDTO
            | CustomerTypes.UpdateCustomerAddressWithSelectorDTO
          )[],
          this.customerAddressService_,
          sharedContext
        )
    } else if (Array.isArray(addressIdOrSelectorOrData)) {
      updateData = (addressIdOrSelectorOrData as string[]).map((id) => ({
        id,
        ...data,
      }))
    } else {
      updateData = {
        selector:
          addressIdOrSelectorOrData as CustomerTypes.FilterableCustomerAddressProps,
        data,
      }
    }

    const addresses = await this.customerAddressService_.update(
      updateData,
      sharedContext
    )

    if (isString(addressIdOrSelectorOrData)) {
      return addresses[0]
    }

    return addresses
  }

  async removeCustomerFromGroup(
    groupCustomerPair: CustomerTypes.GroupCustomerPair,
    sharedContext?: Context
  ): Promise<void>
  async removeCustomerFromGroup(
    groupCustomerPairs: CustomerTypes.GroupCustomerPair[],
    sharedContext?: Context
  ): Promise<void>

  @InjectManager()
  @EmitEvents()
  async removeCustomerFromGroup(
    data: CustomerTypes.GroupCustomerPair | CustomerTypes.GroupCustomerPair[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<void> {
    await this.removeCustomerFromGroup_(data, sharedContext)
  }

  @InjectTransactionManager()
  protected async removeCustomerFromGroup_(
    data: CustomerTypes.GroupCustomerPair | CustomerTypes.GroupCustomerPair[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<void> {
    const pairs = Array.isArray(data) ? data : [data]
    const groupCustomers = await this.customerGroupCustomerService_.list({
      $or: pairs,
    })
    await this.customerGroupCustomerService_.delete(
      groupCustomers.map((gc) => gc.id),
      sharedContext
    )
  }
}
