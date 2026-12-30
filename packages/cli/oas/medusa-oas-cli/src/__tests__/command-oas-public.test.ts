import { parse } from "@readme/openapi-parser"
import { execute } from "../command-oas"

jest.mock("@readme/openapi-parser", () => ({
  parse: jest.fn(),
  validate: jest.fn().mockResolvedValue({ valid: true }),
  compileErrors: jest.fn(),
}))

jest.mock("../utils/combine-oas", () => ({
  combineOAS: jest.fn(async (adminOAS) => adminOAS),
}))

jest.mock("commander", () => {
  class Option {
    choices() {
      return this
    }
    makeOptionMandatory() {
      return this
    }
    default() {
      return this
    }
  }
  return { Command: jest.fn(), Option }
})

const parseMock = parse as jest.Mock
const medusaVersion: string = require("@medusajs/medusa/package.json").version

const getBaseOpenApi = () => ({
  openapi: "3.0.0",
  info: { title: "Test", version: "0.0.0" },
  paths: {},
  components: {},
})

describe("command oas - public OAS", () => {
  beforeEach(() => {
    parseMock.mockReset()
    jest.spyOn(console, "log").mockImplementation(() => {})
    jest.spyOn(console, "warn").mockImplementation(() => {})
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it("should download the public OAS of the installed Medusa version", async () => {
    parseMock.mockResolvedValue(getBaseOpenApi())

    await execute({ type: "admin", dryRun: true, outDir: process.cwd() })

    expect(parseMock).toHaveBeenCalledTimes(1)
    expect(parseMock).toHaveBeenCalledWith(
      `https://docs.medusajs.com/api/download/admin?version=${encodeURIComponent(
        medusaVersion
      )}`
    )
  })

  it("should download the versioned public OAS of each API type for combined", async () => {
    parseMock.mockImplementation(async () => getBaseOpenApi())

    await execute({ type: "combined", dryRun: true, outDir: process.cwd() })

    expect(parseMock.mock.calls.map(([url]) => url)).toEqual([
      `https://docs.medusajs.com/api/download/admin?version=${encodeURIComponent(
        medusaVersion
      )}`,
      `https://docs.medusajs.com/api/download/store?version=${encodeURIComponent(
        medusaVersion
      )}`,
    ])
  })

  it("should fall back to the latest public OAS when the installed version has none", async () => {
    parseMock.mockImplementation(async (url: string) => {
      if (url.includes("?version=")) {
        throw new Error("Error downloading file: HTTP ERROR 404")
      }
      return getBaseOpenApi()
    })

    await execute({ type: "store", dryRun: true, outDir: process.cwd() })

    expect(parseMock).toHaveBeenLastCalledWith(
      "https://docs.medusajs.com/api/download/store"
    )
    expect(console.warn).toHaveBeenCalled()
  })

  it("should keep the version of the latest public OAS when falling back", async () => {
    parseMock.mockImplementation(async (url: string) => {
      if (url.includes("?version=")) {
        throw new Error(`Error downloading ${url}: HTTP ERROR 404`)
      }
      return {
        ...getBaseOpenApi(),
        info: { title: "Test", version: "99.0.0" },
      }
    })
    const writeFileSpy = jest
      .spyOn(require("fs/promises"), "writeFile")
      .mockResolvedValue(undefined)
    jest.spyOn(require("fs/promises"), "mkdir").mockResolvedValue(undefined)

    await execute({ type: "admin", outDir: process.cwd() })

    const written = JSON.parse(writeFileSpy.mock.calls[0][1] as string)
    expect(written.info.version).toEqual("99.0.0")
  })

  it("should set the installed Medusa version when the versioned public OAS is downloaded", async () => {
    parseMock.mockResolvedValue(getBaseOpenApi())
    const writeFileSpy = jest
      .spyOn(require("fs/promises"), "writeFile")
      .mockResolvedValue(undefined)
    jest.spyOn(require("fs/promises"), "mkdir").mockResolvedValue(undefined)

    await execute({ type: "admin", outDir: process.cwd() })

    const written = JSON.parse(writeFileSpy.mock.calls[0][1] as string)
    expect(written.info.version).toEqual(medusaVersion)
  })

  it.each([
    "Error downloading https://docs.medusajs.com/api/download/admin: fetch failed",
    "Error downloading https://docs.medusajs.com/api/download/admin: HTTP ERROR 503",
  ])(
    "should fail instead of falling back when the versioned request fails with: %s",
    async (message) => {
      parseMock.mockImplementation(async (url: string) => {
        if (url.includes("?version=")) {
          throw new Error(message)
        }
        return getBaseOpenApi()
      })

      await expect(
        execute({ type: "admin", dryRun: true, outDir: process.cwd() })
      ).rejects.toThrow(message)

      expect(parseMock).toHaveBeenCalledTimes(1)
    }
  )
})
