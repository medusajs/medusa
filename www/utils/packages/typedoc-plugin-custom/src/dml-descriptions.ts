import {
  Application,
  Comment,
  Context,
  Converter,
  DeclarationReflection,
} from "typedoc"
import ts from "typescript"
import KnowledgeBaseFactory from "docs-generator/knowledge-base"
import {
  camelToWords,
  getDmlProperties,
  isDmlEntity,
  isDmlRelation,
  snakeToWords,
} from "utils"

const knowledgeBase = new KnowledgeBaseFactory()

export function load(app: Application) {
  app.converter.on(Converter.EVENT_CREATE_DECLARATION, addDescriptions, 2)
}

/**
 * Describe the properties of a data model. TypeDoc already adds the
 * properties' TSDocs, so the knowledge base is only used for properties
 * that don't have a TSDoc summary.
 */
function addDescriptions(_context: Context, reflection: DeclarationReflection) {
  if (!isDmlEntity(reflection) || reflection.type?.type !== "reference") {
    return
  }

  getDmlProperties(reflection.type).forEach((property) => {
    const isRelation = isDmlRelation(property)
    const comment = property.comment || new Comment()

    if (!comment.summary.length) {
      comment.summary = [
        {
          kind: "text",
          text: getKnowledgeBaseSummary(reflection.name, property, isRelation),
        },
      ]
    }

    if (isRelation) {
      comment.modifierTags.add("@expandable")
    }

    property.comment = comment
  })
}

function getKnowledgeBaseSummary(
  dataModelName: string,
  property: DeclarationReflection,
  isRelation: boolean
): string {
  return knowledgeBase.tryToGetObjectPropertySummary({
    retrieveOptions: {
      str: property.name,
      kind: ts.SyntaxKind.PropertySignature,
      templateOptions: {
        parentName: camelToWords(dataModelName),
        rawParentName: dataModelName,
      },
    },
    propertyDetails: {
      isClassOrInterface: isRelation,
      isBoolean: property.type?.toString().includes("BooleanProperty") ?? false,
      classOrInterfaceName: isRelation
        ? snakeToWords(property.name)
        : undefined,
    },
  })
}
