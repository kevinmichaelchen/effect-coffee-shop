import { Match, Option, Predicate, Stream } from "effect";
import { Router, Subscription } from "effect/ui";
import { runAssistantWorker } from "#features/assistant/api/assistant-worker.ts";
import { holdMicrophone, MicrophoneLife } from "#features/assistant/api/microphone.ts";
import { wantsWorker } from "#features/assistant/lib/state.ts";
import { feedFor } from "#app/feed.ts";
import { type Connection, liveOrders } from "#app/live-orders.ts";
import { Message } from "#app/message.ts";
import { type Model, viewerOf } from "#app/model.ts";
import { AppRoute } from "#app/route.ts";

const connectionFor = (model: Model): Option.Option<Connection> => {
  const viewer = viewerOf(model);
  return Option.map(feedFor(viewer, model.route), (feed) => ({
    userId: viewer.kind === "anonymous" ? "" : viewer.userId,
    feed,
  }));
};

/** The streams the Model asks for: route changes, the live orders, and the local AI's devices. */
export const subscriptions = (model: Model) => [
  Router.subscription(AppRoute, model.route, (route) => Message.ChangedRoute({ route })),
  Option.match(connectionFor(model), {
    onNone: () => undefined,
    // The deps carry the whole connection, so the stream never outlives what it watches.
    onSome: (connection) =>
      Subscription.make(
        "orders",
        [
          connection.userId,
          connection.feed._tag,
          Predicate.isTagged(connection.feed, "CustomerOrders") ? connection.feed.customerId : "",
        ],
        () => liveOrders(connection),
      ),
  }),
  // Runs the worker while the text model loads or is loaded; closing it terminates the worker.
  wantsWorker(model.assistant) &&
    Subscription.make(
      "assistantWorker",
      runAssistantWorker.pipe(
        Stream.map(
          Match.type<Stream.Success<typeof runAssistantWorker>>().pipe(
            Match.tagsExhaustive({
              Started: () => Message.AcquiredAssistantWorker(),
              FailedToStart: ({ message }) => Message.FailedAcquireAssistantWorker({ message }),
              Crashed: ({ message }) => Message.CrashedAssistantWorker({ message }),
              Progressed: ({ model, loaded, total }) =>
                Message.ReportedModelProgress({ model, loaded, total }),
            }),
          ),
        ),
      ),
    ),
  // Holds the microphone from the record click until the transcript is back.
  model.assistant.recording !== "idle" &&
    Subscription.make(
      "microphone",
      holdMicrophone.pipe(
        Stream.map(
          MicrophoneLife.$match({
            Started: () => Message.AcquiredMicrophone(),
            FailedToStart: ({ message }) => Message.FailedAcquireMicrophone({ message }),
          }),
        ),
      ),
    ),
];
