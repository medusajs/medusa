import type {
  Context,
  FilterableWorkflowExecutionProps,
  FindConfig,
  IdempotencyKeyParts,
  InternalModuleDeclaration,
  IWorkflowEngineService,
  Logger,
  MedusaContainer,
  RegisteredWorkflow,
  WorkflowIdOrObject,
  WorkflowResultOf,
  WorkflowInputOf,
  WorkflowRunResult,
  WorkflowExecutionDTO,
  WorkflowJobDTO,
  WorkflowOrchestratorCancelOptionsDTO,
  WorkflowOrchestratorRunDTO,
} from "@medusajs/framework/types"
import {
  getBuildManifest,
  getDefinedWorkflow,
  isDeliveringEvents,
  loadWorkflowHooksFromManifest,
  MedusaContext,
  MedusaError,
  outsideEventDelivery,
} from "@medusajs/framework/utils"
import {
  getWorkflowChildren,
  getWorkflowDefinition,
  getWorkflowRunOptions,
  isWorkflow,
} from "@medusajs/framework/workflows-sdk"
import type {
  CompiledWorkflow,
  Engine,
  Outbox,
  RunHandle,
  RunScope,
} from "@medusajs/workflow-engine"
import { isFinalRunStatus } from "@medusajs/workflow-engine"
import { Operation, toMedusaError } from "../adapters/errors"
import {
  listAndCountExecutions,
  retrieveExecution,
} from "../adapters/execution-dto"
import { listJobs } from "../adapters/job-dto"
import { toRunOptions } from "../adapters/run-options"
import {
  fromStepResponse,
  parseInvokeKey,
  parseKey,
  toStepError,
} from "../adapters/step-calls"
import {
  snapshotFromTransaction,
  TransactionView,
} from "../adapters/transaction-view"
import {
  toCancelFailureResult,
  toWorkflowResult,
} from "../adapters/workflow-result"
import {
  EVENTS_GROUPED_ON_BUS,
  releaseEventGroup,
} from "../events/event-group-release"
import { installEventGroupRouter } from "../events/event-group-router"
import { RunCallbacks, RunSubscriptions } from "../events/run-subscriptions"
import { joinerConfig } from "../joiner-config"
import type { WorkflowEngineLifecycle } from "../loaders/engine"
import { RunKey } from "../utils/run-key"
import { RunLocals } from "./run-locals"

type InjectedDependencies = {
  workflowEngine: Engine
  workflowOutbox?: Outbox
  sharedContainer?: MedusaContainer
  logger?: Logger
  workflowEngineLifecycle?: WorkflowEngineLifecycle
}

export class WorkflowsModuleService implements IWorkflowEngineService {
  protected engine_: Engine
  protected container_: MedusaContainer | undefined
  protected logger_: Logger | Console

  #subscriptions: RunSubscriptions
  #runLocals: RunLocals
  // Registered workflow objects by id, for the `.config()` options of runs
  // started by id.
  #workflows = new Map<string, unknown>()
  #unregistered = new Set<string>()
  #outbox?: Outbox
  #shutdown?: Promise<void>
  #lifecycle: WorkflowEngineLifecycle
  #routerInstalled = false

  constructor(
    {
      workflowEngine,
      workflowOutbox,
      sharedContainer,
      logger,
      workflowEngineLifecycle,
    }: InjectedDependencies,
    protected readonly moduleDeclaration?: InternalModuleDeclaration
  ) {
    this.engine_ = workflowEngine
    this.container_ = sharedContainer
    this.logger_ = logger ?? console
    this.#lifecycle = workflowEngineLifecycle ?? {}
    this.#outbox = workflowOutbox
    this.#runLocals = new RunLocals(sharedContainer, () =>
      this.engine_.currentScope()
    )

    // A bundled build defers workflow files until first use: the engine
    // loads them, and their hooks, for runs it continues from timers too.
    if (getBuildManifest()) {
      this.engine_.setWorkflowLoader({
        ids: () => Object.keys(getBuildManifest()?.workflows ?? {}),
        load: (workflowId) => this.#ensureLoaded(workflowId),
      })
    }

