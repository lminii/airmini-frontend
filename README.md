# Airmini Frontend

AI travel assistant. Ask about visas, flights, accommodations, travel tips. It streams responses and shows you what the AI is "thinking" as it figures out your answer.

## Why I Built This

Wanted to build something with streaming AI responses that wasn't another ChatGPT wrapper. Travel needs current data (visa rules change, flight prices move), so there is real value in combining several sources into one answer.

The frontend problems I wanted to solve were streaming text that renders as it arrives, showing what the model is doing before the answer, and rate limiting without a wall.

## Architecture

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/stack-dark.png">
  <img alt="Architecture of Airmini: the Next.js frontend on Cloudflare Workers streams chat over SSE from a FastAPI and LangGraph backend in a Cloudflare Container. The graph calls OpenAI, Neon with pgvector, Tavily web search and a visa API. Clerk and Upstash Redis serve both apps, and LangSmith collects traces." src="docs/stack.png">
</picture>

## Tech Decisions

### Vercel AI SDK for Streaming

The AI SDK gives you a `useChat` hook that handles SSE streaming out of the box. You send a message, it opens a stream to your API route, and text appears token by token.

```typescript
const { messages, input, handleSubmit, isLoading } = useChat({
  api: '/api/chat',
  body: { chat_id, trip_context }
})
```

Without this, you'd be parsing SSE events and managing message state by hand. It also handles the message history format the backend expects.

The `/api/chat` route is a proxy. It validates auth, checks rate limits, then forwards to the backend service that talks to the LLM.

### Thought Visualization

The backend doesn't only return a final answer. It streams "thought phases": what it's analyzing, what it's searching for, what knowledge it's pulling from. The frontend parses these phases and renders them as collapsible sections above the response.

Phases like:
- **Analysis**: understanding what you're asking
- **Search**: looking up current data
- **Knowledge**: pulling from the knowledge base
- **Visa**: checking visa requirements
- **Validation**: checking the answer against the sources

When the model gives you visa info, you want to know whether it checked a source or is guessing from training data. The phases show which it was.

### Trip Context

Travel questions need context. "Do I need a visa?" depends on your nationality, where you're going, and why. Instead of asking every time, there's a trip context dialog where you set:

- Nationality
- Origin/destination countries
- Travel dates
- Cabin class (for flight recommendations)
- Trip purpose

This gets sent with every message. The backend uses it to personalize responses without you repeating yourself.

Stored in component state, not the database. If you refresh, it's gone. That's intentional. Trip context belongs to one session.

### Rate Limiting with Upstash Redis

AI API calls cost money, so there are two limits.

Guests get 5 messages per 24 hours, keyed by IP. That one lives in Upstash Redis through `@upstash/ratelimit` with a fixed window, since a guest has no account to hang a counter on.

Signed-in users get 30 messages per 2-hour window. That counter lives in Clerk `publicMetadata`, updated by a server action that consumes one credit per message. It keeps the count next to the user, and the frontend can show how many messages are left from the user object it already has.

Either way, going over returns a 429 with the reset time.

### Clerk for Auth

Same as my other projects: Google OAuth and session management. The interesting bit here is using Clerk's `getToken()` in the route handler to get a JWT that the backend can verify. The backend doesn't trust the frontend; it validates the token itself.

```typescript
const { userId, getToken } = await auth();
const token = await getToken();
// Sent to the backend in the Authorization header
```

### Theme System

Nine preset themes defined in `lib/themes.ts`, with OKLCH colors. Users can also adjust border radius, scale, and layout. All stored in localStorage and applied via CSS custom properties.

```typescript
export const THEMES = [
	{ name: "Default", value: "default", colors: ["oklch(0.33 0 0)"] },
	{ name: "Underground", value: "underground", colors: ["oklch(0.5315 0.0694 156.19)"] },
	{ name: "Rose Garden", value: "rose-garden", colors: ["oklch(0.5827 0.2418 12.23)"] },
	// ...
];
```

