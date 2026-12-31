import type { ESLint } from "eslint"
import { createRequire } from "module"
import path from "path"
import { formatWithPrettier } from "utils"
import getMonorepoRoot from "../../utils/get-monorepo-root.js"

/**
 * A class used to apply formatting to files using ESLint and other formatting options.
 */
class Formatter {
  protected cwd: string
  protected eslint?: ESLint

  constructor() {
    this.cwd = getMonorepoRoot()
  }

  /**
   * Adds new lines before and after a comment if it's preceeded/followed immediately by a word (not by an empty line).
   *
   * @param {string} content - The content to format.
   * @returns {string} The returned formatted content.
   */
  normalizeCommentNewLine(content: string): string {
    return content
      .replaceAll(/(.)\n(\s*)\/\*\*/g, "$1\n\n$2/**")
      .replaceAll(/\*\/\s*(.)/g, "*/\n$1")
  }

  /**
   * Retrieves the ESLint instance used to format files. The monorepo's own ESLint
   * is used, since its configuration isn't compatible with this workspace's version.
   *
   * @returns {ESLint} The ESLint instance.
   */
  getESLint(): ESLint {
    if (!this.eslint) {
      const { ESLint: MonorepoESLint } = createRequire(
        path.join(this.cwd, "package.json")
      )("eslint") as typeof import("eslint")

      this.eslint = new MonorepoESLint({
        cwd: this.cwd,
        fix: true,
        ignore: false,
      })
    }

    return this.eslint
  }

  /**
   * Formats a string with ESLint.
   *
   * @param {string} content - The content to format.
   * @param {string} fileName - The path to the file that the content belongs to.
   * @returns {Promise<string>} The formatted content.
   */
  async formatStrWithEslint(
    content: string,
    fileName: string
  ): Promise<string> {
    const prettifiedContent = await formatWithPrettier(content, fileName)
    const [result] = await this.getESLint().lintText(prettifiedContent, {
      filePath: fileName,
    })

    return result?.output || prettifiedContent
  }

  /**
   * Applies all formatting types to a string.
   *
   * @param {string} content - The content to format.
   * @param {string} fileName - The path to the file that holds the content.
   * @returns {Promise<string>} The formatted content.
   */
  async formatStr(content: string, fileName: string): Promise<string> {
    const newContent = await this.formatStrWithEslint(content, fileName)

    let normalizedContent = this.normalizeCommentNewLine(newContent)

    if (normalizedContent !== newContent) {
      /**
       * Since adding the new lines after comments as done in {@link normalizeCommentNewLine} method may lead to linting errors,
       * we have to rerun the {@link formatStrWithEslint}. It's not possible to run {@link normalizeCommentNewLine} the first time
       * and provide the expected result.
       */
      normalizedContent = await this.formatStrWithEslint(
        normalizedContent,
        fileName
      )
    }

    return normalizedContent
  }

  /**
   * Adds comments of a source file to the top of the file's content. It should have additional extra line after the comment.
   * If the comment's length is 0, the `content` is returned as is.
   *
   * @param {string} comment - The comments of the source file.
   * @param {string} content - The source file's comments.
   * @returns {string} The full content with the comments.
   */
  addCommentsToSourceFile(comment: string, content: string): string {
    return comment.length ? `/**\n ${comment}*/\n\n${content}` : content
  }
}

export default Formatter
