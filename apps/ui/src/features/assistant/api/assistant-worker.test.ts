import { Effect, Option, Predicate, PubSub, Ref } from "effect";
import { describe, expect, test } from "vitest";
import { type AssistantWorker, generateReply } from "#features/assistant/api/assistant-worker.ts";
import type { WorkerEvent, WorkerRequest } from "#features/assistant/lib/protocol.ts";

/**
 * Stands in for the worker thread: answers each request with the events the test
 * scripted, and latches a crash the way the real subscription does.
 */
const withWorker = <A, E>(
  answer: (request: WorkerRequest) => ReadonlyArray<WorkerEvent>,
  body: (
    slot: AssistantWorker["Service"],
    sent: Ref.Ref<ReadonlyArray<WorkerRequest>>,
  ) => Effect.Effect<A, E>,
) =>
  Effect.gen(function* () {
    const events = yield* PubSub.unbounded<WorkerEvent>();
    const crashed = yield* Ref.make<Option.Option<string>>(Option.none());
    const sent = yield* Ref.make<ReadonlyArray<WorkerRequest>>([]);
    const requestCount = yield* Ref.make(0);
    const publish = (event: WorkerEvent) =>
      (Predicate.isTagged(event, "Crashed")
        ? Ref.set(crashed, Option.some(event.message))
        : Effect.void
      ).pipe(Effect.andThen(PubSub.publish(events, event)));
    const send = (request: WorkerRequest) =>
      Ref.update(sent, (requests) => [...requests, request]).pipe(
        Effect.andThen(Effect.forEach(answer(request), publish, { discard: true, concurrency: 1 })),
      );
    const service: AssistantWorker["Service"] = Ref.makeUnsafe(Option.none());
    yield* Ref.set(
      service,
      Option.some({
        send,
        events,
        crashed,
        nextId: Ref.getAndUpdate(requestCount, (count) => count + 1).pipe(Effect.map(String)),
      }),
    );
    return yield* body(service, sent);
  });

const ask = (slot: AssistantWorker["Service"]) =>
  generateReply(slot, [{ role: "user", content: "hi" }], []);

const replied = (id: string, text: string): WorkerEvent => ({ _tag: "Generated", id, text });

describe("assistant worker requests", () => {
  test("an answer for this request resolves it", async () => {
    const reply = await Effect.runPromise(
      withWorker(
        (request) =>
          Predicate.isTagged(request, "Generate") ? [replied(request.id, "hello")] : [],
        (slot) => ask(slot),
      ),
    );
    expect(reply).toBe("hello");
  });

  test("events for other requests, and progress, do not answer it", async () => {
    const reply = await Effect.runPromise(
      withWorker(
        (request) =>
          Predicate.isTagged(request, "Generate")
            ? [
                { _tag: "Progressed", model: "text", loaded: 1, total: 2 },
                replied("someone-else", "wrong"),
                replied(request.id, "right"),
              ]
            : [],
        (slot) => ask(slot),
      ),
    );
    expect(reply).toBe("right");
  });

  test("a matching failure fails the request with the worker's message", async () => {
    const error = await Effect.runPromise(
      withWorker(
        (request) =>
          Predicate.isTagged(request, "Generate")
            ? [{ _tag: "Failed", id: request.id, message: "no model" }]
            : [],
        (slot) => Effect.flip(ask(slot)),
      ),
    );
    expect(error.message).toBe("no model");
  });

  test("a request with no worker running asks to turn local AI on", async () => {
    const error = await Effect.runPromise(Effect.flip(ask(Ref.makeUnsafe(Option.none()))));
    expect(error.message).toBe("Turn on local AI first.");
  });

  test("a latched crash fails a later request without sending it", async () => {
    const run = await Effect.runPromise(
      withWorker(
        () => [{ _tag: "Crashed", message: "model died" }],
        (slot, sent) =>
          Effect.gen(function* () {
            yield* Effect.flip(ask(slot));
            const before = yield* Ref.get(sent);
            const later = yield* Effect.flip(ask(slot));
            const after = yield* Ref.get(sent);
            return { later, sentNothingMore: after.length === before.length } as const;
          }),
      ),
    );
    expect(run.later.message).toBe("model died");
    expect(run.sentNothingMore).toBe(true);
  });
});
