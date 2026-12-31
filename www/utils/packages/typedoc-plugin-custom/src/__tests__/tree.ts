import { Comment, Reflection, ReflectionKind } from "typedoc"

type WithChildren = Reflection & { children?: Reflection[] }

/** The project's reflections as `Kind path`, such as `Function Cart.create`. */
export function getTree(reflection: Reflection, prefix = ""): string[] {
  return ((reflection as WithChildren).children || []).flatMap((child) => {
    const name = `${prefix}${child.name}`
    return [
      `${ReflectionKind.singularString(child.kind)} ${name}`,
      ...getTree(child, `${name}.`),
    ]
  })
}

export function getSummary(comment?: Comment): string {
  return Comment.combineDisplayParts(comment?.summary)
}

export function getTag(
  comment: Comment | undefined,
  tag: `@${string}`
): string | undefined {
  const found = comment?.getTag(tag)
  return found && Comment.combineDisplayParts(found.content)
}
