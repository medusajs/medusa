/* eslint-disable @typescript-eslint/no-var-requires */
var mockS3Send: jest.Mock

jest.mock("@aws-sdk/client-s3", () => {
  const actual = jest.requireActual("@aws-sdk/client-s3") as typeof import("@aws-sdk/client-s3")
  mockS3Send = jest.fn().mockResolvedValue({})
  return {
    ...actual,
    S3Client: jest.fn().mockImplementation(() => ({
      send: (...args: unknown[]) => mockS3Send(...args),
    })),
  }
})

import { S3FileService } from "../s3-file"

const baseOptions = {
  file_url: "https://media.example.com",
  access_key_id: "test",
  secret_access_key: "test",
  region: "us-east-1",
  bucket: "test-bucket",
}

const logger = { error: jest.fn(), warn: jest.fn(), info: jest.fn() } as any

describe("S3FileService delete", () => {
  beforeEach(() => {
    mockS3Send.mockReset()
    mockS3Send.mockResolvedValue({})
  })

  it("should resolve when a single file is deleted", async () => {
    const service = new S3FileService({ logger }, baseOptions)

    await expect(
      service.delete({ fileKey: "file.txt" })
    ).resolves.toBeUndefined()
  })

  it("should resolve when bulk deleted files report no errors", async () => {
    const service = new S3FileService({ logger }, baseOptions)

    await expect(
      service.delete([{ fileKey: "a.txt" }, { fileKey: "b.txt" }])
    ).resolves.toBeUndefined()
  })

  it("should throw when the single delete request fails", async () => {
    const error = Object.assign(new Error("Access Denied"), {
      name: "AccessDenied",
    })
    mockS3Send.mockRejectedValue(error)
    const service = new S3FileService({ logger }, baseOptions)

    await expect(service.delete({ fileKey: "file.txt" })).rejects.toThrow(
      "Access Denied"
    )
  })

  it("should throw when the bulk delete request fails", async () => {
    mockS3Send.mockRejectedValue(new Error("Service Unavailable"))
    const service = new S3FileService({ logger }, baseOptions)

    await expect(
      service.delete([{ fileKey: "a.txt" }, { fileKey: "b.txt" }])
    ).rejects.toThrow("Service Unavailable")
  })

  it("should throw when the bulk delete response reports files that were not deleted", async () => {
    mockS3Send.mockResolvedValue({
      Errors: [{ Key: "b.txt", Code: "AccessDenied", Message: "Access Denied" }],
    })
    const service = new S3FileService({ logger }, baseOptions)

    await expect(
      service.delete([{ fileKey: "a.txt" }, { fileKey: "b.txt" }])
    ).rejects.toThrow("b.txt")
  })

  it("should resolve when the file to delete does not exist", async () => {
    mockS3Send.mockRejectedValue(
      Object.assign(new Error("Not found"), { name: "NoSuchKey" })
    )
    const service = new S3FileService({ logger }, baseOptions)

    await expect(
      service.delete({ fileKey: "file.txt" })
    ).resolves.toBeUndefined()
  })

  it("should resolve when the bulk delete response only reports missing files", async () => {
    mockS3Send.mockResolvedValue({
      Errors: [{ Key: "b.txt", Code: "NoSuchKey", Message: "Not found" }],
    })
    const service = new S3FileService({ logger }, baseOptions)

    await expect(
      service.delete([{ fileKey: "a.txt" }, { fileKey: "b.txt" }])
    ).resolves.toBeUndefined()
  })
})