    this.engine_.use({
      name: "medusa-workflows",
      resolveLocals: (run) => this.#runLocals.resolve(run),
      aroundRun: ({ run, locals }, next) =>
        this.#runLocals.drive(run, locals, next),
      aroundStep: (_, next) => outsideEventDelivery(next),
      onRunFinished: (run, locals) => {
        // Once the router is installed, the outbox releases the events of
        // runs started after it.
        if (this.#routerInstalled && !run.metadata?.[EVENTS_GROUPED_ON_BUS]) {
          return
        }
        return releaseEventGroup(
          run.context,
          run.status,
          (locals.container ?? this.container_) as MedusaContainer | undefined,
          this.logger_
        )
      },
    })
    this.#subscriptions = new RunSubscriptions(this.engine_, this.logger_)
  }

  /**
   * Installed once every module is registered. Runs started before that group
   * their events on the event bus, which releases them when the run finishes.
   */
  #installEventGroupRouter() {
    if (!this.#outbox) {
      return
    }
    this.#routerInstalled = installEventGroupRouter(
      this.container_,
      this.#outbox
    )
    if (!this.#routerInstalled) {
      this.logger_.warn(
        "No event bus that supports grouped events is registered. Events grouped by workflows are released when the workflow finishes, without being staged with the run."
      )
    }
  }

  __joinerConfig() {
    return joinerConfig
  }

  __hooks = {
    onApplicationStart: async () => {
      this.#installEventGroupRouter()
      await this.engine_.boot()
      try {
        await this.#lifecycle.checkLegacyExecutions?.()
      } catch (error) {
        this.logger_.warn(
          `Failed to check for executions of the previous workflow engine: ${
            (error as Error)?.message ?? error
          }`
        )
      }
    },
    // Runs alongside the other modules' hooks, so the event bus may already
    // be shutting down. Grouped events of stored runs stay in the outbox when
    // publishing fails and are published again by any instance.
    onApplicationPrepareShutdown: async () => {
      await this.#stop(this.#lifecycle.shutdownGraceMs ?? 10_000)
    },
    onApplicationShutdown: async () => {
      await this.#stop(0)
    },
  }

  /**
   * Shuts the engine down once, whichever shutdown hook runs first.
   */
  #stop(graceMs: number) {
    this.#shutdown ??= (async () => {
      this.#subscriptions.stop()
      await this.engine_.shutdown({ graceMs })
      await this.#lifecycle.close?.().catch((error) => {
        this.logger_.warn(
          `Failed to close the workflow engine database pool: ${
            (error as Error)?.message ?? error
          }`
        )
      })
      this.#subscriptions.clear()
      this.#runLocals.clear()
    })()
    return this.#shutdown
  }

  async listWorkflowExecutions(
    filters: FilterableWorkflowExecutionProps = {},
    config: FindConfig<WorkflowExecutionDTO> = {},
    @MedusaContext() _sharedContext: Context = {}
  ): Promise<WorkflowExecutionDTO[]> {
    const [executions] = await listAndCountExecutions(
      this.engine_,
      filters,
      config
    )
    return executions
  }

  async listAndCountWorkflowExecutions(
    filters: FilterableWorkflowExecutionProps = {},
    config: FindConfig<WorkflowExecutionDTO> = {},
    @MedusaContext() _sharedContext: Context = {}
  ): Promise<[WorkflowExecutionDTO[], number]> {
    return await listAndCountExecutions(this.engine_, filters, config)
  }

  async retrieveWorkflowExecution(
    idOrObject: string | { workflow_id: string; transaction_id: string },
    config: FindConfig<WorkflowExecutionDTO> = {},
    @MedusaContext() _sharedContext: Context = {}
  ): Promise<WorkflowExecutionDTO> {
    return await retrieveExecution(this.engine_, idOrObject, config)
  }

  /**
   * Registers the workflows and the workflows they run with `runAsStep`.
   */
  async registerWorkflows(workflows: unknown[]): Promise<void> {
    const seen = new Set<unknown>()
    const register = (workflow: unknown) => {
      if (seen.has(workflow)) {
        return
      }
      seen.add(workflow)
      if (!isWorkflow(workflow)) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          "Only workflows created with createWorkflow can be registered"
        )
      }
      const definition = getWorkflowDefinition(workflow)
      this.#unregistered.delete(definition.id)
      try {
        this.engine_.register(definition)
      } catch (error) {
        throw toMedusaError(error, "run")
      }
      this.#workflows.set(definition.id, workflow)
      getWorkflowChildren(workflow).forEach(register)
    }
    workflows.forEach(register)
  }

  async unregisterWorkflows(workflowIds: string[]): Promise<void> {
    for (const workflowId of workflowIds) {
      this.engine_.unregister(workflowId)
      this.#workflows.delete(workflowId)
      this.#unregistered.add(workflowId)
    }
  }

  async listRegisteredWorkflows(): Promise<RegisteredWorkflow[]> {
    return this.engine_.listRegistered()
  }

  /**
   * For tests that restore a database snapshot, which rolls heartbeats back.
   */
  async refreshWorkerHeartbeats(): Promise<void> {
    await this.engine_.refreshWorkerHeartbeats()
  }

  async run<TWorkflow extends WorkflowIdOrObject>(
    workflowIdOrWorkflow: TWorkflow,
    options: WorkflowOrchestratorRunDTO<WorkflowInputOf<TWorkflow>> = {},
    @MedusaContext() sharedContext: Context = {}
  ): Promise<WorkflowRunResult<WorkflowResultOf<TWorkflow>>> {
    const { workflowId, compiled } = await this.#prepare(workflowIdOrWorkflow)
    // A subscriber of events a step emitted runs in that step's scope, but
    // the runs it starts are not the step's children.
    const scope = isDeliveringEvents() ? undefined : this.engine_.currentScope()
    const workflow =
      typeof workflowIdOrWorkflow === "string"
        ? this.#workflows.get(workflowId)
        : workflowIdOrWorkflow
    const normalized = toRunOptions(
      options,
      sharedContext,
      workflow ? getWorkflowRunOptions(workflow) : undefined
    )
    const key = { workflowId, transactionId: normalized.transactionId }
    const parent = await this.#parentFor(normalized.context, scope)

    let handle = await this.#execute("run", key, options.events, () =>
      this.engine_.start({
        workflowId,
        transactionId: normalized.transactionId,
        unique: normalized.unique,
        input: options.input,
        context: normalized.context,
        locals: this.#runLocals.of(options.container),
        parent,
        options: normalized.workflowOptions,
        metadata: this.#routerInstalled
          ? undefined
          : { [EVENTS_GROUPED_ON_BUS]: true },
      })
    )
    if (typeof options.resultFrom === "string") {
      handle = await this.#withStepResult(handle, options.resultFrom)
    }

    return this.#result(handle, "run", options, compiled) as WorkflowRunResult<
      WorkflowResultOf<TWorkflow>
    >
  }

  /**
   * The output of one step as the run's result, as `resultFrom` asks.
   */
  async #withStepResult(handle: RunHandle, stepId: string) {
    let steps = handle.run.steps
    if (!steps?.some((step) => step.stepId === stepId)) {
      steps = (await this.engine_.getRun(handle.runId, { steps: true }))?.steps
    }
    const step = steps?.find((candidate) => candidate.stepId === stepId)
    return { ...handle, result: step?.output }
  }

  async getRunningTransaction(
    workflowId: string,
    transactionId: string,
    @MedusaContext() _sharedContext: Context = {}
  ) {
    const { compiled } = await this.#prepare(workflowId)
    const run = await this.engine_.findRun(workflowId, transactionId, {
      steps: true,
    })
    // A finished run is only kept for an idempotent workflow to return.
    if (!run || (isFinalRunStatus(run.status) && !run.idempotent)) {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        `Transaction ${transactionId} could not be found.`
      )
    }
    return new TransactionView(run, [], compiled)
  }

  async setStepSuccess(
    {
      idempotencyKey,
      stepResponse,
      options = {},
    }: {
      idempotencyKey: string | IdempotencyKeyParts
      stepResponse: unknown
      options?: Record<string, any>
    },
    @MedusaContext() _sharedContext: Context = {}
  ) {
    const response = fromStepResponse(stepResponse)
    return await this.#stepCall("stepSuccess", idempotencyKey, options, (key) =>
      this.engine_.completeStep(key, response)
    )
  }

  async setStepFailure(
    {
      idempotencyKey,
      stepResponse,
      options = {},
    }: {
      idempotencyKey: string | IdempotencyKeyParts
      stepResponse: unknown
      options?: Record<string, any>
    },
    @MedusaContext() _sharedContext: Context = {}
  ) {
    return await this.#stepCall("stepFailure", idempotencyKey, options, (key) =>
      this.engine_.failStep(key, toStepError(stepResponse), {
        permanent: !!options.forcePermanentFailure,
      })
    )
  }

  async retryStep(
    {
      idempotencyKey,
      options = {},
    }: {
      idempotencyKey: string | IdempotencyKeyParts
      options?: Record<string, any>
    },
    @MedusaContext() _sharedContext: Context = {}
  ) {
    return await this.#stepCall("retryStep", idempotencyKey, options, (key) =>
      this.engine_.retryStep(key)
    )
  }

  async cancel(
    workflowIdOrWorkflow: WorkflowIdOrObject,
    options: WorkflowOrchestratorCancelOptionsDTO = {},
    @MedusaContext() _sharedContext: Context = {}
  ) {
    const { workflowId, compiled } = await this.#prepare(workflowIdOrWorkflow)
    const throwOnError = options.throwOnError ?? true
    const snapshot = snapshotFromTransaction(options.transaction)
    const transactionId =
      options.transactionId ??
      snapshot?.transactionId ??
      (options.transaction as { transactionId?: string })?.transactionId

    if (!transactionId) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Transaction ID is required"
      )
    }

    let handle: RunHandle
    try {
      handle = await this.#execute(
        "cancel",
        { workflowId, transactionId },
        options.events as RunCallbacks,
        () =>
          this.engine_.cancel({
            workflowId,
            transactionId,
            snapshot,
            locals: this.#runLocals.of(options.container),
          })
      )
    } catch (error) {
      if (throwOnError) {
        throw error
      }
      return toCancelFailureResult(
        { workflowId, transactionId },
        error,
        (error as MedusaError).type === MedusaError.Types.NOT_FOUND
      )
    }

    return this.#result(handle, "cancel", options, compiled)
  }

  async retryCompensation(
    workflowIdOrWorkflow: WorkflowIdOrObject,
    options: {
      transactionId: string
      throwOnError?: boolean
      logOnError?: boolean
    },
    @MedusaContext() _sharedContext: Context = {}
  ) {
    const { workflowId, compiled } = await this.#prepare(workflowIdOrWorkflow)
    const key = { workflowId, transactionId: options.transactionId }
    const handle = await this.#execute(
      "retryCompensation",
      key,
      undefined,
      () => this.engine_.retryCompensation(key)
    )
    return this.#result(handle, "retryCompensation", options, compiled)
  }

  async listWorkflowJobs(
    @MedusaContext() _sharedContext: Context = {}
  ): Promise<WorkflowJobDTO[]> {
    return await listJobs(this.engine_)
  }

  async subscribe(
    {
      workflowId,
      transactionId,
      subscriber,
      subscriberId,
    }: {
      workflowId: string
      transactionId?: string
      subscriber: Function
      subscriberId?: string
    },
    @MedusaContext() _sharedContext: Context = {}
  ): Promise<void> {
    this.#subscriptions.subscribe(
      workflowId,
      transactionId,
      subscriber,
      subscriberId
    )
  }

  async unsubscribe(
    {
      workflowId,
      transactionId,
      subscriberOrId,
    }: {
      workflowId: string
      transactionId?: string
      subscriberOrId: string | Function
    },
    @MedusaContext() _sharedContext: Context = {}
  ) {
    this.#subscriptions.unsubscribe(workflowId, transactionId, subscriberOrId)
  }

  /**
   * Loads a workflow a build manifest deferred, and the files that register
   * its hooks, then registers it. A workflow that is already registered only
   * has its hook files loaded.
   */
  #ensureLoaded(workflowId: string): Promise<void> | undefined {
    loadWorkflowHooksFromManifest(workflowId)
    if (
      this.#workflows.has(workflowId) ||
      this.#unregistered.has(workflowId) ||
      this.engine_.registry.has(workflowId)
    ) {
      return
    }
    const workflow = getDefinedWorkflow(workflowId)
    if (isWorkflow(workflow)) {
      return this.registerWorkflows([workflow])
    }
    return
  }

  #workflowId(workflowIdOrWorkflow: WorkflowIdOrObject): string {
    const workflowId =
      typeof workflowIdOrWorkflow === "string"
        ? workflowIdOrWorkflow
        : workflowIdOrWorkflow?.getName?.()
    if (!workflowId) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Workflow ID is required"
      )
    }
    return workflowId
  }

  /**
   * Loads the workflow when a build deferred it, and returns its registered
   * definition.
   */
  async #prepare(
    workflowIdOrWorkflow: WorkflowIdOrObject
  ): Promise<{ workflowId: string; compiled: CompiledWorkflow }> {
    const workflowId = this.#workflowId(workflowIdOrWorkflow)
    await this.#ensureLoaded(workflowId)
    try {
      return { workflowId, compiled: this.engine_.registry.get(workflowId) }
    } catch (error) {
      throw toMedusaError(error, "run")
    }
  }

  /**
   * A run started from inside a step is linked to that step. A step that hosts
   * an async child (`nested`) is completed by the child when it finishes.
   */
  async #parentFor(
    context: Record<string, any>,
    scope: RunScope | undefined
  ): Promise<
    { runId: string; stepId: string; completeStep?: boolean } | undefined
  > {
    const parentKey = context.parentStepIdempotencyKey as string | undefined
    if (parentKey) {
      const parts = parseKey(parentKey)
      const runId =
        scope &&
        scope.workflowId === parts.workflowId &&
        scope.transactionId === parts.transactionId
          ? scope.runId
          : (await this.engine_.findRun(parts.workflowId, parts.transactionId))
              ?.id
      if (runId) {
        const parentCompiled = this.engine_.registry.find(parts.workflowId)
        const index = parentCompiled?.indexById.get(parts.stepId)
        const nested =
          index !== undefined && !!parentCompiled?.steps[index].options.nested
        return { runId, stepId: parts.stepId, completeStep: nested }
      }
    }

    if (scope?.stepId) {
      return { runId: scope.runId, stepId: scope.stepId }
    }
    return undefined
  }

  /**
   * Runs an engine call with the callbacks it was given, removing only those
   * when the call fails or the run is already finished, and maps engine
   * errors to Medusa errors.
   */
  async #execute(
    operation: Operation,
    key: RunKey,
    callbacks: RunCallbacks | undefined,
    fn: () => Promise<RunHandle>
  ): Promise<RunHandle> {
    const added = this.#subscriptions.addCallbacks(key, callbacks)
    let handle: RunHandle
    try {
      handle = await fn()
    } catch (error) {
      this.#subscriptions.removeCallbacks(key, added)
      throw toMedusaError(error, operation)
    }
    if (handle.finished) {
      this.#subscriptions.removeCallbacks(key, added)
    }
    return handle
  }

  /**
   * Completes, fails or retries a waiting step. Step completion calls take
   * the container to continue the run with from their options, as `run` does.
   */
  async #stepCall(
    operation: "stepSuccess" | "stepFailure" | "retryStep",
    idempotencyKey: string | IdempotencyKeyParts,
    options: Record<string, any>,
    call: (key: IdempotencyKeyParts) => Promise<RunHandle>
  ) {
    const key = parseInvokeKey(idempotencyKey)
    const { compiled } = await this.#prepare(key.workflowId)
    const handle = await this.#runLocals.withStepCallContainer(
      key,
      options.container,
      () => this.#execute(operation, key, options.events, () => call(key))
    )
    return this.#result(handle, operation, options, compiled)
  }

  #result(
    handle: RunHandle,
    operation: Operation,
    options: { throwOnError?: boolean; logOnError?: boolean },
    compiled: CompiledWorkflow
  ) {
    return toWorkflowResult(handle, {
      operation,
      throwOnError: options.throwOnError ?? true,
      logOnError: options.logOnError,
      logger: this.logger_,
      compiled,
    })
  }
}
