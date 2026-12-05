import { Option } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Story } from "effect/ui/testing";
import { describe, expect, test } from "vitest";
import { initialAssistant, LocalModelStatus } from "#features/assistant/lib/state.ts";
import { AssistantTurn } from "#features/assistant/lib/tools.ts";
import { AppNoDeps } from "#app/app.ts";
import { initialModel } from "#app/model.ts";
import { AskAssistant, DetectWebGpu, LoadLocalModel, TranscribeRecording } from "#app/command.ts";
import { Message } from "#app/message.ts";
import type { Model } from "#app/model.ts";
import { AppRoute } from "#app/route.ts";

const routeOf = (path: string) => Option.getOrThrow(AppRoute.parse(path));

/** The customer page, started from `model`. */
const open = (model: Model) =>
  Story.start(AppNoDeps, { route: routeOf("/shop"), theme: "light" }).given(model);

const customer = { kind: "customer", displayName: "Ada", userId: "user-1" } as const;

const latte = {
  id: "latte",
  name: "Latte",
  kind: "espresso",
  basePriceCents: 450,
  availableMilks: ["whole", "oat"],
  availableTemperatures: ["hot", "iced"],
  maxShots: 3,
} as const;

/** The composer's default latte: what the assistant's edits start from. */
const latteDraft = {
  drinkId: "latte",
  size: "medium",
  milk: "whole",
  temperature: "hot",
  shots: 1,
  quantity: 1,
  notes: "",
} as const;

const ready = LocalModelStatus.cases.Ready.make({});

const anonymous = initialModel({ route: routeOf("/shop"), theme: "light" });
const signedIn: Model = {
  ...anonymous,
  viewer: AsyncResult.success(customer),
  menu: AsyncResult.success([latte]),
};
const textReady: Model = { ...signedIn, assistant: { ...initialAssistant, text: ready } };
const voiceReady: Model = { ...textReady, assistant: { ...textReady.assistant, voice: ready } };
/** An answer is only wanted while its request is the pending one. */
const awaiting: Model = {
  ...textReady,
  draft: Option.some(latteDraft),
  assistant: {
    ...textReady.assistant,
    isThinking: true,
    pendingRequest: Option.some(1),
    requestCount: 1,
  },
};
const transcribing: Model = {
  ...voiceReady,
  assistant: {
    ...voiceReady.assistant,
    recording: "transcribing",
    pendingRecording: Option.some(1),
    requestCount: 1,
  },
};

const replied = AssistantTurn.cases.Replied.make({ text: "One oat latte coming up." });

describe("local model", () => {
  test("turning local AI on detects WebGPU, starts the worker, then loads the text model", () => {
    const s = open(anonymous)
      .send(Message.ClickedEnableAssistant())
      .expectExact(DetectWebGpu)
      .resolve(DetectWebGpu, Message.DetectedWebGpu({ isSupported: false }));
    expect(s.model.assistant.text).toEqual(
      LocalModelStatus.cases.Failed.make({
        message: "Local AI needs WebGPU. Try a recent Chrome, Edge, or Safari 26.",
      }),
    );
    expect(s.subscriptions).not.toContain("assistantWorker");
    s.send(Message.ClickedEnableAssistant())
      .expectExact(DetectWebGpu)
      .resolve(DetectWebGpu, Message.DetectedWebGpu({ isSupported: true }));
    expect(s.model.assistant.text._tag).toBe("Loading");
    // Loading is what starts the worker: its Subscription runs while the model is wanted.
    expect(s.subscriptions).toContain("assistantWorker");
    s.send(Message.AcquiredAssistantWorker())
      .expectExact(LoadLocalModel.make({ model: "text" }))
      .resolve(LoadLocalModel, Message.LoadedLocalModel({ model: "text" }));
    expect(s.model.assistant.text._tag).toBe("Ready");
    expect(s.subscriptions).toContain("assistantWorker");
  });

  test("a worker that cannot start fails the text model and stops", () => {
    const s = open({
      ...signedIn,
      assistant: {
        ...initialAssistant,
        text: LocalModelStatus.cases.Loading.make({ loaded: 0, total: 0 }),
      },
    }).send(Message.FailedAcquireAssistantWorker({ message: "No workers here." }));
    expect(s.model.assistant.text).toEqual(
      LocalModelStatus.cases.Failed.make({ message: "No workers here." }),
    );
    expect(s.subscriptions).not.toContain("assistantWorker");
  });

  test("a crash fails the text model, turns voice off and stops the worker", () => {
    const s = open(voiceReady).send(Message.CrashedAssistantWorker({ message: "GPU lost" }));
    expect(s.model.assistant.text).toEqual(
      LocalModelStatus.cases.Failed.make({ message: "GPU lost" }),
    );
    expect(s.model.assistant.voice._tag).toBe("Off");
    expect(s.subscriptions).not.toContain("assistantWorker");
  });

  test("download progress moves the bar of the model that is loading", () => {
    const s = open({
      ...signedIn,
      assistant: {
        ...initialAssistant,
        text: LocalModelStatus.cases.Loading.make({ loaded: 0, total: 0 }),
      },
    }).send(Message.ReportedModelProgress({ model: "text", loaded: 5, total: 10 }));
    expect(s.model.assistant.text).toEqual(
      LocalModelStatus.cases.Loading.make({ loaded: 5, total: 10 }),
    );
  });
});

