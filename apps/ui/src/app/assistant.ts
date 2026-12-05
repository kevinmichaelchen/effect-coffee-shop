import { Match, Option, Predicate } from "effect";
import { type AssistantState, isReady, LocalModelStatus } from "#features/assistant/lib/state.ts";
import type { LocalModel } from "#features/assistant/lib/protocol.ts";
import type { AssistantRequest, AssistantTurn } from "#features/assistant/lib/tools.ts";
import { usualDraft } from "#features/coffee-shop/lib/usual.ts";
import { AskAssistant, DetectWebGpu, LoadLocalModel, TranscribeRecording } from "#app/command.ts";
import { composerFor, patchDraft } from "#app/draft.ts";
import { type Model, menuOf, ordersOf } from "#app/model.ts";
import type { Return } from "#app/update.ts";

const withAssistant = (model: Model, change: Partial<AssistantState>): Model => ({
  ...model,
  assistant: { ...model.assistant, ...change },
});

const setStatus = (model: Model, which: LocalModel, status: LocalModelStatus): Model =>
  withAssistant(model, which === "text" ? { text: status } : { voice: status });

const statusOf = (model: Model, which: LocalModel): LocalModelStatus =>
  which === "text" ? model.assistant.text : model.assistant.voice;

const loading = LocalModelStatus.cases.Loading.make({ loaded: 0, total: 0 });

// LOADING

export const enableAssistant = (model: Model): Return =>
  Predicate.isTagged(model.assistant.text, "Loading") || isReady(model.assistant.text)
    ? { model }
    : { model: withAssistant(model, { error: Option.none() }), commands: [DetectWebGpu.make()] };

/** Switching the text model to Loading starts the worker; once it is up, the model loads. */
export const receiveWebGpu = (model: Model, isSupported: boolean): Return => ({
  model: setStatus(
    model,
    "text",
    isSupported
      ? loading
      : LocalModelStatus.cases.Failed.make({
          message: "Local AI needs WebGPU. Try a recent Chrome, Edge, or Safari 26.",
        }),
  ),
});

/** The worker is up, so the text model can load. */
export const receiveWorkerStarted = (model: Model): Return => ({
  model,
  commands: [LoadLocalModel.make({ model: "text" })],
});

export const enableVoice = (model: Model): Return =>
  isReady(model.assistant.text) &&
  !Predicate.isTagged(model.assistant.voice, "Loading") &&
  !isReady(model.assistant.voice)
    ? {
        model: setStatus(model, "voice", loading),
        commands: [LoadLocalModel.make({ model: "voice" })],
      }
    : { model };

export const receiveProgress = (
  model: Model,
  which: LocalModel,
  loaded: number,
  total: number,
): Return => ({
  model: Predicate.isTagged(statusOf(model, which), "Loading")
    ? setStatus(model, which, LocalModelStatus.cases.Loading.make({ loaded, total }))
    : model,
});

export const receiveLoaded = (model: Model, which: LocalModel): Return => ({
  model: setStatus(model, which, LocalModelStatus.cases.Ready.make({})),
});

/** A failed text model also stops the worker; turning it on again starts a fresh one. */
export const receiveLoadFailed = (model: Model, which: LocalModel, message: string): Return => ({
  model: setStatus(model, which, LocalModelStatus.cases.Failed.make({ message })),
});

/** Waiting requests already failed with the crash; the text model's failure releases the worker. */
export const receiveCrash = (model: Model, message: string): Return => ({
  model: withAssistant(abandonInteraction(model), {
    text: LocalModelStatus.cases.Failed.make({ message }),
    voice: LocalModelStatus.cases.Off.make({}),
  }),
});

// ASKING

const requestFor = (model: Model): AssistantRequest => ({
  page: Predicate.isTagged(model.route, "Staff") ? "staff" : "shop",
  prompt: model.assistant.prompt.trim(),
  menu: menuOf(model),
  draft: Option.map(composerFor(menuOf(model), model.draft), ({ draft }) => draft),
  orders: ordersOf(model),
});

export const submitPrompt = (model: Model): Return => {
  if (
    !isReady(model.assistant.text) ||
    model.assistant.isThinking ||
    model.assistant.prompt.trim().length === 0
  ) {
    return { model };
  }
  const requestId = model.assistant.requestCount + 1;
  return {
    model: withAssistant(model, {
      isThinking: true,
      pendingRequest: Option.some(requestId),
      requestCount: requestId,
      error: Option.none(),
      turn: Option.none(),
    }),
    commands: [AskAssistant.make({ requestId, request: requestFor(model) })],
  };
};

/** Only the answer to the request still pending counts; a page or account change orphans it. */
const isPending = (model: Model, requestId: number): boolean =>
  Option.contains(model.assistant.pendingRequest, requestId);