More than an MVP needs, but theming is easy to add early and painful to retrofit.

## How Streaming Works

```
User types message
       ↓
useChatInterface hook
       ↓
POST /api/chat (Next.js API route)
       ├─ Verify Clerk session
       ├─ Check Upstash rate limit
       └─ Forward to Python backend
       ↓
Backend streams SSE
       ↓
useChat hook parses stream
       ↓
MessageList renders tokens as they arrive
```

The backend is a separate service (FastAPI + LangGraph). The frontend doesn't know anything about the LLM. It renders what comes back.

## Stuff That Was Tricky

**Streaming markdown rendering.** Markdown needs to be parsed, but the text arrives incomplete. You can't parse half a code block. react-markdown copes, but formatting flickers while a block is still open.

**Thought phases mid-stream.** The backend sends structured data (thought phases) interleaved with the response text. Pulling that out of the stream without breaking the text flow took more state than I expected.

**Rate limit UX.** I went with a soft warning at 5 remaining, then a modal when they're out. The modal shows when credits reset.

## Stack

| What | Why |
|------|-----|
| Next.js 16 + React 19 | App Router, server actions |
| Vercel AI SDK | Streaming chat |
| Clerk | Auth + JWT for backend verification |
| Upstash Redis | Guest rate limiting |
| Tailwind + shadcn/ui | Styling, theme support |
| Framer Motion | Chat UI transitions |
| Shiki | Code highlighting in responses |

## Deployment

The app runs on Cloudflare Workers through `@opennextjs/cloudflare` 1.20.6 and is served at `https://airmini.minii.dev`, a Custom Domain on the `airmini-frontend` Worker.
`wrangler.jsonc` and `open-next.config.ts` are the config files.
The adapter needs three stateful bindings, all declared in `wrangler.jsonc`: the `NEXT_INC_CACHE_R2_BUCKET` R2 bucket (`airmini-inc-cache`) for the incremental cache, the `NEXT_TAG_CACHE_D1` D1 database (`airmini-tag-cache`) for the tag cache, and the `NEXT_CACHE_DO_QUEUE` Durable Object (`DOQueueHandler`) for the revalidation queue.

```
bun run cf:build
./node_modules/.bin/opennextjs-cloudflare deploy
```

`npx` cannot resolve bun-installed shims, so the deploy has to run through `./node_modules/.bin/` or `bun run`.

`.env.production` is gitignored but has to exist at build time, since it holds the build-time `NEXT_PUBLIC_*` values: `NEXT_PUBLIC_BACKEND_URL`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL`, `NEXT_PUBLIC_CLERK_SIGN_IN_FORCE_REDIRECT_URL`, `NEXT_PUBLIC_CLERK_SIGN_UP_FORCE_REDIRECT_URL`, `NEXT_PUBLIC_GA_KEY`, `NEXT_PUBLIC_GOOGLE_CLIENT_ID`.
Runtime secrets (`CLERK_SECRET_KEY`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`) live in Cloudflare and are set with `wrangler secret put <NAME>`.
Local Worker development reads `.dev.vars`.

`patches/@opennextjs%2Fcloudflare@1.20.6.patch` is applied by bun via `patchedDependencies` and carries two changes to the adapter.
One makes `bundle-node-middleware.js` always use the `@opentelemetry/api` copy precompiled by Next.js, because the app's own copy (a transitive dependency of `ai`) is only traced as CommonJS while that bundle resolves the `module` condition.
The other sets esbuild `keepNames: true` in `bundle-server.js`, because PPR's postponed state stores minified component names and esbuild's collision renaming otherwise makes every PPR resume throw React error 419.
Both need re-checking whenever the adapter is upgraded.

`cloudflare-env.d.ts` is generated by `bun run cf:types` but excluded in `tsconfig.json`, since the workers types it pulls in make `Response.json()` return `unknown`.
