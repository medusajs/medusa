import chalk from "chalk"
import { readFileSync, writeFileSync } from "fs"
import { STATUS_CODES } from "http"
import { OpenAPIV3 } from "openapi-types"
import { basename, join } from "path"
import ts, { SyntaxKind } from "typescript"
import { capitalize, kebabToTitle } from "utils"
import { parse, stringify } from "yaml"
import { DEFAULT_OAS_RESPONSES, SUMMARY_PLACEHOLDER } from "../../constants.js"
import {
  OasEvent,
  OpenApiDocument,
  OpenApiOperation,
  OpenApiSchema,
} from "../../types/index.js"
import formatOas from "../../utils/format-oas.js"
import getCorrectZodTypeName from "../../utils/get-correct-zod-type-name.js"
import {
  getEventsOutputBasePath,
  getOasOutputBasePath,
} from "../../utils/get-output-base-paths.js"
import isZodObject from "../../utils/is-zod-object.js"
import parseOas, { ExistingOas } from "../../utils/parse-oas.js"
import OasExamplesGenerator from "../examples/oas.js"
import { GeneratorEvent } from "../helpers/generator-event-manager.js"
import OasSchemaHelper from "../helpers/oas-schema.js"
import SchemaFactory from "../helpers/schema-factory.js"
import { GeneratorOptions, GetDocBlockOptions } from "./default.js"
import FunctionKindGenerator, {
  FunctionNode,
  FunctionOrVariableNode,
  VariableNode,
} from "./function.js"
import { API_ROUTE_PARAM_REGEX } from "../../constants.js"
import QueryConfigHelper, {
  FieldRestrictions,
} from "../helpers/query-config.js"
import TypesHelper from "../helpers/types.js"
import {
  isLevelExceeded,
  maybeIncrementLevel,
} from "../../utils/level-utils.js"
import { MedusaEvent } from "types"

const RES_STATUS_REGEX = /^res[\s\S]*\.status\((\d+)\)/
// matches responses that only send a status code, such as `res.sendStatus(201)`
// or the deprecated `res.send(200)`. Express sends the status code's message
// as a plain text body in these cases.
const RES_SEND_STATUS_REGEX = /^res[\s\S]*\.(?:sendStatus|send)\((\d+)\)/

type SchemaDescriptionOptions = {
  symbol?: ts.Symbol
  node?: ts.Node
  nodeType?: ts.Type
  typeStr: string
  parentName?: string
  rawParentName?: string
}

export type OasArea = "admin" | "store"

type ParameterType = "query" | "path" | "header"

type AuthRequests = {
  exact?: string
  startsWith?: string
  requiresAuthentication: boolean
  allowedAuthTypes?: string[]
  httpMethods?: string[]
}

/**
 * OAS generator for API routes. It extends the {@link FunctionKindGenerator}
 * since API routes are functions.
 */
class OasKindGenerator extends FunctionKindGenerator {
  public name = "oas"
  protected allowedKinds: SyntaxKind[] = [ts.SyntaxKind.FunctionDeclaration]
  private MAX_LEVEL = 7
  readonly METHOD_NAMES = [
    "GET",
    "POST",
    "PUT",
    "PATCH",
    "DELETE",
    "OPTIONS",
    "HEAD",
    "TRACE",
    "CONNECT",
  ]
  readonly REQUEST_TYPE_NAMES = [
    "MedusaRequest",
    "RequestWithContext",
    "AuthenticatedMedusaRequest",
    "MedusaStoreRequest",
    "StoreRequestWithContext",
    "StoreVariantListRequest",
  ]
  readonly REQUEST_CHECK_QUERY_ARGS = [
    "RequestWithContext",
    "StoreVariantListRequest",
  ]
  // as it's not always possible to detect authenticated request
  // use this to override the default detection logic.
  readonly AUTH_REQUESTS: AuthRequests[] = [
    {
      exact: "store/orders",
      requiresAuthentication: true,
    },
    {
      startsWith: "store/customers",
      requiresAuthentication: true,
    },
    {
      exact: "store/orders/[id]/transfer/request",
      requiresAuthentication: true,
    },
    {
      exact: "store/orders/[id]/transfer/cancel",
      requiresAuthentication: true,
    },
    {
      exact: "admin/invites/accept",
      httpMethods: ["post"],
      requiresAuthentication: true,
      allowedAuthTypes: ["cookie_auth", "jwt_token"],
    },
    {
      startsWith: "admin/invites",
      requiresAuthentication: true,
    },
    {
      startsWith: "admin/users",
      requiresAuthentication: true,
      allowedAuthTypes: ["cookie_auth", "jwt_token"],
    },
    {
      exact: "store/gift-cards/[idOrCode]/redeem",
      requiresAuthentication: true,
    },
    {
      startsWith: "store/store-credit-accounts",
      requiresAuthentication: true,
    },
    {
      exact: "store/carts/[id]/customer",
      requiresAuthentication: true,
    },
  ]
  readonly RESPONSE_TYPE_NAMES = ["MedusaResponse"]
  readonly LOCALIZED_ROUTES = ["store/"]

  /**
   * This map collects tags of all the generated OAS, then, once the generation process finishes,
   * it checks if it should be added to the base OAS document of the associated area.
   */
  private tags: Map<OasArea, Set<string>>
  /**
   * The path to the directory holding the base YAML files.
   */
  protected baseOutputPath: string
  protected oasExamplesGenerator: OasExamplesGenerator
  protected oasSchemaHelper: OasSchemaHelper
  protected schemaFactory: SchemaFactory
  protected typesHelper: TypesHelper
  protected queryConfigHelper: QueryConfigHelper
  protected events: MedusaEvent[] = []

  constructor(options: GeneratorOptions) {
    super(options)

    this.oasExamplesGenerator = new OasExamplesGenerator()
    this.baseOutputPath = getOasOutputBasePath()

    this.tags = new Map()
    this.oasSchemaHelper = new OasSchemaHelper()
    this.schemaFactory = new SchemaFactory({ checker: this.checker })
    this.typesHelper = new TypesHelper({
      checker: this.checker,
    })
    this.queryConfigHelper = new QueryConfigHelper()
    this.init()

    this.generatorEventManager.listen(
      GeneratorEvent.FINISHED_GENERATE_EVENT,
      this.afterGenerate.bind(this)
    )
  }

  /**
   * Check whether the generator can be used for the specified node. The node must be a function that has
   * two parameters of types in {@link REQUEST_TYPE_NAMES} and {@link RESPONSE_TYPE_NAMES}
   *
   * @param node - The node to check.
   * @returns Whether the generator can be used for the specified node.
   */
  isAllowed(node: ts.Node): node is FunctionOrVariableNode {
    const isFunction =
      this.allowedKinds.includes(node.kind) ||
      (ts.isVariableStatement(node) && this.isFunctionVariable(node))

    if (!isFunction) {
      return false
    }

    const functionNode = ts.isFunctionDeclaration(node)
      ? node
      : this.extractFunctionNode(node as VariableNode)
    const functionName = this.getFunctionName(node as FunctionOrVariableNode)

    if (
      !functionNode ||
      !this.METHOD_NAMES.includes(functionName) ||
      functionNode.parameters.length !== 2
    ) {
      return false
    }

    if (this.isIgnored(functionNode)) {
      return false
    }

    const hasCorrectRequestType =
      this.getRequestTypeReferenceNode(functionNode.parameters[0].type) !==
      undefined
    const hasCorrectResponseType = this.RESPONSE_TYPE_NAMES.some((name) =>
      functionNode.parameters[1].type?.getText().startsWith(name)
    )

    return hasCorrectRequestType && hasCorrectResponseType
  }

  /**
   * Resolve the request's type reference node from a function's first parameter type.
   * This supports a direct type reference, such as `MedusaRequest<T>`, a union of request
   * types, such as `MedusaRequest<T> | AuthenticatedMedusaRequest<T>`, and an intersection
   * with additional request properties, such as `MedusaStoreRequest<T> & ConfiguredStoreSearch`.
   * In both composite cases, the first member matching {@link REQUEST_TYPE_NAMES} is returned,
   * as union members share the same type arguments and intersection members are mixins.
   *
   * @param typeNode - The first parameter's type node.
   * @returns The matching request type reference node, if any.
   */
  getRequestTypeReferenceNode(
    typeNode: ts.TypeNode | undefined
  ): ts.TypeReferenceNode | undefined {
    if (!typeNode) {
      return undefined
    }

    const candidateNodes: ts.TypeNode[] =
      ts.isUnionTypeNode(typeNode) || ts.isIntersectionTypeNode(typeNode)
        ? [...typeNode.types]
        : [typeNode]

    return candidateNodes.find(
      (candidate): candidate is ts.TypeReferenceNode =>
        ts.isTypeReferenceNode(candidate) &&
        this.REQUEST_TYPE_NAMES.some((name) =>
          candidate.typeName.getText().startsWith(name)
        )
    )
  }

  /**
   * Check whether the node can be documented.
   *
   * @param node - The node to check.
   * @returns Whether the node can be documented.
   */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  canDocumentNode(node: ts.Node): boolean {
    // unlike other generators, this one
    // can update existing OAS, so we just return
    // true
    return true
  }

  /**
   * Try to retrieve the OAS previously generated for the function. If the OAS is retrieved, the
   * OAS is updated rather than created.
   *
   * @param node - The node to retrieve its existing OAS.
   * @returns The node's existing OAS, if available.
   */
  getExistingOas(node: FunctionOrVariableNode): ExistingOas | undefined {
    // read the file holding the OAS, if it's available.
    const fileContent = ts.sys.readFile(this.getAssociatedFileName(node))

    if (!fileContent) {
      // the file doesn't exist, meaning there's no existing OAS.
      return
    }

    return parseOas(fileContent)
  }

  /**
   * Retrieves the docblock of the node. If the node has existing OAS, the OAS is updated and returned. Otherwise,
   * the OAS is generated.
   *
   * @param node - The node to get its OAS.
   * @param options - The options to get the OAS.
   * @returns The OAS as a string that can be used as a comment in a TypeScript file.
   */
  async getDocBlock(
    node: ts.Node | FunctionOrVariableNode,
    options?: GetDocBlockOptions
  ): Promise<string> {
    if (!this.isAllowed(node)) {
      return await super.getDocBlock(node, options)
    }
    this.readEventsJson()

    const actualNode = ts.isVariableStatement(node)
      ? this.extractFunctionNode(node)
      : node

    if (!actualNode) {
      return await super.getDocBlock(node, options)
    }
    const methodName = this.getHTTPMethodName(node)

    const existingOas = this.getExistingOas(node)

    if (existingOas?.oas) {
      return this.updateExistingOas({
        node: actualNode,
        methodName,
        oasOptions: existingOas,
      })
    }

    return this.getNewOasDocBlock({
      node: actualNode,
      methodName,
    })
  }

