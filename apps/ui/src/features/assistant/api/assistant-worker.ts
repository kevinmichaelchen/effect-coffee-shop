import { BrowserWorker } from "@effect/platform-browser";
import {
  Context,
  Data,
  Effect,
  Layer,
  Option,
  Predicate,
  PubSub,
  Ref,
  Schema,
  Stream,
} from "effect";
import { WorkerPlatform } from "effect/workers/Worker";
import type { ChatMessage } from "#features/assistant/lib/prompt.ts";
import { type LocalModel, WorkerEvent, WorkerRequest } from "#features/assistant/lib/protocol.ts";
import type { ToolDefinition } from "#features/assistant/lib/tools.ts";

class AssistantError extends Schema.TaggedError<
  AssistantError,
  { readonly brand: unique symbol }
>()("AssistantError", { message: Schema.String }) {}

/** The running worker: send a request, or listen to everything it says. */
interface AssistantWorkerHandle {
  readonly send: (
    request: WorkerRequest,
    transfer?: readonly Transferable[],
  ) => Effect.Effect<void, AssistantError>;
  readonly events: PubSub.PubSub<WorkerEvent>;
  /** Latched on the first crash, so a request that subscribes afterwards still fails. */
  readonly crashed: Ref.Ref<Option.Option<string>>;
  /** Correlates a request with its answer; unique for this worker's lifetime. */
  readonly nextId: Effect.Effect<string>;
}

/**
 * Holds the running worker while the assistant is switched on. The app's
 * `assistantWorker` Subscription fills it and empties it; the Model decides when.
 */
export class AssistantWorker extends Context.Service<
  AssistantWorker,
  Ref.Ref<Option.Option<AssistantWorkerHandle>>
>()("@effect-coffee-shop/web/features/assistant/api/assistant-worker/AssistantWorker") {
  static readonly layer = Layer.effect(AssistantWorker, Ref.make(Option.none()));
}

const encodeRequest = Schema.encodeSync(WorkerRequest);
const decodeEvent = Schema.decodeUnknownOption(WorkerEvent);

/** Starts the worker for the scope's lifetime; it is terminated when the scope closes. */
const acquireAssistantWorker = Effect.gen(function* () {
  const events = yield* PubSub.unbounded<WorkerEvent>();
  const crashed = yield* Ref.make(Option.none<string>());
  const requestCount = yield* Ref.make(0);
  const publish = (event: WorkerEvent) =>
    (Predicate.isTagged(event, "Crashed")
      ? Ref.set(crashed, Option.some(event.message))
      : Effect.void
    ).pipe(Effect.andThen(PubSub.publish(events, event)));
  // The browser platform sends a close signal on release but never terminates a dedicated worker.
  const dedicated = yield* Effect.acquireRelease(
    Effect.sync(
      () =>
        new Worker(new URL("../worker/assistant.worker.ts", import.meta.url), {
          type: "module",
          name: "assistant",
        }),
    ),
    (running) => Effect.sync(() => running.terminate()),
  );
  const scope = yield* Effect.scope;
  // @effect-diagnostics-next-line unstableApiUsage:off -- BrowserWorker is Effect's supported worker transport; nothing stable wraps a Web Worker.
  const browserWorker = BrowserWorker.layer(() => dedicated);
  const platform = yield* Layer.buildWithScope(browserWorker, scope);
  const worker = yield* Effect.gen(function* () {
    // @effect-diagnostics-next-line unstableApiUsage:off -- the platform above is what provides this service.
    const workers = yield* WorkerPlatform;
    return yield* workers.spawn<WorkerEvent, WorkerRequest>(0);
  }).pipe(Effect.provide(platform));
  // `run` never returns: it buffers sends until the worker is ready, then stays
  // subscribed for the life of the scope, failing if the worker breaks.
  yield* worker
    .run((data) => Option.match(decodeEvent(data), { onNone: () => Effect.void, onSome: publish }))
    .pipe(
      Effect.catchTag("WorkerError", (error) =>
        publish(WorkerEvent.cases.Crashed.make({ message: error.message })),
      ),
      Effect.forkScoped,
    );
  const handle: AssistantWorkerHandle = {
    send: (request, transfer = []) =>
      worker
        .send(encodeRequest(request), transfer)
        .pipe(Effect.mapError((error) => new AssistantError({ message: error.message }))),
    events,
    crashed,
    nextId: Ref.getAndUpdate(requestCount, (count) => count + 1).pipe(Effect.map(String)),
  };
  return handle;
});

