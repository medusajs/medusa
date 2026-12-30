export default class Examples {
  generateHookExample({
    hookName,
    workflowName,
    packageName,
    inputNames,
  }: {
    hookName: string
    workflowName: string
    packageName: string
    inputNames: string[]
  }): string {
    let str = `import { ${workflowName} } from "${packageName}"\n\n`

    str += `${workflowName}.hooks.${hookName}(\n\t(async ({`

    str += inputNames.map((name) => ` ${name}`).join(",")

    str += ` }, { container }) => {\n\t\t//TODO\n\t})\n)`

    return str
  }
}
