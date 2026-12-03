import * as Alchemy from "alchemy";
import * as AWS from "@alchemy.run/aws";
import { state } from "@alchemy.run/aws/StateStore";
import * as Effect from "effect/Effect";
import CacheApi, { Artifacts } from "./aws-service.ts";

export default Alchemy.Stack(
  "effect-turbo-cache-aws",
  {
    providers: AWS.providers(),
    state: state(),
    // Only the shell (Varlock-injected), never a stray .env file.
    secrets: Alchemy.Secrets.ProcessEnv(),
  },
  Effect.gen(function* () {
    const bucket = yield* Artifacts;
    const api = yield* CacheApi;
    return { url: api.url, bucketName: bucket.bucketName };
  }),
);
