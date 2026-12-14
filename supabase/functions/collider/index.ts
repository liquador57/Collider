// Supabase Edge Function entry point (Deno). Deploy with:
//   npx supabase functions deploy collider --no-verify-jwt
import { ask, categorise, explain, summarise } from "../_shared/llm.ts";
import { handle } from "./handler.ts";
import { restStore } from "./store.ts";
import { EXTRACT_JS } from "./extract_js.ts";

const env = (k: string) => Deno.env.get(k) ?? "";

const store = restStore(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));
const llmEnv = {
  geminiKey: env("GEMINI_API_KEY"),
  groqKey: env("GROQ_API_KEY"),
  geminiModel: env("GEMINI_MODEL"),
  groqModel: env("GROQ_MODEL"),
};

Deno.serve((req) =>
  handle(req, {
    store,
    token: env("COLLIDER_TOKEN"),
    extractJs: EXTRACT_JS,
    summariseFn: (article, context) => summarise(article, context, llmEnv),
    explainFn: (input) => explain(input, llmEnv),
    askFn: (input) => ask(input, llmEnv),
    categoriseFn: (input) => categorise(input, llmEnv),
  })
);