/** Sends a request and waits for the first event `pick` recognizes as its answer. */
const ask = <A>(
  slot: AssistantWorker["Service"],
  request: (id: string) => WorkerRequest,
  pick: (event: WorkerEvent, id: string) => Option.Option<Effect.Effect<A, AssistantError>>,
  transfer: readonly Transferable[] = [],
) =>
  Effect.scoped(
    Effect.gen(function* () {
      const worker = yield* Ref.get(slot).pipe(
        Effect.flatMap(
          Option.match({
            onNone: () => Effect.fail(new AssistantError({ message: "Turn on local AI first." })),
            onSome: Effect.succeed,
          }),
        ),
      );
      const id = yield* worker.nextId;
      // Subscribe before sending so a fast answer cannot slip past.
      const subscription = yield* PubSub.subscribe(worker.events);
      const crash = yield* Ref.get(worker.crashed);
      if (Option.isSome(crash)) return yield* new AssistantError({ message: crash.value });
      yield* worker.send(request(id), transfer);
      const answer: Effect.Effect<A, AssistantError> = PubSub.take(subscription).pipe(
        Effect.flatMap((event) =>
          Predicate.isTagged(event, "Crashed")
            ? Effect.fail(new AssistantError({ message: event.message }))
            : Option.getOrElse(pick(event, id), () => Effect.suspend(() => answer)),
        ),
      );
      return yield* answer;
    }),
  );

export const loadModel = (slot: AssistantWorker["Service"], model: LocalModel) =>
  ask(
    slot,
    () => WorkerRequest.cases.Load.make({ model }),
    (event) =>
      Predicate.isTagged(event, "Loaded") && event.model === model
        ? Option.some(Effect.void)
        : Predicate.isTagged(event, "FailedLoad") && event.model === model
          ? Option.some(Effect.fail(new AssistantError({ message: event.message })))
          : Option.none(),
  );

const answerFor =
  (tag: "Generated" | "Transcribed") =>
  (event: WorkerEvent, id: string): Option.Option<Effect.Effect<string, AssistantError>> =>
    event._tag === tag && event.id === id
      ? Option.some(Effect.succeed(event.text))
      : Predicate.isTagged(event, "Failed") && event.id === id
        ? Option.some(Effect.fail(new AssistantError({ message: event.message })))
        : Option.none();

export const generateReply = (
  slot: AssistantWorker["Service"],
  messages: readonly ChatMessage[],
  tools: readonly ToolDefinition[],
) =>
  ask(
    slot,
    (id) => WorkerRequest.cases.Generate.make({ id, messages, tools }),
    answerFor("Generated"),
  );

export const transcribeSamples = (
  slot: AssistantWorker["Service"],
  samples: Float32Array<ArrayBuffer>,
) =>
  ask(
    slot,
    (id) => WorkerRequest.cases.Transcribe.make({ id, samples }),
    answerFor("Transcribed"),
    [samples.buffer],
  );

/** What the UI hears without asking: download progress, and the worker breaking. */
type WorkerNotice = Extract<WorkerEvent, { readonly _tag: "Progressed" | "Crashed" }>;

const toNotice = (event: WorkerEvent): Option.Option<WorkerNotice> =>
  Predicate.isTagged(event, "Progressed") || Predicate.isTagged(event, "Crashed")
    ? Option.some(event)
    : Option.none();

/** What the running worker tells the app: that it started, then each notice. */
type WorkerStart = Data.TaggedEnum<{
  Started: {};
  FailedToStart: { readonly message: string };
}>;
const WorkerStart = Data.taggedEnum<WorkerStart>();
type WorkerLife = WorkerStart | WorkerNotice;

/**
 * Runs the worker for as long as the stream is consumed: starts it, puts it in
 * the `AssistantWorker` slot, says so, then relays its notices. Listening
 * starts before anyone can ask the worker for anything, so no download
 * progress or crash is missed. Closing the stream terminates the worker.
 */
export const runAssistantWorker: Stream.Stream<WorkerLife, never, AssistantWorker> = Stream.unwrap(
  Effect.gen(function* () {
    const slot = yield* AssistantWorker;
    const worker = yield* acquireAssistantWorker;
    const notices = yield* PubSub.subscribe(worker.events);
    yield* Effect.acquireRelease(Ref.set(slot, Option.some(worker)), () =>
      Ref.set(slot, Option.none()),
    );
    return Stream.succeed<WorkerLife>(WorkerStart.Started()).pipe(
      Stream.concat(
        Stream.fromSubscription(notices).pipe(
          Stream.flatMap((event) =>
            Option.match(toNotice(event), { onNone: () => Stream.empty, onSome: Stream.make }),
          ),
        ),
      ),
    );
  }).pipe(
    Effect.catch((error) =>
      Effect.succeed(
        Stream.succeed<WorkerLife>(WorkerStart.FailedToStart({ message: error.message })),
      ),
    ),
  ),
);
