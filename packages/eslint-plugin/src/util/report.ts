import type { TSESLint, TSESTree } from "@typescript-eslint/utils"

/**
 * Returns the location to report a whole-file problem at: the first token, or
 * the end of the file when it only has comments.
 *
 * `Program` starts at line 1 and includes leading comments, so reporting on it
 * places the problem before an `eslint-disable` comment that isn't on line 1,
 * and ESLint then ignores that comment.
 */
export const getFileReportLoc = (
  sourceCode: Readonly<TSESLint.SourceCode>
): TSESTree.SourceLocation => {
  const firstToken = sourceCode.ast.tokens[0]
  if (firstToken) {
    return firstToken.loc
  }

  const end = sourceCode.getLocFromIndex(sourceCode.text.length)
  return { start: end, end }
}