  /**
   * Generate OAS of a node.
   *
   * @param param0 - The node's details.
   * @returns The OAS comment.
   */
  getNewOasDocBlock({
    node,
    methodName,
  }: {
    /**
     * The node to generate its OAS.
     */
    node: FunctionNode
    /**
     * The lowercase name of the method. For example, `get`.
     */
    methodName: string
  }): string {
    // collect necessary variables
    const { oasPath, normalized: normalizedOasPath } = this.getOasPath(node)
    const splitOasPath = oasPath.split("/")
    const oasPrefix = this.getOasPrefix(methodName, normalizedOasPath)
    const {
      isAdminAuthenticated,
      isStoreAuthenticated,
      isAuthenticated,
      allowedAuthTypes,
    } = this.getAuthenticationDetails(node, oasPath, methodName)
    const tagName = this.getTagName(splitOasPath)
    const { summary, description } =
      this.knowledgeBaseFactory.tryToGetOasMethodSummaryAndDescription({
        oasPath,
        httpMethod: methodName,
        tag: tagName || "",
      })

    // construct oas
    const oas: OpenApiOperation = {
      operationId: this.getOperationId({
        methodName,
        splitOasPath,
      }),
      summary,
      description,
      "x-authenticated": isAuthenticated,
      parameters: this.getPathParameters({ oasPath, tagName }),
      security: [],
    }

    // get header params
    const headerParams = this.getHeaderParameters(oasPath)
    oas.parameters?.push(...headerParams)

    // retreive query and request parameters
    const { queryParameters, requestSchema } = this.getRequestParameters({
      node,
      tagName,
      methodName,
      oasPath,
    })

    oas.parameters?.push(...queryParameters)
    if (!this.oasSchemaHelper.isSchemaEmpty(requestSchema)) {
      oas.requestBody = {
        content: {
          "application/json": {
            schema:
              this.oasSchemaHelper.namedSchemaToReference(requestSchema!) ||
              this.oasSchemaHelper.schemaChildrenToRefs(requestSchema!),
          },
        },
      }
    }

    // retrieve response schema
    const responseSchema = this.getResponseSchema({
      node,
      tagName,
    })

    const curlExample = this.oasExamplesGenerator.generateCurlExample({
      method: methodName,
      path: normalizedOasPath,
      isAdminAuthenticated,
      isStoreAuthenticated,
      requestSchema,
    })
    const jsSdkExample = this.oasExamplesGenerator.generateJsSdkExanmple({
      method: methodName,
      path: normalizedOasPath,
    })

    // retrieve code examples
    oas["x-codeSamples"] = []

    if (jsSdkExample) {
      oas["x-codeSamples"].push({
        ...OasExamplesGenerator.JSCLIENT_CODESAMPLE_DATA,
        source: jsSdkExample,
      })
    }

    if (curlExample) {
      oas["x-codeSamples"].push({
        ...OasExamplesGenerator.CURL_CODESAMPLE_DATA,
        source: curlExample,
      })
    }

    // add security details if applicable
    oas.security = this.getSecurity({
      isAdminAuthenticated,
      isAuthenticated,
      auth_types: allowedAuthTypes,
    })

    if (tagName) {
      oas.tags = [tagName]
    }

    // detect returned response status and content
    const { status: responseStatus, content: responseContent } =
      this.getResponseDetails(node)

    // add responses
    oas.responses = {
      [responseStatus]: this.createSuccessResponse({
        schema: responseSchema,
        content: responseContent,
      }),
      ...DEFAULT_OAS_RESPONSES,
    }

    // push new tag to the tags property
    if (tagName) {
      const areaTags = this.tags.get(splitOasPath[0] as OasArea)
      areaTags?.add(tagName)
    }

    // get associated workflow
    oas["x-workflow"] = this.getAssociatedWorkflow(node)

    if (oas["x-workflow"]) {
      // get associated events
      oas["x-events"] = this.getOasEvents(oas["x-workflow"])
    }

    // get the fields and relations restrictions of the route's query config
    const fieldRestrictions = this.getFieldRestrictions({
      node,
      oasPath,
      methodName,
    })

    oas["x-allowed"] = fieldRestrictions?.allowed
    oas["x-disallowed"] = fieldRestrictions?.disallowed

    // check deprecation and version in tags
    const { deprecatedTag, sinceTag, featureFlagTag } =
      this.getInformationFromTags(node)

    if (deprecatedTag) {
      oas.deprecated = true
      oas["x-deprecated_message"] = deprecatedTag.comment
        ? (deprecatedTag.comment as string)
        : undefined
    }

    if (sinceTag) {
      oas["x-since"] = sinceTag.comment
        ? (sinceTag.comment as string)
        : undefined
    }

    if (featureFlagTag) {
      oas["x-featureFlag"] = featureFlagTag.comment
        ? (featureFlagTag.comment as string)
        : undefined
    }

    return formatOas(oas, oasPrefix)
  }

  /**
   * Update an existing OAS operation.
   *
   * @param param0 - The OAS's details.
   * @returns The updated OAS
   */
  updateExistingOas({
    node,
    methodName,
    oasOptions: { oas, oasPrefix },
  }: {
    /**
     * The node that the OAS is associated with.
     */
    node: FunctionNode
    /**
     * The lower case method name of the operation.
     */
    methodName: string
    /**
     * The existing OAS's details.
     */
    oasOptions: ExistingOas
  }): string {
    // collect necessary variables
    const { oasPath, normalized: normalizedOasPath } = this.getOasPath(node)
    const splitOasPath = oasPath.split("/")
    const tagName = this.getTagName(splitOasPath)

    // update tag name
    oas.tags = tagName ? [tagName] : []

    // check if the prefix line should be updated.
    const updatedOasPrefix = this.getOasPrefix(methodName, normalizedOasPath)
    if (updatedOasPrefix !== oasPrefix) {
      oasPrefix = updatedOasPrefix
    }

    // check if operation ID should be updated
    const updatedOperationId = this.getOperationId({
      methodName,
      splitOasPath,
    })

    if (updatedOperationId !== oas.operationId) {
      oas.operationId = updatedOperationId
    }

    // update summary and description either if they're empty or default summary
    const shouldUpdateSummary =
      !oas.summary || oas.summary === SUMMARY_PLACEHOLDER
    const shouldUpdateDescription =
      !oas.description || oas.description === SUMMARY_PLACEHOLDER
    if (shouldUpdateSummary || shouldUpdateDescription) {
      const { summary, description } =
        this.knowledgeBaseFactory.tryToGetOasMethodSummaryAndDescription({
          oasPath,
          httpMethod: methodName,
          tag: tagName || "",
        })

      if (shouldUpdateSummary) {
        oas.summary = summary
      }

      if (shouldUpdateDescription) {
        oas.description = description
      }
    }

    // check if authentication details (including security) should be updated
    const {
      isAdminAuthenticated,
      isStoreAuthenticated,
      isAuthenticated,
      allowedAuthTypes,
    } = this.getAuthenticationDetails(node, oasPath, methodName)

    oas["x-authenticated"] = isAuthenticated
    oas.security = this.getSecurity({
      isAdminAuthenticated,
      isAuthenticated,
      auth_types: allowedAuthTypes,
    })

    let parametersUpdated = false

    // update path parameters
    const newPathParameters = this.getPathParameters({ oasPath, tagName })

    // get header params
    const headerParams = this.getHeaderParameters(oasPath)
    newPathParameters.push(...headerParams)

    let updateParameterResult = this.updateParameters({
      oldParameters: oas.parameters as OpenAPIV3.ParameterObject[],
      newParameters: newPathParameters,
      types: ["path", "header"],
    })

    oas.parameters = updateParameterResult.parameters
    parametersUpdated = updateParameterResult.wasUpdated

    // retrieve updated query and request schemas
    const { queryParameters, requestSchema } = this.getRequestParameters({
      node,
      tagName,
      methodName,
      oasPath,
      forUpdate: true,
    })

    // update query parameters
    updateParameterResult = this.updateParameters({
      oldParameters: oas.parameters as OpenAPIV3.ParameterObject[],
      newParameters: queryParameters,
      types: ["query"],
    })

    oas.parameters = updateParameterResult.parameters
    parametersUpdated = updateParameterResult.wasUpdated || parametersUpdated

    if (!oas.parameters.length) {
      oas.parameters = undefined
    }

    // update request schema
    const existingRequestBodySchema = (
      oas.requestBody as OpenAPIV3.RequestBodyObject
    )?.content?.["application/json"]?.schema as OpenApiSchema
    const updatedRequestSchema = this.updateSchema({
      oldSchema: existingRequestBodySchema,
      newSchema: requestSchema,
    })

    parametersUpdated = updatedRequestSchema?.wasUpdated || parametersUpdated

    if (this.oasSchemaHelper.isSchemaEmpty(updatedRequestSchema?.schema)) {
      // if there's no request schema, remove it from the OAS
      delete oas.requestBody
    } else {
      // update the schema
      oas.requestBody = {
        content: {
          "application/json": {
            schema:
              this.oasSchemaHelper.namedSchemaToReference(
                updatedRequestSchema!.schema!
              ) ||
              this.oasSchemaHelper.schemaChildrenToRefs(
                updatedRequestSchema!.schema!
              ),
          },
        },
      }
    }

    // update response schema and status
    const { status: newStatus, content: newResponseContent } =
      this.getResponseDetails(node)
    const newResponseSchema = this.getResponseSchema({
      node,
      tagName,
      forUpdate: true,
    })
    let updatedResponseSchema: OpenApiSchema | undefined

    if (!oas.responses && (newResponseSchema || newResponseContent)) {
      // add response schema
      oas.responses = {
        [newStatus]: this.createSuccessResponse({
          schema: newResponseSchema,
          content: newResponseContent,
        }),
        ...DEFAULT_OAS_RESPONSES,
      }
      updatedResponseSchema = newResponseSchema
    } else if (oas.responses && !newResponseSchema) {
      // the route doesn't send a JSON body, so only the generated content,
      // if any, is kept. Manually added content types are kept as-is.
      if (newResponseContent || !this.hasResponseType(node, oas)) {
        // remove response schema by only keeping the default responses
        oas.responses = {
          ...DEFAULT_OAS_RESPONSES,
          [newStatus]: this.createSuccessResponse({
            content: newResponseContent,
          }),
        }
      }
    } else {
      // check if response status should be changed
      const oldResponseStatus = Object.keys(oas.responses!).find(
        (status) => !Object.keys(DEFAULT_OAS_RESPONSES).includes(status)
      )
      const oldResponseSchema = oldResponseStatus
        ? ((oas.responses![oldResponseStatus] as OpenAPIV3.ResponseObject)
            .content?.["application/json"]?.schema as OpenApiSchema)
        : undefined

      updatedResponseSchema = this.updateSchema({
        oldSchema: oldResponseSchema,
        newSchema: newResponseSchema,
      })?.schema

      if (oldResponseStatus && oldResponseSchema !== newStatus) {
        // delete the old response schema if its status is different
        delete oas.responses![oldResponseStatus]
      }

      if (updatedResponseSchema && Object.keys(updatedResponseSchema).length) {
        // update the response schema
        oas.responses![newStatus] = this.createSuccessResponse({
          schema: updatedResponseSchema,
        })
      } else if (oldResponseStatus) {
        // delete the old response schema
        delete oas.responses![oldResponseStatus]
      }
    }

    // check if cURL example should be updated.
    const oldCurlExampleIndex = oas["x-codeSamples"]
      ? oas["x-codeSamples"].findIndex(
          (example) =>
            example.label === OasExamplesGenerator.CURL_CODESAMPLE_DATA.label
        )
      : -1

    if (oldCurlExampleIndex === -1) {
      // only generate example if it doesn't already exist
      const newCurlExample = this.oasExamplesGenerator.generateCurlExample({
        method: methodName,
        path: normalizedOasPath,
        isAdminAuthenticated,
        isStoreAuthenticated,
        requestSchema,
      })
      oas["x-codeSamples"] = [
        ...(oas["x-codeSamples"] || []),
        {
          ...OasExamplesGenerator.CURL_CODESAMPLE_DATA,
          source: newCurlExample,
        },
      ]
    } else if (parametersUpdated) {
      // show a warning if the request parameters have changed
      console.warn(
        chalk.yellow(
          `[WARNING] The request parameters of ${methodName} ${oasPath} have changed. Please update the cURL example.`
        )
      )
    }

    // generate JS SDK example
    const oldJsSdkExampleIndex = oas["x-codeSamples"]
      ? oas["x-codeSamples"].findIndex(
          (example) =>
            example.label ===
            OasExamplesGenerator.JSCLIENT_CODESAMPLE_DATA.label
        )
      : -1
    const jsSdkExample = this.oasExamplesGenerator.generateJsSdkExanmple({
      method: methodName,
      path: normalizedOasPath,
    })
    if (jsSdkExample) {
      if (oldJsSdkExampleIndex === -1) {
        oas["x-codeSamples"] = [
          ...(oas["x-codeSamples"] || []),
          {
            ...OasExamplesGenerator.JSCLIENT_CODESAMPLE_DATA,
            source: jsSdkExample,
          },
        ]
      } else {
        oas["x-codeSamples"]![oldJsSdkExampleIndex] = {
          ...OasExamplesGenerator.JSCLIENT_CODESAMPLE_DATA,
          source: jsSdkExample,
        }
      }
    } else if (oldJsSdkExampleIndex !== -1) {
      // output a warning that maybe the JS SDK should be updated
      console.warn(
        chalk.yellow(
          `[WARNING] The JS SDK example of ${methodName} ${oasPath} is missing from generated route examples. Consider updating it.`
        )
      )
    }

    // sort the code samples to show JS SDK first
    oas["x-codeSamples"] = oas["x-codeSamples"]?.sort((a) => {
      return a.label === OasExamplesGenerator.JSCLIENT_CODESAMPLE_DATA.label
        ? -1
        : 1
    })

    // push new tags to the tags property
    if (tagName) {
      const areaTags = this.tags.get(splitOasPath[0] as OasArea)
      areaTags?.add(tagName)
    }

    // get associated workflow
    oas["x-workflow"] = this.getAssociatedWorkflow(node)

    if (oas["x-workflow"]) {
      // get associated events
      oas["x-events"] = this.getOasEvents(oas["x-workflow"])
    }

    // update the fields and relations restrictions of the route's query config
    const fieldRestrictions = this.getFieldRestrictions({
      node,
      oasPath,
      methodName,
    })

    if (fieldRestrictions?.allowed) {
      oas["x-allowed"] = fieldRestrictions.allowed
    } else {
      delete oas["x-allowed"]
    }

    if (fieldRestrictions?.disallowed) {
      oas["x-disallowed"] = fieldRestrictions.disallowed
    } else {
      delete oas["x-disallowed"]
    }

    // check deprecation and version in tags
    const { deprecatedTag, sinceTag, featureFlagTag } =
      this.getInformationFromTags(node)

    if (deprecatedTag) {
      oas.deprecated = true
      oas["x-deprecated_message"] = deprecatedTag.comment
        ? (deprecatedTag.comment as string)
        : undefined
    } else {
      delete oas.deprecated
      delete oas["x-deprecated_message"]
    }

    if (sinceTag) {
      oas["x-since"] = sinceTag.comment
        ? (sinceTag.comment as string)
        : undefined
    } else {
      delete oas["x-since"]
    }

    if (featureFlagTag) {
      oas["x-featureFlag"] = featureFlagTag.comment
        ? (featureFlagTag.comment as string)
        : undefined
    } else {
      delete oas["x-featureFlag"]
    }

    return formatOas(oas, oasPrefix)
  }

