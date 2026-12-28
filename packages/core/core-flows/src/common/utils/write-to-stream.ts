import { Writable } from "stream"

/**
 * Writes data to a stream and, under backpressure, waits for it to drain.
 * Rejects if the stream errors or closes before draining.
 */
export const writeToStream = async (writeStream: Writable, data: string) => {
  if (writeStream.write(data)) {
    return
  }

  await new Promise<void>((resolve, reject) => {
    const cleanup = () => {
      writeStream.off("drain", onDrain)
      writeStream.off("error", onError)
      writeStream.off("close", onClose)
    }
    const onDrain = () => {
      cleanup()
      resolve()
    }
    const onError = (error: Error) => {
      cleanup()
      reject(error)
    }
    const onClose = () => {
      cleanup()
      reject(
        writeStream.errored ??
          new Error("The stream was closed before the data was written")
      )
    }

    if (writeStream.destroyed) {
      return onClose()
    }

    writeStream.on("drain", onDrain)
    writeStream.on("error", onError)
    writeStream.on("close", onClose)
  })
}
