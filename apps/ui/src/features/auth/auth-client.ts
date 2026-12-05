import { Client } from "@yielded/auth";
import { PasskeyBrowser, layer as passkeyBrowserLayer } from "@yielded/auth-simplewebauthn/Browser";
import { CoffeeAuthApi, Registration } from "@effect-coffee-shop/coffee-auth/contract";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Predicate from "effect/Predicate";
import * as ManagedRuntime from "effect/ManagedRuntime";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import { SecureRandom } from "effect/crypto";

const AuthClient = Client.make(CoffeeAuthApi, { baseUrl: window.location.origin });
const runtime = ManagedRuntime.make(
  Layer.mergeAll(AuthClient.layerFetch, passkeyBrowserLayer, SecureRandom.layerWebCrypto),
);

class AuthenticationIncomplete extends Schema.TaggedError<
  AuthenticationIncomplete,
  { readonly brand: unique symbol }
>()("AuthenticationIncomplete", {}) {}

const flow = SecureRandom.SecureRandom.use((random) =>
  Effect.map(
    Effect.all([random.uuidV4(), random.uuidV4()], { concurrency: 1 }),
    ([flowId, commandId]) => ({
      flowId,
      commandId,
      profileId: "default",
    }),
  ),
);
const signIn = Effect.fn("CoffeeAuth.signIn")(function* () {
  const { auth } = yield* AuthClient;
  const browser = yield* PasskeyBrowser;
  const ids = yield* flow;
  const started = yield* auth.signIn(ids);
  const response = yield* browser.authenticate({ started, mediation: "required" });
  yield* auth
    .completeSignIn({ flowId: response.flowId, response: Redacted.value(response.response) })
    .pipe(
      Effect.filterOrFail(
        (result) => Predicate.isTagged(result, "Authenticated"),
        () => new AuthenticationIncomplete(),
      ),
    );
});

const register = Effect.fn("CoffeeAuth.register")(function* (displayName: string) {
  const registration = yield* Schema.decodeEffect(Registration)({ displayName });
  const { auth } = yield* AuthClient;
  const browser = yield* PasskeyBrowser;
  const ids = yield* flow;
  const started = yield* auth.register({ ...ids, registration });
  const response = yield* browser.register(started);
  yield* auth.completeRegistration({
    flowId: response.flowId,
    response: Redacted.value(response.response),
  });
  // Registration proves enrollment; a fresh assertion establishes the session.
  yield* signIn();
});

const signOut = Effect.fn("CoffeeAuth.signOut")(function* () {
  const { auth } = yield* AuthClient;
  yield* auth.signOut();
});

const run = async <E extends { readonly _tag: string }>(
  operation: Effect.Effect<void, E, Effect.Services<ReturnType<typeof register>>>,
) =>
  runtime.runPromise(
    operation.pipe(
      Effect.match({
        onSuccess: () => ({ ok: true, message: "" }),
        onFailure: (error) => ({
          ok: false,
          message: Predicate.isTagged(error, "SchemaError")
            ? "Enter a name between 1 and 80 characters."
            : "Sign-in could not be completed. If you just created a passkey, choose Sign in to finish.",
        }),
      }),
    ),
  );

export const authClient = {
  register: async (displayName: string) => run(register(displayName)),
  signIn: async () => run(signIn()),
  signOut: async () => run(signOut()),
};

if (import.meta.hot)
  import.meta.hot.dispose(() => {
    void runtime.dispose();
  });