describe("asking", () => {
  test("a prompt is sent once the text model is ready", () => {
    const s = open(textReady)
      .send(Message.ChangedAssistantPrompt({ value: "a large oat latte" }))
      .expectNone()
      .send(Message.SubmittedAssistantPrompt())
      .expectExact(AskAssistant);
    expect(s.model.assistant.isThinking).toBe(true);
    expect(s.model.assistant.prompt).toBe("a large oat latte");
    s.resolve(AskAssistant, Message.ReceivedAssistantTurn({ requestId: 1, turn: replied }));
    expect(s.model.assistant.isThinking).toBe(false);
    expect(s.model.assistant.prompt).toBe("");
  });

  test("a blank prompt sends nothing", () => {
    const s = open({ ...textReady, assistant: { ...textReady.assistant, prompt: "   " } })
      .send(Message.SubmittedAssistantPrompt())
      .expectNone();
    expect(s.model.assistant.isThinking).toBe(false);
  });
});

describe("assistant turns", () => {
  test("a draft edit applies at once, keeps the old draft, and undoes", () => {
    const s = open(awaiting)
      .send(
        Message.ReceivedAssistantTurn({
          requestId: 1,
          turn: AssistantTurn.cases.UpdatedDraft.make({
            patch: { drinkId: "latte", milk: "oat", extraShots: 1 },
            text: "Oat latte with an extra shot.",
          }),
        }),
      )
      .expectNone();
    expect(s.model.draft).toEqual(Option.some({ ...latteDraft, milk: "oat", shots: 2 }));
    expect(s.model.assistant.undo).toEqual(Option.some(latteDraft));
    expect(s.model.assistant.prompt).toBe("");
    s.send(Message.ClickedUndoAssistantEdit()).expectNone();
    expect(s.model.draft).toEqual(Option.some(latteDraft));
    expect(Option.isNone(s.model.assistant.undo)).toBe(true);
  });

  test("a proposed order waits for the customer's tap", () => {
    const proposed = AssistantTurn.cases.ProposedPlaceOrder.make({
      text: "Ready to send this to the baristas?",
    });
    const s = open(awaiting)
      .send(Message.ReceivedAssistantTurn({ requestId: 1, turn: proposed }))
      .expectNone();
    expect(s.model.assistant.turn).toEqual(Option.some(proposed));
    expect(s.model.assistant.isThinking).toBe(false);
    expect(s.model.isPlacingOrder).toBe(false);
    expect(s.model.draft).toEqual(Option.some(latteDraft));
  });
});

describe("voice", () => {
  test("holding the microphone is a Subscription that runs from the click to the transcript", () => {
    const s = open(voiceReady);
    expect(s.subscriptions).not.toContain("microphone");
    s.send(Message.ClickedStartRecording());
    expect(s.model.assistant.recording).toBe("acquiring");
    expect(s.subscriptions).toContain("microphone");
    s.send(Message.AcquiredMicrophone());
    expect(s.model.assistant.recording).toBe("recording");
    s.send(Message.ClickedStopRecording()).expectExact(
      TranscribeRecording.make({ recordingId: 1 }),
    );
    expect(s.model.assistant.recording).toBe("transcribing");
    expect(s.subscriptions).toContain("microphone");
    s.resolve(TranscribeRecording, Message.ReceivedTranscript({ recordingId: 1, text: "a latte" }));
    expect(s.subscriptions).not.toContain("microphone");
  });

  test("a transcript becomes the prompt and is sent at once", () => {
    const s = open(transcribing)
      .send(Message.ReceivedTranscript({ recordingId: 1, text: "a latte" }))
      .expectExact(AskAssistant);
    expect(s.model.assistant.heard).toEqual(Option.some("a latte"));
    expect(s.model.assistant.prompt).toBe("a latte");
    expect(s.model.assistant.recording).toBe("idle");
    expect(s.model.assistant.isThinking).toBe(true);
  });

  test("an empty transcript asks the customer to try again", () => {
    const s = open(transcribing)
      .send(Message.ReceivedTranscript({ recordingId: 1, text: "  " }))
      .expectNone();
    expect(s.model.assistant.error).toEqual(Option.some("I didn't catch that. Try again."));
    expect(s.model.assistant.prompt).toBe("");
    expect(Option.isNone(s.model.assistant.heard)).toBe(true);
    expect(s.model.assistant.recording).toBe("idle");
  });

  test("a blocked microphone says so and stops recording", () => {
    const s = open({
      ...voiceReady,
      assistant: { ...voiceReady.assistant, recording: "acquiring" },
    }).send(Message.FailedAcquireMicrophone({ message: "Microphone access was blocked." }));
    expect(s.model.assistant.recording).toBe("idle");
    expect(s.model.assistant.error).toEqual(Option.some("Microphone access was blocked."));
  });
});

