import { Context, Data, Effect, Layer, Option, Ref, Schema, Stream } from "effect";

class MicrophoneError extends Schema.TaggedError<
  MicrophoneError,
  { readonly brand: unique symbol }
>()("MicrophoneError", { message: Schema.String }) {}

/** A live recording: the recorder plus the chunks it has produced so far. */
interface Recording {
  readonly recorder: MediaRecorder;
  readonly chunks: Blob[];
}

/**
 * Holds the live recording while the Model says the customer is speaking (or
 * being transcribed). The app's `microphone` Subscription fills and empties it.
 */
export class Microphone extends Context.Service<Microphone, Ref.Ref<Option.Option<Recording>>>()(
  "@effect-coffee-shop/web/features/assistant/api/microphone",
) {
  static readonly layer = Layer.effect(Microphone, Ref.make(Option.none()));
}

const sampleRate = 16_000;

const stopTracks = (recorder: MediaRecorder) =>
  Effect.sync(() => recorder.stream.getTracks().forEach((track) => track.stop()));

/** Asks for the microphone and starts recording; the tracks stop when the scope closes. */
const acquireMicrophone = Effect.acquireRelease(
  Effect.tryPromise({
    try: async () => navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } }),
    catch: () => new MicrophoneError({ message: "Microphone access was blocked." }),
  }).pipe(
    Effect.map((stream) => {
      const recording: Recording = { recorder: new MediaRecorder(stream), chunks: [] };
      recording.recorder.addEventListener("dataavailable", (event) =>
        recording.chunks.push(event.data),
      );
      recording.recorder.start();
      return recording;
    }),
  ),
  ({ recorder }) => stopTracks(recorder),
);

const stopped = (recorder: MediaRecorder) =>
  Effect.callback<void>((resume) => {
    if (recorder.state === "inactive") return resume(Effect.void);
    recorder.addEventListener("stop", () => resume(Effect.void), { once: true });
    recorder.stop();
  });

/** Decoding at 16 kHz lets the browser resample to what LFM3-Audio expects. */
const toSamples = (blob: Blob) =>
  Effect.tryPromise({
    try: async () => {
      const context = new AudioContext({ sampleRate });
      const audio = await context.decodeAudioData(await blob.arrayBuffer());
      await context.close();
      return audio.getChannelData(0);
    },
    catch: () => new MicrophoneError({ message: "That recording could not be read." }),
  });

/** Ends the current recording and returns it as 16 kHz mono samples. */
export const finishRecording = Effect.fnUntraced(function* (slot: Microphone["Service"]) {
  const { recorder, chunks } = yield* Ref.get(slot).pipe(
    Effect.flatMap(
      Option.match({
        onNone: () => Effect.fail(new MicrophoneError({ message: "Nothing is being recorded." })),
        onSome: Effect.succeed,
      }),
    ),
  );
  yield* stopped(recorder);
  yield* stopTracks(recorder);
  return yield* toSamples(new Blob(chunks, { type: recorder.mimeType }));
});

/** What holding the microphone tells the app: that recording started, or why it could not. */
type MicrophoneLife = Data.TaggedEnum<{
  Started: {};
  FailedToStart: { readonly message: string };
}>;
export const MicrophoneLife = Data.taggedEnum<MicrophoneLife>();

/**
 * Holds the microphone for as long as the stream is consumed: starts
 * recording, puts it in the `Microphone` slot and says so. Closing the stream
 * stops the tracks.
 */
export const holdMicrophone: Stream.Stream<MicrophoneLife, never, Microphone> = Stream.unwrap(
  Effect.gen(function* () {
    const slot = yield* Microphone;
    const recording = yield* acquireMicrophone;
    yield* Effect.acquireRelease(Ref.set(slot, Option.some(recording)), () =>
      Ref.set(slot, Option.none()),
    );
    return Stream.succeed<MicrophoneLife>(MicrophoneLife.Started()).pipe(
      Stream.concat(Stream.never),
    );
  }).pipe(
    Effect.catch((error) =>
      Effect.succeed(
        Stream.succeed<MicrophoneLife>(MicrophoneLife.FailedToStart({ message: error.message })),
      ),
    ),
  ),
);
