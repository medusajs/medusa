/**
 * Tests for S3FileService.delete error handling.
 * A failed delete has to throw so callers do not get a success answer
 * for a file that is still in the bucket. A file that is already gone
 * counts as deleted.
 */

/* eslint-disable @typescript-eslint/no-var-requires */
var mockS3Send: jest.Mock

jest.mock("@aws-sdk/client-s3", () => {
  const actual = jest.requireActual(
    "@aws-sdk/client-s3"
  ) as typeof import("@aws-sdk/client-s3")
  mockS3Send = jest.fn().mockResolvedValue({})
  return {
    ...actual,
    S3Client: jest.fn().mockImplementation(() => ({
      send: (...args: unknown[]) => mockS3Send(...args),
    })),
  }
})

jest.mock("@aws-sdk/s3-request-presigner", () => ({
  getSignedUrl: jest
    .fn()
    .mockResolvedValue("https://bucket.s3.amazonaws.com/signed"),
}))

jest.mock("@aws-sdk/lib-storage", () => ({
  Upload: jest.fn().mockImplementation(() => ({
    done: jest.fn().mockResolvedValue(undefined),
  })),
}))

import { DeleteObjectCommand, DeleteObjectsCommand } from "@aws-sdk/client-s3"
import { S3FileService } from "../s3-file"

const baseOptions = {
  file_url: "https://mybucket.s3.amazonaws.com",
  region: "us-east-1",
  bucket: "test-bucket",
  access_key_id: "test-key",
  secret_access_key: "test-secret",
}

const logger = {
  error: jest.fn(),
  info: jest.fn(),
  warn: jest.fn(),
  debug: jest.fn(),
}

function s3Error(message: string, name: string, statusCode: number) {
  const error: any = new Error(message)
  error.name = name
  error.$metadata = { httpStatusCode: statusCode }
  return error
}

describe("S3FileService delete", () => {
  beforeEach(() => {
    mockS3Send.mockClear()
    mockS3Send.mockResolvedValue({})
    logger.error.mockClear()
  })

  it("resolves a single delete and sends the file key", async () => {
    const service = new S3FileService({ logger } as any, baseOptions)

    await expect(
      service.delete({ fileKey: "uploads/file-1.txt" } as any)
    ).resolves.toBeUndefined()

    expect(mockS3Send).toHaveBeenCalledTimes(1)
    const command = mockS3Send.mock.calls[0][0] as DeleteObjectCommand
    expect(command.input.Bucket).toBe("test-bucket")
    expect(command.input.Key).toBe("uploads/file-1.txt")
    expect(logger.error).not.toHaveBeenCalled()
  })

  it("resolves a bulk delete when S3 reports no per-object errors", async () => {
    mockS3Send.mockResolvedValue({
      Deleted: [{ Key: "a.txt" }, { Key: "b.txt" }],
    })
    const service = new S3FileService({ logger } as any, baseOptions)

    await expect(
      service.delete([{ fileKey: "a.txt" }, { fileKey: "b.txt" }] as any)
    ).resolves.toBeUndefined()

    const command = mockS3Send.mock.calls[0][0] as DeleteObjectsCommand
    expect(command.input.Bucket).toBe("test-bucket")
    expect(command.input.Delete?.Objects).toEqual([
      { Key: "a.txt" },
      { Key: "b.txt" },
    ])
    expect(logger.error).not.toHaveBeenCalled()
  })

  it("throws when the bulk delete response lists per-object errors", async () => {
    // S3 answers a bulk delete with HTTP 200 and the failures inside
    // the Errors list, e.g. when the key has no s3:DeleteObject access.
    mockS3Send.mockResolvedValue({
      Deleted: [{ Key: "ok.txt" }],
      Errors: [
        {
          Key: "denied.txt",
          Code: "AccessDenied",
          Message: "Access Denied.",
        },
      ],
    })
    const service = new S3FileService({ logger } as any, baseOptions)

    await expect(
      service.delete([{ fileKey: "ok.txt" }, { fileKey: "denied.txt" }] as any)
    ).rejects.toThrow("denied.txt (AccessDenied: Access Denied.)")

    expect(logger.error).toHaveBeenCalledTimes(1)
  })

  it("resolves a bulk delete whose only per-object errors are missing keys", async () => {
    mockS3Send.mockResolvedValue({
      Errors: [
        {
          Key: "gone.txt",
          Code: "NoSuchKey",
          Message: "The specified key does not exist.",
        },
      ],
    })
    const service = new S3FileService({ logger } as any, baseOptions)

    await expect(
      service.delete([{ fileKey: "gone.txt" }] as any)
    ).resolves.toBeUndefined()
  })

  it("rethrows a failed single delete request instead of swallowing it", async () => {
    const error = s3Error("Access Denied.", "AccessDenied", 403)
    mockS3Send.mockRejectedValueOnce(error)
    const service = new S3FileService({ logger } as any, baseOptions)

    await expect(
      service.delete({ fileKey: "uploads/file-1.txt" } as any)
    ).rejects.toThrow("Access Denied.")

    expect(logger.error).toHaveBeenCalledWith(error)
  })

  it("rethrows a failed bulk delete request instead of swallowing it", async () => {
    const error = s3Error("Request has expired.", "RequestTimeout", 400)
    mockS3Send.mockRejectedValueOnce(error)
    const service = new S3FileService({ logger } as any, baseOptions)

    await expect(service.delete([{ fileKey: "a.txt" }] as any)).rejects.toThrow(
      "Request has expired."
    )

    expect(logger.error).toHaveBeenCalledWith(error)
  })

  it("resolves a single delete when the file is already gone", async () => {
    const error = s3Error("The specified key does not exist.", "NoSuchKey", 404)
    mockS3Send.mockRejectedValueOnce(error)
    const service = new S3FileService({ logger } as any, baseOptions)

    await expect(
      service.delete({ fileKey: "uploads/gone.txt" } as any)
    ).resolves.toBeUndefined()

    expect(logger.error).not.toHaveBeenCalled()
  })
})
