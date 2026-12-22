# OmniCanvas hosting

The local build stays on loopback and retains IndexedDB, SQLite and Ollama. The hosted build supports one private owner and limited guests. Guest work stays in that browser profile. It has a separate origin and data store. Use synthetic or non-sensitive inputs only. Hosting does not transfer the original profile.

## Hosted Monid

The dedicated `/api/monid` route uses server credentials, the existing guest and owner access checks, and a browser-specific random identifier. Never share this identifier. It excludes scheduling, local files and account-wide history. Use the Render environment to set `MONID_API_KEY`. Keep `MONID_MAX_USD=0`. An empty `MONID_READ_ENDPOINTS` permits only catalog discovery and schema inspection. To allow execution, review a fixed zero-dollar read and add its exact `provider:/endpoint` pair, comma-separated for multiple reads. Save and deploy. The hosted server independently enforces a zero price, validates the inputs again and rechecks the quote before sending.

Use public, non-sensitive queries. Receipts are scoped to the browser and canvas object in process memory and expire after one hour or a restart. Save useful results to a canvas table. If a run has no ID or a restart interrupts it, verify the outcome on Monid before retrying. Do not use this single-process design for paid work. The local scheduler and database stay on loopback.

## Guest sign-in

The existing **Continue as guest** button uses a restricted guest role. To associate that role with a dedicated confirmed Supabase account, set both `OMNI_GUEST_EMAIL` and `OMNI_GUEST_PASSWORD` in the Render service environment. Use a separate non-owner account, keep public registration disabled and keep these values out of Git and all `NEXT_PUBLIC_` settings. Use a strong unique password. Update the private variables and redeploy when rotating credentials.

The server validates the configured credentials with the project's Supabase Auth service. It checks the returned identity against the owner and retains only the verification outcome for up to four minutes per process. Visitors receive neither a Supabase token nor access to the shared account's files. Browser profiles keep separate workspaces. Visitors on the same browser profile can reopen prior guest work.

If only one setting is supplied or authentication fails, guest cloud access is denied. The guest button opens local tools automatically with a cloud availability notice. This fallback never grants cloud permissions. Check confirmation status and the configured project, then retry after a minute. Render requires both settings. A self-hosted preview outside Render can omit both for anonymous guest testing. Neither mode grants owner permissions.

## Configure generation

Edit the ignored .env.local, then rebuild and restart the server. The build exposes a yes/no flag for Auto availability. Provider credentials stay server-side. For Render set server secrets through Environment and redeploy. Never prefix provider keys with NEXT_PUBLIC or share them in chat.

The hosted public search route accepts only job and research queries with access checks and rate limits. It does not use the local services database. Auto cloud excludes Nebius. A manual model selection can use a separately enabled provider.

- Gemini uses GEMINI_API_KEY and GEMINI_MODEL. Enable GEMINI_FREE_ONLY=yes only after verifying a free-only eligible project without paid billing. Follow regional and audience restrictions at https://ai.google.dev/gemini-api/terms. Get a key at https://aistudio.google.com/apikey.
- Groq uses GROQ_API_KEY and GROQ_MODEL. Set GROQ_FREE_ONLY=yes only on the free plan. https://console.groq.com/keys
- Set OMNI_OPENROUTER_KEY to override the inherited OPENROUTER_API_KEY. OPENROUTER_MODEL accepts openrouter/free or a single :free model. https://openrouter.ai/settings/keys
- Nebius uses NEBIUS_API_KEY and a chat model ID in NEBIUS_MODEL. Keep NEBIUS_CREDIT_ONLY=no unless a hard trial-only spending cap is enforced on the account. https://tokenfactory.nebius.com/
- The flags attest to account settings. Software cannot verify the account billing state. Keep disabled when uncertain. Monid execution remains disabled.

Choose Auto cloud in the PromptBar to allow routing through the displayed providers in order, or select one to pin. Keys are checked on use. The route sends the current request, schema and selected form program, including any content in that program. It does not transfer files, full chat history or an entire canvas. After an interruption the next provider also receives the partial draft and restarts from the beginning. No external tool runs are repeated. Different models can still change the wording, structure or IDs. Failed output leaves the last committed tool intact. Stop aborts the pending request. Rate limits and cooldowns are in memory per server process.

## Deploy from the web folder as repository root

1. Create a free Supabase project and an invited, confirmed owner. Disable public registrations. In schema.sql replace every zero UUID with that owner's UUID and run once in the SQL editor. Keep the bucket private. Do not use the service role key. Configure Google OAuth in Supabase if desired, including the Google client credentials, callback URL and the app origin in the Supabase redirect list.
2. For the existing omnicanvas-air service, track main from the repository root with Auto-Deploy set to On Commit. Use render.yaml as a reference for a new service only. Keep the free plan and a single instance. Supply the Supabase project HTTPS URL, publishable or anon key, owner UUID and valid free model credential. The public Supabase URL and public key must be available during build. Set OMNI_ORIGIN only for a custom HTTPS origin without trailing slash. Use Node 24. The app requires NEXT_PUBLIC_OMNI_HOSTED=yes at build and runtime.
3. Confirm unauthorized owner requests fail and a guest can generate through the same-origin guest route. Verify sign-in, two-device save and reload, conflicting revision rejection, backup in omni-private, sign-out, live provider streaming, cancellation and quota handling with non-sensitive examples before use. The first workspace save inserts a row. Subsequent writes require the previous revision. On conflict download a copy before reload. Maximum workspace size is 4 MB. The storage button backs up workspace JSON only.
4. No continuous multiplayer sync, media migration, shared-device guarantees or always-on worker. Forms, rooms, local service storage and server exports remain local-only and their API routes are blocked on Render. Keep the existing loopback instance for these tools. Never expose the local build. Do not enable paid plans or automatic top-ups for a free beta.

Run npm ci, npm run check, npm run lint, npm test and npm run build. Run node tests/routing-browser.mjs against local production with a configured route. The browser test uses a fixture for generation and an isolated profile.
