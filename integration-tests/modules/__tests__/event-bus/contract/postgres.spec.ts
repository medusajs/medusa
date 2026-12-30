import { postgresProvider } from "../../../helpers/event-bus-contract/providers"
import { eventBusContractSuite } from "../../../helpers/event-bus-contract/suite"

jest.setTimeout(30_000)

eventBusContractSuite(postgresProvider())
