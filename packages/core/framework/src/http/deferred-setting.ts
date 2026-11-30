/**
 * A middleware setting the build manifest recorded the presence of, but not
 * the value: a function or zod schema can't be serialized. The value is read
 * from the middleware file, which is imported on first use.
 *
 * A failed load is not remembered: the next call tries again.
 */
export class DeferredSetting<T> {
  #load: () => Promise<T>
  #value?: Promise<T>

  constructor(load: () => Promise<T>) {
    this.#load = load
  }

  static isDeferredSetting(value: unknown): value is DeferredSetting<unknown> {
    return value instanceof DeferredSetting
  }

  load(): Promise<T> {
    if (!this.#value) {
      const loading = this.#load()
      this.#value = loading
      loading.catch(() => {
        if (this.#value === loading) {
          this.#value = undefined
        }
      })
    }
    return this.#value
  }
}