describe("stale work", () => {
  test("an answer to an abandoned request changes nothing", () => {
    const s = open(awaiting).send(Message.ChangedRoute({ route: routeOf("/staff") }));
    expect(s.model.assistant.isThinking).toBe(false);
    expect(Option.isNone(s.model.assistant.pendingRequest)).toBe(true);
    s.send(
      Message.ReceivedAssistantTurn({
        requestId: 1,
        turn: AssistantTurn.cases.UpdatedDraft.make({ patch: { milk: "oat" }, text: "" }),
      }),
    );
    expect(s.model.draft).toEqual(Option.some(latteDraft));
    expect(Option.isNone(s.model.assistant.turn)).toBe(true);
  });

  test("leaving the page releases the microphone and ignores its late transcript", () => {
    const s = open(transcribing).send(Message.ChangedRoute({ route: routeOf("/staff") }));
    expect(s.model.assistant.recording).toBe("idle");
    expect(s.subscriptions).not.toContain("microphone");
    s.send(Message.ReceivedTranscript({ recordingId: 1, text: "a latte" })).expectNone();
    expect(s.model.assistant.prompt).toBe("");
  });

  test("a transcript from an earlier recording does not answer for a newer one", () => {
    const s = open({
      ...transcribing,
      assistant: { ...transcribing.assistant, pendingRecording: Option.some(2), requestCount: 2 },
    })
      .send(Message.ReceivedTranscript({ recordingId: 1, text: "cancel everything" }))
      .expectNone();
    expect(s.model.assistant.recording).toBe("transcribing");
    expect(s.model.assistant.prompt).toBe("");
    s.send(Message.FailedTranscript({ recordingId: 1, message: "old failure" }));
    expect(s.model.assistant.recording).toBe("transcribing");
  });

  test("recording starts when the microphone arrives, and Stop before that cancels", () => {
    const s = open(voiceReady).send(Message.ClickedStartRecording());
    expect(s.model.assistant.recording).toBe("acquiring");
    s.send(Message.ClickedStopRecording()).expectNone();
    expect(s.model.assistant.recording).toBe("idle");
    s.send(Message.ClickedStartRecording()).send(Message.AcquiredMicrophone());
    expect(s.model.assistant.recording).toBe("recording");
  });
});

const { label, role } = HtmlLocator;

const show = (model: Model) =>
  HtmlScene.start(AppNoDeps, { route: routeOf("/shop"), theme: "light" }).given(model);

describe("shop page", () => {
  test("signed-in customers are offered local AI", () => {
    show(signedIn)
      .expect(role("button", { name: "Turn on local AI" }))
      .toExist()
      .click(role("button", { name: "Turn on local AI" }))
      .expectExact(DetectWebGpu);
  });

  test("once the text model is ready, the assistant offers a prompt field", () => {
    show(textReady)
      .expect(label("Ask the assistant"))
      .toExist()
      .type(label("Ask the assistant"), "a latte")
      .submit(label("Ask the assistant"))
      .expectExact(AskAssistant);
  });

  test("a proposed order is placed only on the customer's tap", () => {
    show({
      ...textReady,
      assistant: {
        ...textReady.assistant,
        turn: Option.some(AssistantTurn.cases.ProposedPlaceOrder.make({ text: "Send it?" })),
      },
    })
      .expect(role("button", { name: "Place order" }))
      .toExist()
      .expect(role("button", { name: "Dismiss" }))
      .toExist();
  });
});