/** Draft edits apply now and keep the old draft for undo; proposals wait for a tap. */
export const receiveTurn = (model: Model, requestId: number, turn: AssistantTurn): Return => {
  if (!isPending(model, requestId)) return { model };
  const settled = withAssistant(model, {
    isThinking: false,
    pendingRequest: Option.none(),
    prompt: "",
    turn: Option.some(turn),
    undo: Option.none(),
  });
  if (!Predicate.isTagged(turn, "UpdatedDraft")) return { model: settled };
  const before = Option.map(composerFor(menuOf(model), model.draft), ({ draft }) => draft);
  return {
    model: withAssistant(
      { ...settled, draft: patchDraft(menuOf(model), model.draft, turn.patch) },
      { undo: before },
    ),
  };
};

export const receiveTurnFailed = (model: Model, requestId: number, message: string): Return => ({
  model: isPending(model, requestId)
    ? withAssistant(model, {
        isThinking: false,
        pendingRequest: Option.none(),
        error: Option.some(message),
      })
    : model,
});

export const undoEdit = (model: Model): Return =>
  Option.match(model.assistant.undo, {
    onNone: () => ({ model }),
    onSome: (draft) => ({
      model: withAssistant(
        { ...model, draft: Option.some(draft) },
        { undo: Option.none(), turn: Option.none() },
      ),
    }),
  });

/** Acting on a proposal settles the turn. */
export const settleTurn = (model: Model): Model =>
  withAssistant(model, { turn: Option.none(), undo: Option.none(), heard: Option.none() });

/**
 * Leaving the page or the account drops everything in flight: the turn, the
 * pending answer, and the microphone (setting `recording` idle releases it).
 */
export const abandonInteraction = (model: Model): Model =>
  withAssistant(settleTurn(model), {
    isThinking: false,
    pendingRequest: Option.none(),
    pendingRecording: Option.none(),
    recording: "idle",
    error: Option.none(),
  });

/** The frequency table's pick: the drink this customer has ordered most. */
export const useUsual = (model: Model): Return =>
  Option.match(usualDraft(ordersOf(model), menuOf(model)), {
    onNone: () => ({ model }),
    onSome: (draft) => ({ model: { ...model, draft: Option.some(draft) } }),
  });

// VOICE

export const startRecording = (model: Model): Return =>
  isReady(model.assistant.voice) &&
  model.assistant.recording === "idle" &&
  !model.assistant.isThinking
    ? { model: withAssistant(model, { recording: "acquiring", error: Option.none() }) }
    : { model };

/** Recording starts once the browser hands over the microphone, not on the click. */
export const receiveMicrophone = (model: Model): Return => ({
  model:
    model.assistant.recording === "acquiring"
      ? withAssistant(model, { recording: "recording" })
      : model,
});

/** Stopping while still asking for the microphone cancels; otherwise it transcribes. */
export const stopRecording = (model: Model): Return =>
  Match.value(model.assistant.recording).pipe(
    Match.when("acquiring", (): Return => ({ model: withAssistant(model, { recording: "idle" }) })),
    Match.when("recording", () => transcribe(model)),
    Match.orElse((): Return => ({ model })),
  );

/** Each recording gets an id, so a transcript that outlived its recording is recognized. */
const transcribe = (model: Model): Return => {
  const recordingId = model.assistant.requestCount + 1;
  return {
    model: withAssistant(model, {
      recording: "transcribing",
      pendingRecording: Option.some(recordingId),
      requestCount: recordingId,
    }),
    commands: [TranscribeRecording.make({ recordingId })],
  };
};

const isPendingRecording = (model: Model, recordingId: number): boolean =>
  Option.contains(model.assistant.pendingRecording, recordingId);

export const receiveRecordingFailed = (model: Model, message: string): Return => ({
  model:
    model.assistant.recording === "idle"
      ? model
      : withAssistant(model, { recording: "idle", error: Option.some(message) }),
});

export const receiveTranscriptFailed = (
  model: Model,
  recordingId: number,
  message: string,
): Return =>
  isPendingRecording(model, recordingId)
    ? receiveRecordingFailed(withAssistant(model, { pendingRecording: Option.none() }), message)
    : { model };

/** What was heard becomes the prompt, shown to the customer and sent at once. */
export const receiveTranscript = (model: Model, recordingId: number, text: string): Return => {
  if (!isPendingRecording(model, recordingId)) return { model };
  const heard = text.trim();
  const idle = withAssistant(model, { recording: "idle", pendingRecording: Option.none() });
  return heard.length === 0
    ? { model: withAssistant(idle, { error: Option.some("I didn't catch that. Try again.") }) }
    : submitPrompt(withAssistant(idle, { prompt: heard, heard: Option.some(heard) }));
};