  /**
   * Get the API route's path details.
   *
   * @param node - The node to retrieve its path details.
   * @returns The path details.
   */
  getOasPath(node: FunctionOrVariableNode): {
    /**
     * The path, generally left as-is, which helps detecting path parameters.
     */
    oasPath: string
    /**
     * The normalized path which adds a backslash at the beginning of the
     * oasPath and replaces path parameters of pattern `[paramName]` with
     * `{paramName}`. This can be used in the prefix line of the OAS.
     */
    normalized: string
  } {
    const filePath = node.getSourceFile().fileName
    const oasPath = filePath
      .substring(filePath.indexOf("/api/"))
      .replace(/^\/api\//, "")
      .replace(`/${basename(filePath)}`, "")
    const normalizedOasPath = `/${oasPath.replaceAll(
      API_ROUTE_PARAM_REGEX,
      `{$1}`
    )}`

    return {
      oasPath,
      normalized: normalizedOasPath,
    }
  }

  /**
   * Get the function's name, which is used to retrieve the HTTP method.
   *
   * @param node - The node to retrieve its function name.
   * @returns the name of the function.
   */
  getFunctionName(node: FunctionOrVariableNode): string {
    if (ts.isFunctionDeclaration(node)) {
      return node.name?.getText() || ""
    }

    return (
      (
        node as ts.VariableStatement
      ).declarationList?.declarations[0].name.getText() || ""
    )
  }

  /**
   * Retrieve the HTTP method of a node.
   *
   * @param node - The node to retrieve its HTTP method.
   * @returns The lowercase HTTP method name.
   */
  getHTTPMethodName(node: FunctionOrVariableNode): string {
    return this.getFunctionName(node).toLowerCase()
  }

  /**
   * Retrieve the OAS prefix line that's added before the YAML schema.
   *
   * @param methodName - The HTTP method name.
   * @param oasPath - The API route's path
   * @returns The OAS prefix line.
   */
  getOasPrefix(methodName: string, oasPath: string): string {
    return `@oas [${methodName}] ${oasPath}`
  }

  /**
   * Retrieve the tag name from the split OAS path.
   *
   * @param splitOasPath - The split OAS path.
   * @returns The tag name if available.
   */
  getTagName(splitOasPath: string[]): string | undefined {
    return splitOasPath.length >= 2 ? kebabToTitle(splitOasPath[1]) : undefined
  }

  /**
   * Retrieve the authentication details of a node.
   *
   * @param node - The node to retrieve its authentication details.
   * @param oasPath - The OAS path of the node.
   * @returns The authentication details.
   */
  getAuthenticationDetails(
    node: FunctionNode,
    oasPath: string,
    httpMethod: string
  ): {
    /**
     * Whether the OAS operation requires admin authentication.
     */
    isAdminAuthenticated: boolean
    /**
     * Whether the OAS operation requires customer authentication.
     */
    isStoreAuthenticated: boolean
    /**
     * Whether the OAS operation requires authentication in genral.
     */
    isAuthenticated: boolean
    /**
     * Override the default security requirements.
     */
    allowedAuthTypes?: string[]
  } {
    const isAuthenticationDisabled = node
      .getSourceFile()
      .statements.some((statement) =>
        statement.getText().includes("AUTHENTICATE = false")
      )
    const hasAuthenticationOverride = this.AUTH_REQUESTS.find((authRequest) => {
      const pathMatch =
        authRequest.exact === oasPath ||
        (authRequest.startsWith && oasPath.startsWith(authRequest.startsWith))
      const httpMethodMatch =
        !authRequest.httpMethods || authRequest.httpMethods.includes(httpMethod)
      return pathMatch && httpMethodMatch
    })
    const isAuthRequired =
      hasAuthenticationOverride?.requiresAuthentication === true
    const isAdminAuthenticated =
      (!isAuthenticationDisabled || isAuthRequired) &&
      oasPath.startsWith("admin")
    const isStoreAuthenticated = isAuthRequired
      ? oasPath.startsWith("store")
      : !isAuthenticationDisabled &&
        isAuthRequired &&
        oasPath.startsWith("store")
    const isAuthenticated =
      isAdminAuthenticated || isStoreAuthenticated || isAuthRequired

    return {
      isAdminAuthenticated,
      isStoreAuthenticated,
      isAuthenticated,
      allowedAuthTypes: hasAuthenticationOverride?.allowedAuthTypes,
    }
  }

  /**
   * Retrieve the OAS operation's ID.
   *
   * @param param0 - The OAS operation's details.
   * @returns The operation's ID.
   */
  getOperationId({
    methodName,
    splitOasPath,
  }: {
    /**
     * The HTTP method's name.
     */
    methodName: string
    /**
     * The split OAS path.
     */
    splitOasPath: string[]
  }): string {
    let str = capitalize(methodName)
    splitOasPath.slice(1).forEach((item) => {
      if (API_ROUTE_PARAM_REGEX.test(item)) {
        item = item.replace(API_ROUTE_PARAM_REGEX, "$1")
      }

      str += item
        .split("-")
        .map((subitem) => capitalize(subitem))
        .join("")
    })

    return str
  }

  /**
   * Retrieve the security details of an OAS operation.
   *
   * @param param0 - The authentication details.
   * @returns The security details.
   */
  getSecurity({
    isAdminAuthenticated,
    isAuthenticated,
    auth_types,
  }: {
    /**
     * Whether the operation requires admin authentication.
     */
    isAdminAuthenticated: boolean
    /**
     * Whether the operation requires general authentication.
     */
    isAuthenticated: boolean
    /**
     * Override the default security requirements.
     */
    auth_types?: string[]
  }): OpenAPIV3.SecurityRequirementObject[] | undefined {
    const security: OpenAPIV3.SecurityRequirementObject[] = []
    const allowed_auth_types =
      auth_types ||
      [
        "cookie_auth",
        "jwt_token",
        isAdminAuthenticated ? "api_token" : undefined,
      ].filter(Boolean)
    if (isAdminAuthenticated && allowed_auth_types.includes("api_token")) {
      security.push({
        api_token: [],
      })
    }
    if (isAuthenticated) {
      if (allowed_auth_types.includes("cookie_auth")) {
        security.push({
          cookie_auth: [],
        })
      }
      if (allowed_auth_types.includes("jwt_token")) {
        security.push({
          jwt_token: [],
        })
      }
    }

    return security.length ? security : undefined
  }

  /**
   * Format a schema as a parameter object. Can be used for path or query parameters.
   *
   * @param param0 - The operation's details.
   * @returns The parameter object.
   */
  getParameterObject({
    type,
    name,
    description,
    required,
    schema,
  }: {
    /**
     * The parameter type.
     */
    type: ParameterType
    /**
     * The name of the parameter.
     */
    name: string
    /**
     * Whether the parameter is required.
     */
    required: boolean
    /**
     * The parameter's description.
     */
    description?: string
    /**
     * The parameter's schema.
     */
    schema: OpenApiSchema
  }): OpenAPIV3.ParameterObject {
    return {
      name: name,
      in: type,
      description: description,
      required: required,
      schema: schema,
    }
  }

  /**
   * Retrieve the path parameters.
   *
   * @param param0 - The OAS operation's details.
   * @returns The list of path parameters.
   */
  getPathParameters({
    oasPath,
    tagName,
  }: {
    /**
     * The OAS path.
     */
    oasPath: string
    /**
     * The tag name.
     */
    tagName?: string
  }): OpenAPIV3.ParameterObject[] {
    // reset regex manually
    API_ROUTE_PARAM_REGEX.lastIndex = 0
    let pathParameters: string[] | undefined
    const parameters: OpenAPIV3.ParameterObject[] = []
    while (
      (pathParameters = API_ROUTE_PARAM_REGEX.exec(oasPath)?.slice(1)) !==
      undefined
    ) {
      if (pathParameters.length) {
        pathParameters.forEach((parameter) =>
          parameters.push(
            this.getParameterObject({
              type: "path",
              name: parameter,
              description: this.getSchemaDescription({
                typeStr: parameter,
                parentName: tagName,
              }),
              required: true,
              schema: {
                type: "string",
              },
            })
          )
        )
      }
    }

    return parameters
  }

  /**
   * Retrieve the request query parameters and body schema.
   *
   * @param param0 - The operation's details.
   * @returns The request query parameters and body schema.
   */
  getRequestParameters({
    node,
    tagName,
    methodName,
    oasPath,
    forUpdate = false,
  }: {
    /**
     * The node to retrieve its request parameters.
     */
    node: FunctionNode
    /**
     * The HTTP method name of the function.
     */
    methodName: string
    /**
     * The tag's name.
     */
    tagName?: string
    /**
     * The OAS path.
     */
    oasPath: string
    /**
     * Whether the request parameters are retrieved for update purposes only.
     */
    forUpdate?: boolean
  }): {
    /**
     * The query parameters.
     */
    queryParameters: OpenAPIV3.ParameterObject[]
    /**
     * The request schema.
     */
    requestSchema?: OpenApiSchema
  } {
    const queryParameters: OpenAPIV3.ParameterObject[] = []
    let requestSchema: OpenApiSchema | undefined
    const isLocalizedRoute = this.LOCALIZED_ROUTES.some((route) =>
      oasPath.startsWith(route)
    )

    if (isLocalizedRoute) {
      queryParameters.push(
        this.getParameterObject({
          type: "query",
          name: "locale",
          description:
            "The locale in BCP 47 format to retrieve localized content.",
          required: false,
          schema: {
            type: "string",
            example: "en-US",
            externalDocs: {
              url: "https://docs.medusajs.com/resources/commerce-modules/translation/storefront",
              description:
                "Learn more in the Serve Translations in Storefront guide.",
            },
          },
        })
      )
    }

    const requestTypeReferenceNode = this.getRequestTypeReferenceNode(
      node.parameters[0].type
    )

    if (!requestTypeReferenceNode) {
      return {
        queryParameters,
        requestSchema,
      }
    }

    const requestType = this.checker.getTypeFromTypeNode(
      requestTypeReferenceNode
    ) as ts.TypeReference

    const requestTypeArguments =
      requestType.typeArguments || requestType.aliasTypeArguments
    const shouldCheckTypeArgumentForQuery =
      this.REQUEST_CHECK_QUERY_ARGS.includes(
        requestTypeReferenceNode.typeName.getText()
      )

    if (
      !requestTypeArguments ||
      (requestTypeArguments.length < 2 && !shouldCheckTypeArgumentForQuery)
    ) {
      return {
        queryParameters,
        requestSchema,
      }
    }

    const checkQueryIndex = requestTypeArguments.length >= 2 ? 1 : 0
    // Not all routes support a second type argument yet,
    // so the query param may be passed in the first type argument
    const hasQueryParams =
      requestTypeArguments[checkQueryIndex].getProperties().length > 0
    // Not all routes support a second type argument yet,
    // so we have to support routes that pass the query parameters type
    // in the first type argument
    const isQuery = methodName === "get"

    const zodObjectRequestBodyTypeName = getCorrectZodTypeName({
      typeReferenceNode: requestTypeReferenceNode,
      itemType: requestTypeArguments[0],
    })
    const zodObjectQueryTypeName = getCorrectZodTypeName({
      typeReferenceNode: requestTypeReferenceNode,
      itemType: requestTypeArguments[checkQueryIndex],
    })

    const requestBodyParameterSchema = this.typeToSchema({
      itemType: requestTypeArguments[0],
      descriptionOptions: {
        parentName: tagName,
        rawParentName: this.checker.typeToString(requestTypeArguments[0]),
      },
      zodObjectTypeName: zodObjectRequestBodyTypeName,
      context: isQuery ? "query" : "request",
      saveSchema: !forUpdate,
    })
    const queryParameterSchema = hasQueryParams
      ? this.typeToSchema({
          itemType: requestTypeArguments[checkQueryIndex],
          descriptionOptions: {
            parentName: tagName,
            rawParentName: this.checker.typeToString(
              requestTypeArguments[checkQueryIndex]
            ),
          },
          zodObjectTypeName: zodObjectQueryTypeName,
          context: "query",
          saveSchema: !forUpdate,
        })
      : requestBodyParameterSchema

    // If function is a GET function, add the type parameter to the
    // query parameters instead of request parameters.
    if (
      (isQuery || hasQueryParams) &&
      queryParameterSchema.type === "object" &&
      queryParameterSchema.properties
    ) {
      Object.entries(queryParameterSchema.properties).forEach(
        ([key, propertySchema]) => {
          if ("$ref" in propertySchema) {
            return
          }

          // check if parameter is already added
          const isAdded = queryParameters.some((param) => param.name === key)

          if (isAdded) {
            return
          }

          queryParameters.push(
            this.getParameterObject({
              name: key,
              type: "query",
              description: propertySchema.description,
              required: queryParameterSchema.required?.includes(key) || false,
              schema: propertySchema,
            })
          )
        }
      )
    }

    if (methodName !== "get") {
      requestSchema = requestBodyParameterSchema
    }

    return {
      queryParameters,
      requestSchema,
    }
  }

  /**
   * Retrieve the header parameters of the OAS route.
   *
   * @param oasPath - The OAS path.
   * @returns The header parameters of the route.
   */
  getHeaderParameters(oasPath: string): OpenAPIV3.ParameterObject[] {
    if (!oasPath.startsWith("store")) {
      return []
    }

    return [
      this.getParameterObject({
        type: "header",
        name: "x-publishable-api-key",
        description: "Publishable API Key created in the Medusa Admin.",
        required: true,
        schema: {
          type: "string",
          externalDocs: {
            url: "https://docs.medusajs.com/api/store/publishable-api-key",
          },
        },
      }),
      this.getParameterObject({
        type: "header",
        name: "x-medusa-locale",
        description:
          "The locale in BCP 47 format to retrieve localized content.",
        required: false,
        schema: {
          type: "string",
          example: "en-US",
          externalDocs: {
            url: "https://docs.medusajs.com/resources/commerce-modules/translation/storefront",
            description:
              "Learn more in the Serve Translations in Storefront guide.",
          },
        },
      }),
    ]
  }

  /**
   * Retrieve the status and content of the response that the route sends.
   *
   * @param node - The node to retrieve its response details.
   * @returns The response's status and, if the route doesn't send a JSON body,
   * the response's content.
   */
  getResponseDetails(node: FunctionNode): {
    /**
     * The response's status.
     */
    status: string
    /**
     * The response's content, if the route sends a body that isn't JSON.
     */
    content?: OpenAPIV3.ResponseObject["content"]
  } {
    let status = "200"
    let content: OpenAPIV3.ResponseObject["content"] | undefined

    if ("body" in node && node.body && "statements" in node.body) {
      node.body.statements.forEach((statement) => {
        const statementText = statement.getText()
        const sendStatusMatched =
          RES_SEND_STATUS_REGEX.exec(statementText)?.at(1)

        if (sendStatusMatched) {
          status = sendStatusMatched
          content = this.getStatusMessageContent(status)
          return
        }

        const statusMatched = RES_STATUS_REGEX.exec(statementText)?.at(1)

        if (statusMatched) {
          status = statusMatched
          content = undefined
        }
      })
    }

    return { status, content }
  }

  /**
   * Retrieve the content of a response whose body is the status code's message,
   * such as `Created` for the `201` status code.
   *
   * @param status - The response's status.
   * @returns The response's content, if the status has an associated message.
   */
  getStatusMessageContent(
    status: string
  ): OpenAPIV3.ResponseObject["content"] | undefined {
    const statusMessage = STATUS_CODES[status]

    if (!statusMessage) {
      return
    }

    return {
      "text/plain": {
        schema: {
          type: "string",
          title: "message",
          description: `The ${status} status code's message.`,
          example: statusMessage,
        },
      },
    }
  }

  /**
   * Create the success response of an OAS operation.
   *
   * @param param0 - The response's details.
   * @returns The success response.
   */
  createSuccessResponse({
    schema,
    content,
  }: {
    /**
     * The JSON schema of the response's body, if available.
     */
    schema?: OpenApiSchema
    /**
     * The response's content, used if the response doesn't have a JSON body.
     */
    content?: OpenAPIV3.ResponseObject["content"]
  }): OpenAPIV3.ResponseObject {
    const response: OpenAPIV3.ResponseObject = {
      description: "OK",
    }

    if (schema && Object.keys(schema).length > 0) {
      response.content = {
        "application/json": {
          schema:
            this.oasSchemaHelper.namedSchemaToReference(schema) ||
            this.oasSchemaHelper.schemaChildrenToRefs(schema),
        },
      }
    } else if (content) {
      response.content = content
    }

    return response
  }

  /**
   * Retrieve the response schema of the OAS operation.
   *
   * @param param0 - The OAS operation's details.
   * @returns The response schema.
   */
  getResponseSchema({
    node,
    tagName,
    forUpdate = false,
  }: {
    /**
     * The node to retrieve its response schema.
     */
    node: FunctionNode
    /**
     * The tag's name.
     */
    tagName?: string
    /**
     * Whether the response schema is retrieved for update only.
     */
    forUpdate?: boolean
  }): OpenApiSchema | undefined {
    let responseSchema: OpenApiSchema | undefined

    if (
      node.parameters[1].type &&
      ts.isTypeReferenceNode(node.parameters[1].type)
    ) {
      const responseType = this.checker.getTypeFromTypeNode(
        node.parameters[1].type
      ) as ts.TypeReference
      const responseTypeArguments =
        responseType.aliasTypeArguments ||
        this.checker.getTypeArguments(responseType)

      if (responseTypeArguments.length === 1) {
        responseSchema = this.typeToSchema({
          itemType: responseTypeArguments[0],
          descriptionOptions: {
            parentName: tagName,
            rawParentName: this.checker.typeToString(responseTypeArguments[0]),
          },
          zodObjectTypeName: getCorrectZodTypeName({
            typeReferenceNode: node.parameters[1].type,
            itemType: responseTypeArguments[0],
          }),
          context: "response",
          saveSchema: !forUpdate,
        })
      }
    }

    return responseSchema
  }

  /**
   * Convert a TypeScript type to a schema object.
   *
   * @param param0 - The type and additional details.
   * @returns The schema object.
   */
  typeToSchema({
    itemType,
    level = 1,
    title,
    descriptionOptions,
    allowedChildren,
    disallowedChildren,
    zodObjectTypeName,
    saveSchema = true,
    symbol: originalSymbol,
    ...rest
  }: {
    /**
     * The TypeScript type.
     */
    itemType: ts.Type
    /**
     * The current level. Used to limit the recursive loop.
     */
    level?: number
    /**
     * The type's title, if available.
     */
    title?: string
    /**
     * options to retrieve a parameter/property's description.
     */
    descriptionOptions?: Partial<SchemaDescriptionOptions>
    /**
     * Children that can be allowed to retrieve. If this property is supplied,
     * only children in this array are added to the returned schema.
     */
    allowedChildren?: string[]
    /**
     * Children that aren't allowed to retrieve. If this property is supplied,
     * only children not included in this array are added to the schema.
     */
    disallowedChildren?: string[]
    /**
     * By default, the type name is generated from itemType, which
     * doesn't work for types created by Zod. This allows to correct the
     * generated type name.
     */
    zodObjectTypeName?: string
    /**
     * Whether the type is in a request / response
     */
    context?: "request" | "response" | "query"
    /**
     * Whether to save object schemas. Useful when only getting schemas to update.
     */
    saveSchema?: boolean
    /**
     * The symbol of the node to retrieve the schema from.
     */
    symbol?: ts.Symbol
  }): OpenApiSchema {
    if (isLevelExceeded(level, this.MAX_LEVEL)) {
      return {}
    }

    const symbol = itemType.aliasSymbol || itemType.symbol
    // the TSDoc comment of the property, if any, is more accurate than the
    // description generated from the knowledge base.
    const description =
      this.getSymbolDescription(originalSymbol) ||
      (descriptionOptions?.typeStr
        ? this.getSchemaDescription(
            descriptionOptions as SchemaDescriptionOptions
          )
        : title
          ? this.getSchemaDescription({ typeStr: title, nodeType: itemType })
          : SUMMARY_PLACEHOLDER)
    const typeAsString =
      zodObjectTypeName || this.checker.typeToString(itemType)

    const schemaFromFactory =
      this.schemaFactory.tryGetSchema({
        name:
          itemType.symbol?.getName() ||
          itemType.aliasSymbol?.getName() ||
          title ||
          typeAsString,
        additionalData: {
          title: title || typeAsString,
          description,
        },
        context: rest.context,
        type: itemType,
      }) ||
      this.schemaFactory.tryGetSchema({
        // remove type arguments from name
        name: typeAsString.replace(/<.*>$/, ""),
        additionalData: {
          title: title || typeAsString,
          description,
        },
        context: rest.context,
        type: itemType,
      })

    if (schemaFromFactory) {
      return schemaFromFactory
    }

    const isEnum = itemType.flags === ts.TypeFlags.Enum
    const isEnumParent =
      itemType.symbol &&
      "parent" in itemType.symbol &&
      (itemType.symbol.parent as ts.Symbol)?.valueDeclaration?.kind ===
        ts.SyntaxKind.EnumDeclaration

    const commentsAndTags = originalSymbol?.valueDeclaration
      ? ts.getJSDocCommentsAndTags(originalSymbol?.valueDeclaration)
      : symbol?.valueDeclaration
        ? ts.getJSDocCommentsAndTags(symbol?.valueDeclaration)
        : []

    // check if type is now deprecated
    const isDeprecated =
      commentsAndTags.some((comment) => {
        if (!("tags" in comment)) {
          return false
        }

        return comment.tags?.some((tag) => {
          return tag.tagName.getText() === "deprecated"
        })
      }) || undefined // avoid showing it as false in the generated OAS

    let featureFlag: string | undefined

    commentsAndTags.some((comment) => {
      if (!("tags" in comment)) {
        return false
      }

      comment.tags?.some((tag) => {
        if (tag.tagName.getText() !== "featureFlag" || !tag.comment) {
          return false
        }

        featureFlag =
          typeof tag.comment === "string" ? tag.comment : tag.comment.join(" ")

        return true
      })

      return featureFlag !== undefined
    })

    switch (true) {
      case isEnum || isEnumParent:
        const enumMembers: string[] = []
        if (isEnum) {
          symbol?.members?.forEach((enumMember) => {
            if ((enumMember.valueDeclaration as ts.EnumMember).initializer) {
              enumMembers.push(
                (
                  enumMember.valueDeclaration as ts.EnumMember
                ).initializer!.getText()
              )
            }
          })
        } else {
          // the item itself is the enum member so add it to the array
          enumMembers.push(
            itemType.isLiteral()
              ? itemType.value.toString()
              : itemType.symbol.getName()
          )
        }
        return {
          type: "string",
          description,
          enum: enumMembers,
          deprecated: isDeprecated,
          "x-featureFlag": featureFlag,
        }
      case itemType.isLiteral() || typeAsString === "RegExp":
        const isString =
          itemType.flags === ts.TypeFlags.StringLiteral ||
          typeAsString === "RegExp"
        return {
          type: isString
            ? "string"
            : itemType.flags === ts.TypeFlags.NumberLiteral
              ? "number"
              : "boolean",
          title: title || typeAsString,
          description,
          format: this.getSchemaTypeFormat({
            typeName: typeAsString,
            name: title,
          }),
          deprecated: isDeprecated,
          "x-featureFlag": featureFlag,
        }
      case itemType.flags === ts.TypeFlags.String ||
        itemType.flags === ts.TypeFlags.Number ||
        itemType.flags === ts.TypeFlags.Boolean ||
        typeAsString === "Date":
        return {
          type:
            typeAsString === "Date"
              ? "string"
              : (typeAsString as OpenAPIV3.NonArraySchemaObjectType),
          title: title || typeAsString,
          description,
          default: symbol?.valueDeclaration
            ? this.getDefaultValue(symbol?.valueDeclaration)
            : undefined,
          format: this.getSchemaTypeFormat({
            typeName: typeAsString,
            name: title,
          }),
          deprecated: isDeprecated,
          "x-featureFlag": featureFlag,
        }
      case ("intrinsicName" in itemType &&
        itemType.intrinsicName === "boolean") ||
        itemType.flags === ts.TypeFlags.BooleanLiteral:
        return {
          type: "boolean",
          title: title || typeAsString,
          description,
          default: symbol?.valueDeclaration
            ? this.getDefaultValue(symbol?.valueDeclaration)
            : undefined,
          deprecated: isDeprecated,
          "x-featureFlag": featureFlag,
        }
      case this.checker.isArrayType(itemType):
        return {
          type: "array",
          description,
          deprecated: isDeprecated,
          items: this.typeToSchema({
            itemType: this.checker.getTypeArguments(
              itemType as ts.TypeReference
            )[0],
            level: maybeIncrementLevel(level, "array"),
            title,
            descriptionOptions:
              descriptionOptions || title
                ? {
                    ...descriptionOptions,
                    parentName: title || descriptionOptions?.parentName,
                  }
                : undefined,
            saveSchema,
            ...rest,
          }),
          "x-featureFlag": featureFlag,
        }
      case itemType.isUnion():
        // if it's a union of literal types,
        // consider it an enum
        const cleanedUpTypes = this.typesHelper.cleanUpTypes(
          (itemType as ts.UnionType).types
        )
        const allLiteral = cleanedUpTypes.every((unionType) =>
          unionType.isLiteral()
        )

        if (allLiteral) {
          return {
            type: cleanedUpTypes.every((unionType) =>
              unionType.isNumberLiteral()
            )
              ? "number"
              : "string",
            description,
            deprecated: isDeprecated,
            enum: cleanedUpTypes.map(
              (unionType) => (unionType as ts.LiteralType).value
            ),
            "x-featureFlag": featureFlag,
          }
        }

        const stringLiteralTypes = cleanedUpTypes.filter((unionType) =>
          unionType.isStringLiteral()
        )
        const groupStringLiterals = stringLiteralTypes.length > 1

        const oneOfItems: OpenApiSchema[] = cleanedUpTypes
          .filter(
            (unionType) => !groupStringLiterals || !unionType.isStringLiteral()
          )
          .map((unionType) =>
            this.typeToSchema({
              itemType: unionType,
              level: maybeIncrementLevel(level, "oneOf"),
              title,
              descriptionOptions,
              saveSchema,
              ...rest,
            })
          )

        if (groupStringLiterals) {
          oneOfItems.unshift({
            type: "string",
            description,
            enum: stringLiteralTypes.map(
              (unionType) => (unionType as ts.StringLiteralType).value
            ),
          })
        }

        if (oneOfItems.length === 1) {
          return {
            ...oneOfItems[0],
            "x-featureFlag": oneOfItems[0]["x-featureFlag"] || featureFlag,
            deprecated: oneOfItems[0].deprecated || isDeprecated,
          }
        }

        return {
          oneOf: oneOfItems,
          deprecated: isDeprecated,
          "x-featureFlag": featureFlag,
        }
      case itemType.isIntersection():
        const allOfItems = this.typesHelper
          .cleanUpIntersectionTypes((itemType as ts.IntersectionType).types)
          .map((intersectionType) => {
            return this.typeToSchema({
              itemType: intersectionType,
              level: maybeIncrementLevel(level, "allOf"),
              title,
              descriptionOptions,
              saveSchema,
              ...rest,
            })
          })

        if (allOfItems.length === 1) {
          return {
            ...allOfItems[0],
            "x-featureFlag": allOfItems[0]["x-featureFlag"] || featureFlag,
            deprecated: allOfItems[0].deprecated || isDeprecated,
          }
        }

        return {
          allOf: allOfItems,
          deprecated: isDeprecated,
          "x-featureFlag": featureFlag,
        }
      case typeAsString.startsWith("Pick"):
        const pickTypeArgs =
          itemType.aliasTypeArguments ||
          this.checker.getTypeArguments(itemType as ts.TypeReference)

        if (pickTypeArgs.length < 2) {
          return {}
        }
        const pickedProperties = pickTypeArgs[1].isUnion()
          ? pickTypeArgs[1].types.map((unionType) =>
              this.typesHelper.getTypeName(unionType)
            )
          : [this.typesHelper.getTypeName(pickTypeArgs[1])]
        return this.typeToSchema({
          itemType: pickTypeArgs[0],
          title,
          level,
          descriptionOptions,
          allowedChildren: pickedProperties,
          saveSchema,
          ...rest,
        })
      case typeAsString.startsWith("Omit"):
        const omitTypeArgs =
          itemType.aliasTypeArguments ||
          this.checker.getTypeArguments(itemType as ts.TypeReference)

        if (omitTypeArgs.length < 2) {
          return {}
        }
        const omitProperties = omitTypeArgs[1].isUnion()
          ? omitTypeArgs[1].types.map((unionType) =>
              this.typesHelper.getTypeName(unionType)
            )
          : [this.typesHelper.getTypeName(omitTypeArgs[1])]
        return this.typeToSchema({
          itemType: omitTypeArgs[0],
          title,
          level,
          descriptionOptions,
          disallowedChildren: omitProperties,
          saveSchema,
          ...rest,
        })
      case typeAsString.startsWith("Partial"):
        const typeArg =
          itemType.aliasTypeArguments ||
          this.checker.getTypeArguments(itemType as ts.TypeReference)
        if (!typeArg.length) {
          return {}
        }

        const schema = this.typeToSchema({
          itemType: typeArg[0],
          title,
          level,
          descriptionOptions,
          disallowedChildren,
          allowedChildren,
          saveSchema,
          ...rest,
        })

        // remove all required items
        delete schema.required

        return schema
      case itemType.isClassOrInterface() ||
        itemType.isTypeParameter() ||
        (itemType as ts.Type).flags === ts.TypeFlags.Object:
        const requiredProperties: string[] = []

        const baseType = itemType.getBaseTypes()?.[0]
        const isDeleteResponse =
          baseType?.aliasSymbol?.getEscapedName() === "DeleteResponse"

        // `Pick` and `Omit` types are resolved with the full type, so naming them
        // would overwrite the full type's schema with a subset of its properties.
        const isSubset = !!allowedChildren || !!disallowedChildren
        const schemaName =
          !isSubset &&
          (itemType.isClassOrInterface() ||
            itemType.isTypeParameter() ||
            (isZodObject(itemType) && zodObjectTypeName))
            ? this.oasSchemaHelper.normalizeSchemaName(typeAsString)
            : undefined

        const objSchema: OpenApiSchema = {
          type: "object",
          // a named schema is written to its own file and referenced with `$ref`,
          // which discards the description of the property it was reached from.
          // So, the type's description is used instead when available.
          description: schemaName
            ? this.getSymbolDescription(symbol) || description
            : description,
          deprecated: isDeprecated,
          "x-schemaName": schemaName,
          // this is changed later
          required: undefined,
          "x-featureFlag": featureFlag,
        }

        const properties: Record<
          string,
          OpenApiSchema | OpenAPIV3.ReferenceObject
        > = {}
        let isAdditionalProperties = false

        if (!isLevelExceeded(level + 1, this.MAX_LEVEL)) {
          let itemProperties = itemType.getProperties()

          if (
            !itemProperties.length &&
            itemType.aliasTypeArguments?.length === 2 &&
            itemType.aliasTypeArguments[0].flags === ts.TypeFlags.String
          ) {
            const isValueObj =
              itemType.aliasTypeArguments[1].isClassOrInterface() ||
              itemType.aliasTypeArguments[1].isTypeParameter() ||
              ((itemType.aliasTypeArguments[1] as ts.Type).flags ===
                ts.TypeFlags.Object &&
                !this.checker.isArrayType(itemType.aliasTypeArguments[1]))

            if (isValueObj) {
              // object has dynamic keys, so put the properties under additionalProperties
              itemProperties = itemType.aliasTypeArguments[1].getProperties()
              isAdditionalProperties = true
            }
          }

          itemProperties.forEach((property) => {
            if (
              (allowedChildren && !allowedChildren.includes(property.name)) ||
              (disallowedChildren && disallowedChildren.includes(property.name))
            ) {
              return
            }

            const shouldIgnore = property
              .getJsDocTags()
              .some((tag) => tag.name === "ignore")

            if (shouldIgnore) {
              return
            }

            if (this.isRequired(property)) {
              requiredProperties.push(property.name)
            }
            const propertyType = this.checker.getTypeOfSymbol(property)

            // if property's type is same as parent's property,
            // create a reference to the parent
            const arrHasParentType =
              rest.context !== "query" &&
              this.checker.isArrayType(propertyType) &&
              this.typesHelper.areTypesEqual(
                itemType,
                this.checker.getTypeArguments(
                  propertyType as ts.TypeReference
                )[0]
              )
            const isParentType =
              rest.context !== "query" &&
              this.typesHelper.areTypesEqual(itemType, propertyType)

            if (isParentType && objSchema["x-schemaName"]) {
              properties[property.name] = {
                $ref: this.oasSchemaHelper.constructSchemaReference(
                  objSchema["x-schemaName"]
                ),
              }

              return
            } else if (arrHasParentType && objSchema["x-schemaName"]) {
              properties[property.name] = {
                type: "array",
                description,
                items: {
                  $ref: this.oasSchemaHelper.constructSchemaReference(
                    objSchema["x-schemaName"]
                  ),
                },
              } as OpenAPIV3.ArraySchemaObject

              return
            }

            properties[property.name] = this.typeToSchema({
              itemType: propertyType,
              level: maybeIncrementLevel(level, "object"),
              title: property.name,
              descriptionOptions: {
                ...descriptionOptions,
                typeStr: property.name,
                parentName: title || descriptionOptions?.parentName,
              },
              saveSchema,
              symbol: property,
              ...rest,
            })

            if (
              isDeleteResponse &&
              property.name === "object" &&
              !this.oasSchemaHelper.isRefObject(properties[property.name])
            ) {
              const schemaProperty = properties[property.name] as OpenApiSchema
              // try to retrieve default from `DeleteResponse`'s type argument
              const deleteTypeArg = baseType.aliasTypeArguments?.[0]
              schemaProperty.default =
                deleteTypeArg && "value" in deleteTypeArg
                  ? (deleteTypeArg.value as string)
                  : schemaProperty.default
            }
          })
        }

        const required =
          requiredProperties.length > 0 ? requiredProperties : undefined

        if (Object.values(properties).length) {
          if (isAdditionalProperties) {
            objSchema.additionalProperties = {
              type: "object",
              required,
              properties,
            }
          } else {
            objSchema.properties = properties
          }
        }

        objSchema.required = isAdditionalProperties ? undefined : required

        if (saveSchema && objSchema["x-schemaName"]) {
          // add object to schemas to be created
          // if necessary
          this.oasSchemaHelper.namedSchemaToReference(objSchema)
        }

        return objSchema
      default:
        return {}
    }
  }

  /**
   * Retrieve the description of a symbol from its TSDoc comment.
   *
   * @param symbol - The symbol to retrieve its description.
   * @returns The symbol's description, if it has a TSDoc comment.
   */
  getSymbolDescription(symbol?: ts.Symbol): string | undefined {
    const commentParts = symbol?.getDocumentationComment(this.checker)

    if (!commentParts?.length) {
      return
    }

    return ts.displayPartsToString(commentParts).trim() || undefined
  }

  /**
   * Retrieve the description of a symbol, type, or node. Can be used to retrieve
   * the description of a property or parameter in a schema.
   *
   * @param param0 - The details of the item to retrieve its description.
   * @returns The description.
   */
  getSchemaDescription({
    symbol,
    node,
    nodeType,
    typeStr,
    ...templateOptions
  }: SchemaDescriptionOptions): string {
    if (!symbol && !node && !nodeType) {
      // if none of the associated symbol, node, or type are provided,
      // either retrieve the description from the knowledge base or use
      // the default summary
      return (
        this.knowledgeBaseFactory.tryToGetOasSchemaDescription({
          str: typeStr,
          templateOptions,
        }) || SUMMARY_PLACEHOLDER
      )
    }

    if (node) {
      return this.getNodeSummary({
        node: node,
        symbol,
        nodeType,
      })
    }

    let description = ""

    if (nodeType) {
      description = this.getTypeDocBlock(nodeType)
    }

    if (!description.length && symbol) {
      description = this.getSymbolDocBlock(symbol)
    }

    return description.length ? description : SUMMARY_PLACEHOLDER
  }

  /**
   * Check whether a symbol is required.
   *
   * @param symbol - The symbol to check.
   * @param level - The current recursion level to avoid max-stack error
   * @returns Whether the symbol is required.
   */
  isRequired(symbol: ts.Symbol, level = 1): boolean {
    let isRequired = true
    const checkNode = (node: ts.Node) => {
      switch (node.kind) {
        case ts.SyntaxKind.CallExpression:
          const expression =
            "expression" in node
              ? (node.expression as ts.Expression)
              : undefined

          if (!expression || !("name" in expression)) {
            break
          }

          const expressionName = (expression.name as ts.Identifier).getText()
          isRequired =
            expressionName !== "optional" && expressionName !== "nullish"
          break
        case ts.SyntaxKind.QuestionToken:
          isRequired = false
      }

      if (!isRequired) {
        return
      }

      node.forEachChild(checkNode)
    }
    if (
      !symbol.valueDeclaration &&
      symbol.declarations?.length &&
      "symbol" in symbol.declarations[0] &&
      !isLevelExceeded(level, this.MAX_LEVEL)
    ) {
      return this.isRequired(
        symbol.declarations[0].symbol as ts.Symbol,
        maybeIncrementLevel(level, "object")
      )
    }

    ;(symbol.valueDeclaration || symbol.declarations?.[0])?.forEachChild(
      checkNode
    )

    return isRequired
  }

  /**
   * Retrieve the format of a property/parameter in a schema.
   *
   * @param param0 - The item's details.
   * @returns The format, if available.
   */
  getSchemaTypeFormat({
    typeName,
    name,
  }: {
    typeName: string
    name?: string
  }): string | undefined {
    switch (true) {
      case typeName === "Date":
        return "date-time"
      case name?.includes("email"):
        return "email"
      case name?.includes("password"):
        return "password"
    }
  }

  /**
   * Initialize the {@link tags} property.
   */
  init() {
    this.tags.set("admin", new Set())
    this.tags.set("store", new Set())
  }

  /**
   * Update an array of parameters with a new one.
   *
   * @param param0 - The parameter details.
   * @returns The updated parameters.
   */
  updateParameters({
    oldParameters,
    newParameters,
    types,
  }: {
    /**
     * The old list of parameters.
     */
    oldParameters?: OpenAPIV3.ParameterObject[]
    /**
     * The new list of parameters.
     */
    newParameters?: OpenAPIV3.ParameterObject[]
    /**
     * The type of parameters.
     */
    types: ParameterType[]
  }): {
    parameters: OpenAPIV3.ParameterObject[]
    wasUpdated: boolean
  } {
    let wasUpdated = false
    if (!oldParameters) {
      return {
        parameters: newParameters || [],
        wasUpdated: !!newParameters?.length,
      }
    }
    const oppositeParamType = ["path", "query", "header"].filter(
      (item) => !types.includes(item as ParameterType)
    ) as ParameterType[]
    const oppositeParams: OpenAPIV3.ParameterObject[] =
      oldParameters?.filter((param) =>
        oppositeParamType.includes(param.in as ParameterType)
      ) || []
    // check and update/add parameters if necessary
    const existingParams: OpenAPIV3.ParameterObject[] =
      oldParameters?.filter((param) =>
        types.includes(param.in as ParameterType)
      ) || []
    const paramsToRemove = new Set<string>()

    existingParams.forEach((parameter) => {
      const updatedParameter = newParameters?.find(
        (newParam) => newParam.name === parameter.name
      )
      if (!updatedParameter) {
        // remove the parameter
        paramsToRemove.add(parameter.name)
        wasUpdated = true
        return
      }

      if (
        updatedParameter.description !== parameter.description &&
        parameter.description === SUMMARY_PLACEHOLDER
      ) {
        parameter.description = updatedParameter.description
      }

      if (updatedParameter.required !== parameter.required) {
        parameter.required = updatedParameter.required
        wasUpdated = true
      }

      if (
        (updatedParameter.schema as OpenApiSchema).type !==
        (parameter.schema as OpenApiSchema).type
      ) {
        // the entire schema should be updated if the type changes.
        parameter.schema = updatedParameter.schema
        wasUpdated = true
      } else if ((updatedParameter.schema as OpenApiSchema).type === "array") {
        const updateResult = this.updateSchema({
          oldSchema: (parameter.schema as OpenAPIV3.ArraySchemaObject).items,
          newSchema: (updatedParameter.schema as OpenAPIV3.ArraySchemaObject)
            .items,
        })
        ;(parameter.schema as OpenAPIV3.ArraySchemaObject).items =
          updateResult?.schema ||
          (updatedParameter.schema as OpenAPIV3.ArraySchemaObject).items
        wasUpdated = updateResult?.wasUpdated || wasUpdated
      } else if (
        ["object", "oneOf", "anyOf", "allOf"].includes(
          this.inferOasSchemaType(updatedParameter.schema as OpenApiSchema)!
        )
      ) {
        const updateResult = this.updateSchema({
          oldSchema: parameter.schema,
          newSchema: updatedParameter.schema,
        })
        parameter.schema = updateResult?.schema || updatedParameter.schema
        wasUpdated = updateResult?.wasUpdated || wasUpdated
      }

      if (
        (updatedParameter.schema as OpenApiSchema).title !==
        (parameter.schema as OpenApiSchema).title
      ) {
        ;(parameter.schema as OpenApiSchema).title = (
          updatedParameter.schema as OpenApiSchema
        ).title
        wasUpdated = true
      }

      if (
        (updatedParameter.schema as OpenApiSchema).description !==
          (parameter.schema as OpenApiSchema).description &&
        (parameter.schema as OpenApiSchema).description === SUMMARY_PLACEHOLDER
      ) {
        ;(parameter.schema as OpenApiSchema).description = (
          updatedParameter.schema as OpenApiSchema
        ).description
      }
    })

    // find new parameters to add
    newParameters?.forEach((parameter) => {
      if (existingParams.some((newParam) => newParam.name === parameter.name)) {
        return
      }

      existingParams?.push(parameter)
      wasUpdated = true
    })

    // remove parameters no longer existing
    return {
      parameters: [
        ...oppositeParams,
        ...(existingParams?.filter(
          (parameter) =>
            oppositeParamType.includes(
              (parameter as OpenAPIV3.ParameterObject).in as ParameterType
            ) ||
            !paramsToRemove.has((parameter as OpenAPIV3.ParameterObject).name)
        ) || []),
      ],
      wasUpdated,
    }
  }

  /**
   * Retrieve the updated schema. Can be used for request and response schemas.
   *
   * @param param0 - The schema details.
   * @returns The updated schema.
   */
  updateSchema({
    oldSchema,
    newSchema,
    level = 1,
  }: {
    /**
     * The old schema.
     */
    oldSchema?: OpenApiSchema | OpenAPIV3.ReferenceObject
    /**
     * The new schema.
     */
    newSchema?: OpenApiSchema | OpenAPIV3.ReferenceObject
    /**
     * The current level in the update schema. Used to avoid
     * maximum call stack size exceeded error
     */
    level?: number
  }):
    | {
        schema: OpenApiSchema | undefined
        wasUpdated: boolean
      }
    | undefined {
    let wasUpdated = false
    if (isLevelExceeded(level, this.MAX_LEVEL)) {
      return
    }

    let oldSchemaObj = (
      oldSchema && "$ref" in oldSchema
        ? this.oasSchemaHelper.getSchemaByName(oldSchema.$ref, true, true)
            ?.schema
        : oldSchema
    ) as OpenApiSchema | undefined
    const newSchemaObj = (
      newSchema && "$ref" in newSchema
        ? this.oasSchemaHelper.getSchemaByName(newSchema.$ref)?.schema
        : newSchema
    ) as OpenApiSchema | undefined

    if (
      level > 1 &&
      oldSchemaObj?.["x-schemaName"] &&
      oldSchema &&
      "$ref" in oldSchema &&
      newSchemaObj?.properties &&
      !newSchemaObj["x-schemaName"]
    ) {
      // a nested type without a name is inline, so the merged schema must not
      // overwrite the schema it previously referenced. Request bodies (level 1)
      // are excluded since their Zod types can be unnamed.
      delete oldSchemaObj["x-schemaName"]
      wasUpdated = true
    }

    const oldSchemaKeys = oldSchemaObj ? Object.keys(oldSchemaObj) : []
    const hasOldSchemaObj =
      oldSchemaObj !== undefined && oldSchemaKeys.length > 0
    const hasNewSchemaObj =
      newSchemaObj !== undefined && Object.keys(newSchemaObj).length > 0

    if (!hasOldSchemaObj || !hasNewSchemaObj) {
      // if old schema is just made up of description, return it.
      const useOldSchema =
        oldSchemaKeys.length === 1 &&
        newSchemaObj !== undefined &&
        oldSchemaKeys[0] === "description"
      if (!useOldSchema && hasNewSchemaObj && newSchemaObj.properties) {
        // the new schema replaces the old one, but its nested named schemas
        // may have existing output whose manual changes must be kept.
        Object.entries(newSchemaObj.properties).forEach(([key, property]) => {
          newSchemaObj.properties![key] = this.mergeWithExistingSchema({
            schema: property,
            level: maybeIncrementLevel(level, "object"),
          }).schema
        })
      }
      return {
        schema: hasNewSchemaObj
          ? newSchemaObj
          : useOldSchema
            ? oldSchemaObj
            : undefined,
        wasUpdated: !hasNewSchemaObj
          ? !useOldSchema && hasOldSchemaObj
          : hasOldSchemaObj !== hasNewSchemaObj,
      }
    }

    const oldSchemaType = this.inferOasSchemaType(oldSchemaObj)
    const newSchemaType = this.inferOasSchemaType(newSchemaObj)

    if (oldSchemaType !== newSchemaType && newSchemaType && newSchemaObj) {
      oldSchemaObj = {
        ...newSchemaObj,
        description: oldSchemaObj?.description,
        example: oldSchemaObj?.example || newSchemaObj.example,
      }
      wasUpdated = true
    } else if (
      oldSchemaObj?.allOf &&
      newSchemaObj.allOf &&
      oldSchemaObj.allOf.length !== newSchemaObj.allOf.length
    ) {
      oldSchemaObj.allOf = newSchemaObj.allOf
      wasUpdated = true
    } else if (
      oldSchemaObj?.oneOf &&
      newSchemaObj.oneOf &&
      oldSchemaObj.oneOf.length !== newSchemaObj.oneOf.length
    ) {
      oldSchemaObj.oneOf = newSchemaObj.oneOf
      wasUpdated = true
    } else if (
      oldSchemaObj?.anyOf &&
      newSchemaObj.anyOf &&
      oldSchemaObj.anyOf.length !== newSchemaObj.anyOf.length
    ) {
      oldSchemaObj.anyOf = newSchemaObj.anyOf
      wasUpdated = true
    } else if (oldSchemaType === "allOf") {
      const getPropertyType = (
        property: OpenApiSchema | OpenAPIV3.ReferenceObject
      ) => {
        return this.oasSchemaHelper.isRefObject(property)
          ? "object"
          : this.inferOasSchemaType(property)
      }

      oldSchemaObj!.allOf!.forEach((oldItem, index) => {
        const newItem = newSchemaObj.allOf![index]
        if (
          this.oasSchemaHelper.isRefObject(oldItem) ||
          this.oasSchemaHelper.isRefObject(newItem) ||
          !oldItem.properties ||
          !newItem.properties
        ) {
          return
        }

        Object.entries(oldItem.properties).forEach(
          ([propertyName, oldProperty]) => {
            const newProperty = newItem.properties![propertyName]
            if (
              !newProperty ||
              getPropertyType(oldProperty) === getPropertyType(newProperty)
            ) {
              return
            }

            oldItem.properties![propertyName] = this.mergeWithExistingSchema({
              schema: newProperty,
              level: maybeIncrementLevel(level, "object"),
            }).schema
            wasUpdated = true
          }
        )
      })
    } else if (oldSchemaType === "object") {
      if (!oldSchemaObj?.properties && newSchemaObj?.properties) {
        oldSchemaObj!.properties = newSchemaObj.properties
        wasUpdated = true
      } else if (!newSchemaObj?.properties) {
        if (oldSchemaObj!.properties) {
          wasUpdated = true
        }
        delete oldSchemaObj!.properties

        // check if additionalProperties should be updated
        if (
          !oldSchemaObj!.additionalProperties &&
          newSchemaObj.additionalProperties
        ) {
          oldSchemaObj!.additionalProperties = newSchemaObj.additionalProperties
        } else if (!newSchemaObj.additionalProperties) {
          delete oldSchemaObj!.additionalProperties
        } else if (
          typeof oldSchemaObj!.additionalProperties !== "boolean" &&
          typeof newSchemaObj!.additionalProperties !== "boolean"
        ) {
          const updateResult = this.updateSchema({
            oldSchema: oldSchemaObj!.additionalProperties,
            newSchema: newSchemaObj.additionalProperties,
            level: maybeIncrementLevel(level, "object"),
          })
          oldSchemaObj!.additionalProperties =
            updateResult?.schema || oldSchemaObj!.additionalProperties
        }
      } else {
        // update existing properties
        Object.entries(oldSchemaObj!.properties!).forEach(
          ([propertyName, propertySchema]) => {
            const newPropertySchemaKey = Object.keys(
              newSchemaObj!.properties!
            ).find((newPropertyName) => newPropertyName === propertyName)
            if (!newPropertySchemaKey) {
              // remove property
              delete oldSchemaObj!.properties![propertyName]
              wasUpdated = true
              return
            }

            const updateResult = this.updateSchema({
              oldSchema: propertySchema as OpenApiSchema,
              newSchema: newSchemaObj!.properties![
                propertyName
              ] as OpenApiSchema,
              level: maybeIncrementLevel(level, "object"),
            })
            oldSchemaObj!.properties![propertyName] =
              updateResult?.schema || propertySchema
            wasUpdated = updateResult?.wasUpdated || wasUpdated
          }
        )
        // add new properties
        Object.keys(newSchemaObj!.properties!)
          .filter(
            (propertyKey) =>
              !Object.hasOwn(oldSchemaObj!.properties!, propertyKey)
          )
          .forEach((newPropertyKey) => {
            const updateResult = this.mergeWithExistingSchema({
              schema: newSchemaObj!.properties![newPropertyKey],
              level: maybeIncrementLevel(level, "object"),
            })
            wasUpdated = updateResult.wasUpdated || wasUpdated

            oldSchemaObj!.properties![newPropertyKey] = updateResult.schema
          })
      }
    } else if (
      oldSchemaObj?.type === "array" &&
      newSchemaObj?.type === "array"
    ) {
      const updateResult = this.updateSchema({
        oldSchema: oldSchemaObj.items as OpenApiSchema,
        newSchema: newSchemaObj!.items as OpenApiSchema,
        level: maybeIncrementLevel(level, "array"),
      })
      oldSchemaObj.items = updateResult?.schema || oldSchemaObj.items
      wasUpdated = updateResult?.wasUpdated || wasUpdated
    }

    if (
      oldSchemaObj!.description !== newSchemaObj?.description &&
      oldSchemaObj!.description === SUMMARY_PLACEHOLDER
    ) {
      oldSchemaObj!.description =
        newSchemaObj?.description || SUMMARY_PLACEHOLDER
    }

    if (oldSchemaObj?.deprecated !== newSchemaObj?.deprecated) {
      // avoid many changes to existing OAS
      if (!newSchemaObj?.deprecated) {
        if (oldSchemaObj!.deprecated) {
          wasUpdated = true
        }
        delete oldSchemaObj!.deprecated
      } else {
        oldSchemaObj!.deprecated = newSchemaObj.deprecated
        wasUpdated = true
      }
    }

    if (oldSchemaObj?.["x-featureFlag"] !== newSchemaObj?.["x-featureFlag"]) {
      // avoid many changes to existing OAS
      if (!newSchemaObj?.["x-featureFlag"]) {
        if (oldSchemaObj!["x-featureFlag"]) {
          wasUpdated = true
        }
        delete oldSchemaObj!["x-featureFlag"]
      } else {
        oldSchemaObj!["x-featureFlag"] = newSchemaObj["x-featureFlag"]
        wasUpdated = true
      }
    }

    if (!wasUpdated) {
      const requiredChanged =
        oldSchemaObj!.required?.length !== newSchemaObj?.required?.length ||
        oldSchemaObj!.required?.some(
          (item, index) => item !== newSchemaObj!.required![index]
        ) ||
        false

      const schemaNameChanged =
        !!newSchemaObj?.["x-schemaName"] &&
        oldSchemaObj!["x-schemaName"] !== newSchemaObj["x-schemaName"]
      wasUpdated = requiredChanged || schemaNameChanged
    }
    oldSchemaObj!.required = newSchemaObj?.required
    if (newSchemaObj?.["x-schemaName"]) {
      oldSchemaObj!["x-schemaName"] = newSchemaObj?.["x-schemaName"]
    }

    return {
      schema: oldSchemaObj,
      wasUpdated,
    }
  }

  /**
   * Merges a schema, or an array schema's items, that references a named schema
   * with the named schema's existing output, so that its manual changes are kept.
   *
   * @returns The merged schema and whether the named schema was updated.
   */
  mergeWithExistingSchema({
    schema,
    level,
  }: {
    schema: OpenApiSchema | OpenAPIV3.ReferenceObject
    level: number
  }): {
    schema: OpenApiSchema | OpenAPIV3.ReferenceObject
    wasUpdated: boolean
  } {
    if (!this.oasSchemaHelper.isRefObject(schema) && schema.type === "array") {
      const updateResult = this.mergeWithExistingSchema({
        schema: schema.items,
        level,
      })
      return {
        schema: { ...schema, items: updateResult.schema },
        wasUpdated: updateResult.wasUpdated,
      }
    }

    const schemaName = this.oasSchemaHelper.isRefObject(schema)
      ? schema.$ref
      : (schema["x-schemaName"] as string | undefined)
    const existingSchema = schemaName
      ? this.oasSchemaHelper.getSchemaByName(schemaName, true, true)
      : undefined

    if (!existingSchema) {
      return { schema, wasUpdated: false }
    }

    const updateResult = this.updateSchema({
      oldSchema: existingSchema.schema,
      newSchema: schema,
      level,
    })

    return {
      schema: updateResult?.schema || schema,
      wasUpdated: updateResult?.wasUpdated || false,
    }
  }

  /**
   * This method infers a schema's type.
   *
   * @param schema - The schema to infer its type
   * @returns The type, if available.
   */
  inferOasSchemaType(schema?: OpenApiSchema): string | undefined {
    switch (true) {
      case schema === undefined:
        return undefined
      case schema?.allOf !== undefined:
        return "allOf"
      case schema?.anyOf !== undefined:
        return "anyOf"
      case schema?.oneOf !== undefined:
        return "oneOf"
      case schema?.type !== undefined:
        return schema.type
      case schema !== undefined:
      default:
        return "object"
    }
  }

  /**
   * Retrieve the fields and relations that an API route allows or disallows
   * requesting, as configured in the route's middleware.
   *
   * @param param0 - The route's details.
   * @returns The route's restrictions, if it has any.
   */
  getFieldRestrictions({
    node,
    oasPath,
    methodName,
  }: {
    /**
     * The node of the route's function.
     */
    node: FunctionNode
    /**
     * The route's OAS path.
     */
    oasPath: string
    /**
     * The lowercase name of the method. For example, `get`.
     */
    methodName: string
  }): FieldRestrictions | undefined {
    return this.queryConfigHelper.getFieldRestrictions({
      routeFilePath: node.getSourceFile().fileName,
      oasPath,
      httpMethod: methodName,
    })
  }

  /**
   * This method retrieves the workflow used in an API route.
   *
   * @param node - The node to search through
   * @returns The workflow's name.
   */
  getAssociatedWorkflow(node: FunctionNode): string | undefined {
    let workflow: string | undefined

    if (!ts.isFunctionDeclaration(node) && !ts.isArrowFunction(node)) {
      return
    }

    const sourceFile = node.getSourceFile()

    // if a source file doesn't have imports, then it's assumed that it's not using workflows.
    if (!("imports" in sourceFile) || !Array.isArray(sourceFile.imports)) {
      return
    }

    // retrieve workflows imported from `@medusajs/core-flows`
    // since there could be multiple import statements from the
    // same package, put them in an array
    const coreFlowsImports: ts.ImportClause[] = []
    ;(sourceFile.imports as ts.Node[]).forEach((importNode) => {
      if (
        !importNode.parent ||
        !ts.isImportDeclaration(importNode.parent) ||
        !importNode.parent.importClause?.namedBindings ||
        importNode.getText() !== `"@medusajs/core-flows"`
      ) {
        return
      }

      coreFlowsImports.push(importNode.parent.importClause)
    })

    // if no imports found from `@medusajs/core-flows`, return
    if (!coreFlowsImports.length) {
      return
    }

    // check if any of the imported vars are used in the function node
    // const fileWorkflowImports: Map<string, ts.Identifier> = new Map()
    const fnText = node.getText()
    coreFlowsImports.forEach((coreFlowsImport) => {
      coreFlowsImport.namedBindings?.forEachChild((childImport) => {
        if (!ts.isImportSpecifier(childImport) || workflow) {
          return
        }

        const workflowName = childImport.name.getText()

        if (
          fnText.includes(`${workflowName}(`) ||
          fnText.includes(`${workflowName} (`) ||
          fnText.includes(`${workflowName}.`) ||
          fnText.includes(`we.run(${workflowName}`) ||
          fnText.includes(`we.run (${workflowName}`) ||
          fnText.includes(`we.run(
            ${workflowName}
          )`)
        ) {
          // workaround for API routes that execute a workflow
          // by its ID. Not very smart but will do for now.
          workflow = workflowName.replace(/Id$/, "")
        }
      })
    })

    return workflow
  }

  /**
   * Retrieve the file name that's used to write the OAS operation of a node.
   *
   * @param node - The node to retrieve its associated file name.
   * @returns The file name.
   */
  getAssociatedFileName(node: FunctionOrVariableNode): string {
    const methodName = this.getHTTPMethodName(node)
    const { oasPath } = this.getOasPath(node)
    const area = oasPath.split("/")[0]

    const filename = `${methodName}_${oasPath.replaceAll("/", "_")}.ts`

    return join(this.baseOutputPath, "operations", area, filename)
  }

  /**
   * This method is executed when the {@link GeneratorEvent.FINISHED_GENERATE_EVENT} event is triggered.
   * It writes new tags, if available, in base YAML.
   */
  afterGenerate() {
    this.writeNewTags("admin")
    this.writeNewTags("store")
    this.oasSchemaHelper.writeNewSchemas()

    // reset tags
    this.init()
    // reset schemas
    this.oasSchemaHelper.init()
  }

  /**
   * Add new tags to the base YAML of an area.
   *
   * @param area - The area that the tag belongs to.
   */
  writeNewTags(area: OasArea) {
    // load base oas files
    const areaYamlPath = join(
      this.baseOutputPath,
      "base",
      `${area}.oas.base.yaml`
    )
    const areaYaml = parse(
      readFileSync(areaYamlPath, "utf-8")
    ) as OpenApiDocument
    let modifiedTags = false

    areaYaml.tags = [...(areaYaml.tags || [])]

    this.tags.get(area)?.forEach((tag) => {
      const existingTag = areaYaml.tags!.find((baseTag) => baseTag.name === tag)
      const schemaName = this.oasSchemaHelper.tagNameToSchemaName(tag, area)
      const schema = this.oasSchemaHelper.getSchemaByName(schemaName, false)
      const associatedSchema = schema?.schema?.["x-schemaName"]
        ? {
            $ref: this.oasSchemaHelper.constructSchemaReference(
              schema.schema["x-schemaName"]
            ),
          }
        : undefined
      if (!existingTag) {
        areaYaml.tags!.push({
          name: tag,
          "x-associatedSchema": associatedSchema,
        })
        modifiedTags = true
      } else if (
        existingTag["x-associatedSchema"]?.$ref !== associatedSchema?.$ref
      ) {
        existingTag["x-associatedSchema"] = associatedSchema
        modifiedTags = true
      }
    })

    if (modifiedTags) {
      // sort alphabetically
      areaYaml.tags.sort((tagA, tagB) => {
        return tagA.name.localeCompare(tagB.name)
      })
      // write to the file
      writeFileSync(areaYamlPath, stringify(areaYaml))
    }
  }

  hasResponseType(node: FunctionNode, oas: OpenApiOperation): boolean {
    const oldResponseStatus = Object.keys(oas.responses!).find(
      (status) => !Object.keys(DEFAULT_OAS_RESPONSES).includes(status)
    )
    if (!oldResponseStatus) {
      return false
    }

    const responseContent = (
      oas.responses![oldResponseStatus] as OpenAPIV3.ResponseObject
    ).content
    if (!responseContent) {
      return false
    }

    const fnText = node.getText()

    return Object.keys(responseContent).some((responseType) =>
      fnText.includes(responseType)
    )
  }

  readEventsJson() {
    if (this.events.length) {
      return
    }

    const eventsJsonPath = getEventsOutputBasePath()

    this.events = JSON.parse(readFileSync(eventsJsonPath, "utf-8"))
  }

  getOasEvents(workflow: string): OasEvent[] {
    const events: OasEvent[] = []

    const workflowEvents = this.events.filter((event) =>
      event.workflows.includes(workflow)
    )

    if (workflowEvents.length) {
      events.push(
        ...workflowEvents.map((event) => ({
          name: event.name,
          payload: event.payload,
          description: event.description,
          deprecated: event.deprecated,
          deprecated_message: event.deprecated_message,
          since: event.since,
        }))
      )
    }

    return events
  }
}

export default OasKindGenerator
