# OmniCanvas

[![Open OmniCanvas](https://img.shields.io/badge/Open-OmniCanvas-11685c)](https://omnicanvas-air.onrender.com/)
[![Release branch](https://img.shields.io/badge/branch-main-24292f?logo=github)](https://github.com/Sury2797/Omni-Canvas/tree/main)
![Node.js 24](https://img.shields.io/badge/Node.js-24-336633?logo=nodedotjs)
![Next.js 16](https://img.shields.io/badge/Next.js-16-111111?logo=nextdotjs)
![React 19](https://img.shields.io/badge/React-19-234456?logo=react)

Describe a tool in your own words, use it on the canvas, then select it to ask for a change. OmniCanvas streams an OpenUI description into a renderer that checks each component and expression. Inputs update calculations and plots in the browser without a new model request for every edit.

[Try the hosted app](https://omnicanvas-air.onrender.com/) · [Local setup](#run) · [Publish changes](#publish-changes) · [Hosting guide](HOSTING.md) · [Tests](#verify) · [Extension API](#air-extensions)

## Product demo

[![OmniCanvas demo cover showing the running calculator and museum label composer. Powered by OpenUI.](docs/media/omnicanvas-demo-cover.jpg)](docs/media/omnicanvas-demo.mp4?raw=true)

[Watch the 60-second demo (MP4)](docs/media/omnicanvas-demo.mp4?raw=true). Watch OpenUI build a quote calculator and add a deposit without losing the inputs. Then follow a job search into a linked Kanban board, queue two YouTube videos and copy a museum label.

## First canvas

1. Open the app and choose **Open free workspace**. Check the model picker for **Auto cloud**. Use non-sensitive prompts.
2. Try “I weave ribbon at 15 cm an hour. Give me editable speed and hours, show total length and plot the first eight hours.”
3. Set the duration to 4 hours. Look for 60 cm. Change the speed to 20 and check for 80 cm. Select the tool and ask “Add a field for waste percentage and show usable length.”
4. Wait for the save indicator, then reload in the same browser profile. A new tab on the canvas can hold a separate task.

The model decides how to compose supported controls. It can make mistakes or ask a question. Check formulas before relying on them. **Local** handles built-in operations without a cloud model. It cannot generate arbitrary new interfaces by itself.

| Mode | Workspace | What to expect |
| --- | --- | --- |
| Free workspace | Browser storage on the site origin | Limited cloud generation, canvas edits and reloads |
| Hosted owner | Private Supabase workspace | Sign-in, revision checks and workspace backup |
| Local server | Browser storage and local SQLite | Full local tools, optional Ollama and configured cloud providers |

Free generation allows six requests per network and 30 per server process over a rolling 24 hours. The process allows four per minute with a ten-second cooldown per network. Limits reset on process restart. A shared network can exhaust its allowance. You can keep editing existing controls while waiting. See [Render deployment behavior](https://render.com/docs/deploys) and [free instance spin-down](https://render.com/docs/free) if the first visit takes time.

## Personal API keys

Open **Settings → Bring your own key (BYOK)**. Choose Gemini, Groq, OpenRouter or Nebius. Confirm the model ID with your provider, enter your key and check the billing acknowledgement. Choose **Use my … key**. The picker shows **My** before the provider name. Credentials are checked on the first real request. Only use a trusted deployment and an account with paid billing disabled.

The key stays in the tab’s memory and travels through the OmniCanvas server to the chosen provider for generation. It is excluded from canvas data, exports and browser storage. The personal route uses one model with no fallback or automatic model repair. Free plan limits still apply. OpenRouter accepts `openrouter/free` or a `:free` model. Nebius requires a model ID. Switch models to pause use, or choose **Forget key and switch to Local** to remove it. Reloading clears the key and returns a personal selection to Local.

## Live charts and dividers

Try “Compare this week’s three greenhouse harvests with editable weights, a donut chart of their shares and a dashed divider before the total.” Change a weight to update the view. Use a line chart for ordered observations, columns for comparisons and a function plot for continuous formulas.

| OpenUI statement | Behavior |
| --- | --- |
| `Chart("Harvest","east\|west","donut")` | Shows nonnegative parts of a positive total with values and percentages |
| `Chart("Readings","start\|end","line")` | Connects ordered measurements |
| `Chart("Change","before\|after","columns")` | Compares signed values on a shared scale |
| `Border("Summary","dashed")` | Separates related controls with a labeled solid, dashed or double rule |

Charts reference two to ten distinct earlier numeric fields or formulas. The renderer validates generated statements and updates charts locally. It cannot run arbitrary model code or fetch unspecified live feeds.

The locally bundled [provider assets](public/providers) use [Nebius](https://thesvg.org/icon/nebius), [Groq](https://thesvg.org/icon/groq), [Gemini](https://thesvg.org/icon/gemini), [OpenRouter](https://openrouter.ai/brand) and [Ollama](https://devicons.io/search/?q=ollama&icon=ollama) marks for identification. The cloud symbol is original. Local tools run in the browser even without Ollama installed.

## Publish changes

Use **main** in this repository for releases. The application lives at the repository root. Keep a single working clone and leave provider keys in the server environment or an ignored local file.

```sh
git clone https://github.com/Sury2797/Omni-Canvas.git
cd Omni-Canvas
npm ci
```

For later changes, start with a clean working tree and run `git pull --ff-only origin main` before editing. Run each check below and stop on a failure.

```sh
npm run check
npm run lint
npm test
npm run build
git status --short
git add -p
git diff --cached --check
git diff --cached --stat
git commit -m "Describe what changed"
git push origin main
```

Stage new files explicitly with `git add -- path/to/file`. Review the staged diff before committing. Keep .env.local, .data, credentials and generated output private.

In the existing **omnicanvas-air** service, select **Settings → Build & Deploy → Branch → main** and **Auto-Deploy → On Commit**. After a push, match the commit in **Events** with GitHub. Wait for **Live** and repeat the first canvas test in a private window. Use **Manual Deploy → Deploy latest commit** only if the expected deployment did not start. Avoid creating another service from the Blueprint.

If a release breaks the site, use the previous successful deploy in Render for immediate recovery. Check auto-deploy settings after rollback. Revert the faulty commit on main, retest and push the fix. For a merge commit, confirm the parent you need to keep before using `git revert -m 1`. Never force-push a shared release branch.

| Symptom | Check |
| --- | --- |
| Only Local appears | Check server credentials and free-provider flags in [HOSTING.md](HOSTING.md), redeploy and open the picker again. |
| An old calculator appears | Verify the deployed commit, reload, select Auto cloud and ask in a fresh canvas with no object selected. |
| Generation stops | Wait for the cooldown, check provider availability and shorten the prompt. The last accepted tool stays usable. |
| A workspace looks empty | Check free versus owner, browser profile, hostname and port before clearing any data. |

## How it works

| Source | Responsibility |
| --- | --- |
| `app/page.tsx` | Canvas, tabs, prompt routing and edit lifecycle |
| `app/api/generate/route.ts` and `lib/cloudRouter.ts` | Model discovery, provider selection and streaming |
| `lib/program.ts` and `components/Form.tsx` | Validate and render generated interfaces |
| `lib/plot.ts` and `components/FunctionPlot.tsx` | Sample expressions and inspect curves |
| `lib/workspace.ts` | Browser persistence and pending edit recovery |
| `tests/` | Unit, browser and opt-in live checks |

## From a question to a working table

1. Choose a source from **+** in an empty composer, or try `Find links and papers about urban gardening`. Both searches share one canvas. You can also ask for different topics in one command.
2. Select **Search** under the source you want to contact. For a single-topic search, try `Add videos on the same topic`. More complex requests can use the selected model to compose a custom OpenUI sheet.
3. Select results by number. **Save to table** keeps a dated snapshot with links and editable notes. Without a selection the table includes all displayed results. A later refresh leaves the saved table alone.
4. To ask the model about the evidence, type a question into the composer without submitting it. Choose **Use in prompt** on selected results. Review the titles and excerpts, then send. Only the draft goes to the model. A link alone gives the model no access to the article.

Paste a YouTube video URL and press **Play video** to load the embedded player. Use **Watch on YouTube** if embedding is restricted. Paste another public HTTPS address to open the page reader. Click **Read pages** to use the public reader. Switch the connection to **Direct from browser** to avoid sending URLs to the reader service. You can also import a saved copy.

Auto cloud switches to another available free route if the first stays silent for 15 seconds. A stream that starts producing text keeps its original completion window. Personal keys stay on the chosen provider.

## Public lookups

Try `Find videos about space` or `What's the weather in London?`. Review the editable terms, then press **Search**. No AI key is needed for these commands.

| Command | What opens |
| --- | --- |
| `/videos space` | Internet Archive movies with source links and click-to-load players |
| `/youtube jazz piano` | A YouTube search link. Results open on YouTube |
| `/links Saturn` | Ranked Wikipedia results with available excerpts and article links |
| `/papers solar cells` | Crossref publications and DOI links |
| `/github charts` | Public repositories, descriptions and star counts |
| `/weather Lisbon` | Current temperature, humidity and wind from [Open-Meteo](https://open-meteo.com/). Check the matched city |
| `/rates EUR` | Latest published daily exchange rates from Frankfurter |

OpenUI can combine up to four `Lookup(label, source, query)` blocks with other controls. Each search sends the visible terms directly from your browser to the named source. The model never receives search results automatically. Search terms in a generated layout are part of the saved canvas. Temporary edits, results and refresh preferences reset on reload. **Refresh every 5 min** runs while the component is mounted and the page is visible. Stop cancels the current read and disables scheduled refresh. A failed refresh keeps the previous result and its time. Provider limits, browser policies and media restrictions can affect availability. A generated Lookup can combine up to four earlier public text, number or choice inputs. Try “Build a paper finder with editable topic and region fields. Search for the topic in the region on both Crossref and Wikipedia.” Changing a linked input clears results from the previous search. Read the full terms in the dashed preview before sharing them. Click Search for each request. Automatic refresh stays off for field-bound searches.

## Browse and transcribe

- Enter `/browse https://example.org`, check the visible address and click **Read pages**. Expand **Follow a link** to load another page. Each read adds a dated snapshot. Compare versions, turn tables into a board or use the first 640 characters in a prompt. Search results from Wikipedia, Crossref and GitHub also open in the reader.
- Public reader sends the URL to OmniCanvas. It reads public HTML over HTTPS on port 443 with IPv4, no cookies, scripts or login, up to three redirects and 1 MB per page. Avoid private URLs and sensitive query strings. Some sites require JavaScript or reject automated requests. Use exported HTML for those pages. The server allows four simultaneous reads and 30 per minute per process.
- Enter `/transcribe` or choose **Transcribe media** in the composer. Select the spoken language first. Choosing a permitted recording starts [Whisper Tiny](https://huggingface.co/Xenova/whisper-tiny) in a browser worker. The first run downloads model weights from Hugging Face. The browser decodes the clip locally. Use up to 15 minutes and 100 MB, with audio supported by your browser. Try AAC in MP4, WebM, WAV or MP3. Transcription speed and accuracy vary with device, language and recording quality.
- Search captions, jump by time and download SRT or VTT. Save a note before closing to keep the transcript in your workspace. A signed-in workspace may sync that note. **Use excerpt in prompt** copies up to 850 characters of the filtered transcript into an editable draft. Sending that draft shares it with your selected model. No audio goes to the model provider. Embedded players do not expose their audio. Supply an authorized local file.
- A generated sheet can combine `Transcript("Interview")` with notes, calculations, logs and other controls. The speech runtime files in `public/speech` are generated from pinned npm packages before development and production builds. Keep the worker and prebuild script in source control.


Run `node tests/browse-live.mjs` with BASE_URL set to a local-mode server or the hosted site. Set SPEECH_CLIP to a local speech sample saying “The library opens at nine in the morning. Remember to bring your notebook and a pencil.” to include recognition and export checks. Set ROOM_SPEECH=1 with the same clip on a local-mode server at 127.0.0.1 to check that an imported track pauses for captions and reopens with them saved. Keep Captions open during transcription.

Run `node tests/bindings-browser.mjs` against a hosted-mode preview on 127.0.0.1 with BASE_URL set. This uses a controlled model stream and a real Wikipedia search. For a live check, set BASE_URL to https://omnicanvas-air.onrender.com and OMNI_LIVE_FREE=1. This sends two synthetic prompts and uses the shared free allowance.

Run `node tests/guest-composition.mjs` on a loopback hosted preview for free workspace recovery, keyboard entry, multi-field search, stale results and reload. It uses a controlled AI response and real public search. See [hosting](HOSTING.md) for optional sign-in with the configured free account.

Run `node tests/context-browser.mjs` and `node tests/public-lookup.mjs` against a hosted-mode preview on port 3262 with Chrome and network access.

## Run

From the repository root run `npm ci` on first setup. For the current local workspace use `npm run build:local` then `npm run start:local`. Open http://127.0.0.1:3211. These commands isolate the local build in .next-local and keep the hosted guest preview separate. Stop the local server before rebuilding. For development use `npm run dev` on port 3210, which has separate browser storage.

Keep credentials in the ignored .env.local file as described in HOSTING.md. With the local server running, use `npm run check:ai` to compare the model menu with local configuration and check provider metadata using the server credentials. This contacts the configured providers without sending prompts. To test free routes with a synthetic form request, run `npm run check:ai -- --live`. This uses provider quota and skips Nebius generation. For a live Chrome creation, model switch, edit and reload check use `node tests/cloud-ui-live.mjs --switch`.

Choose Auto cloud or a named provider in the prompt bar for online generation. Local runs built-in operations. Installed Ollama models appear separately when Ollama is listening on 127.0.0.1:11434. Auto cloud excludes Nebius.

## Creating and refining an interface

Describe the outcome in the prompt. The app has no tool catalogue or slash shortcuts. A leading slash stays part of the prompt. The plus button attaches files or selects an existing object. With an AI provider selected, creation requests go to the model, including short requests such as “make a form”. If a detail is missing, answer the follow-up in the same prompt. Select an object to refine it or start a new canvas for a separate task.

An OpenUI sheet can combine ordered sections, fields, conditional controls, live calculations, comparisons, meters, copyable text and an entry log. A log stores up to 200 snapshots with the canvas and supports JSON export. It never submits them to an outside service. Saved inputs and entries stay out of generation requests. The preview renders validated statements as they arrive. New inputs can be filled before completion. Saving an entry and copying a generated result require the final validated layout. An edit that would lose an answer or change a required field needs review. An interrupted edit leaves the working version intact.

Try these paths in the prompt.

- With a configured model, ask for a running calculator with distance in kilometers, time in minutes, pace and speed. Enter 5 and 25. Ask to add duration in seconds. Check the formulas by expanding the results. Generated calculations need human review before consequential use.
- Describe the columns of an editable table, add a row, then ask to add a column. Only the column names are needed for the edit. Attach a small JSON object for a local typed editor or CSV for a board.
- Enter `2 + 0`, then `make it an editable calculator`. Edit a value, drag the header, create a tab and return.
- Import a CSV containing Item and Stock columns. Ask how many are below the stock threshold. Draft an order, switch to Kanban or link a chart. A downloaded order is a draft.
- Enter `Open listening room`. Under Share, create a guest link and open it in a separate browser profile on the same machine. Request a track. Approve under Requests and apply a cooldown. Create a separate remote link, then revoke it when done. Links carry access in their fragment. Keep them private.
- In the listening room, open Captions and import a permitted SRT or WebVTT file. Choose Study chapters to group cues by pauses and time, search for a topic, jump to an excerpt and save review progress per transcript. The chapter boundaries are suggestions. For an imported local track choose Transcribe track to generate timed captions. There is no visual scene analysis. SRT and VTT downloads include all cues even while a search is active.
- In the room, choose Compare for two local video files. B follows A plus the offset in seconds. Only one audio source can be enabled at a time. Resync realigns the streams after a stall. The two files remain in this browser profile. The comparison test uses FFmpeg to prepare synthetic media.
- Create a survey, test the conditional questions, then create a link for a separate local profile. Use synthetic records. Revoke the link when done.
- Use the public jobs and research tools for external reads. Review the query before proceeding. Coverage varies. No result count or eligibility is guaranteed.

## Data and boundaries

Keep the same browser profile, protocol, hostname and port. The canvas and local assets use IndexedDB and browser storage. Forms, rooms, service operations and monitors use SQLite under .data relative to this directory. A workspace export alone cannot restore every file, server record or capability. Preserve the browser profile and back up .data with the server and monitor stopped. Treat all backups as private. Chrome profiles on different origins have separate workspaces.

Wait for Saved locally before closing the browser. When a page navigates during a write, OmniCanvas tries to preserve the pending revision in that tab's session storage and reconcile it on reload. Storage quotas, process crashes and closing the tab can prevent recovery. If another window has saved changes, use Download backup in the older window before reloading. Keep one editing window open per workspace. This version uses the original v1 storage format with an optional writer ID. Back up the profile and .data before switching versions.

Keep the local build on loopback. It has no account isolation. Hosted access uses a separate configuration. Phone dimensions can be tested locally. A physical phone cannot use the laptop's loopback URL. Do not expose the server publicly. Calendar files do not write events to a provider. Imported mail and HTML are snapshots. Drafting does not send mail, place orders or publish content.

## Optional services

The model picker shows the active route. A fresh workspace defaults to Auto cloud when a free route is configured at build time. Free workspaces also check available models at startup. Saved model choices persist. With Local selected, choose a model or use Continue with Auto cloud for generative requests. A compatible Ollama model on 127.0.0.1:11434 is another option. Keep secrets out of prompts and field labels. Generation may send the prompt, relevant preceding exchange, selected OpenUI layout or column names to configured providers. Local arithmetic needs no provider.

OpenUI Lang and Renderer share a typed component registry. Only validated fragments enter the preview. Stop cancels the draft. Interrupted edits preserve the saved tool. The cloud router can request one repair of invalid output. Changing models does not resubmit the request. Existing documents retain support for legacy schemas.

### Monid on the canvas

Type **Open Monid**, or choose **Monid** in a job or research panel. Enter a public search description and select **Discover tools**. Choose a tool to inspect its live price and editable inputs. Review a permitted lookup, approve the exact request once, then open the verified rows as a table. Discovery and inspection alone never run the tool.

Hosted requests require an owner session or the restricted free workspace. Set `MONID_API_KEY` privately on Render. Hosted execution is restricted to zero-dollar fixed-price reads listed in `MONID_READ_ENDPOINTS`, even if the local per-call cap is higher. A key alone enables discovery and inspection. Check [hosting](HOSTING.md) for receipt lifetime and deployment checks.

Monid execution is disabled by default. Keep server secrets out of the browser. See .env.example for the zero budget and endpoint allowlist. Do not enable spending without authorization. Use `node tests/monid-browser.mjs` with `BASE_URL` set to a hosted preview for fixtures or the public Render URL for live discovery and inspection. Run `npm run monitor` in a separate process for scheduled checks while the computer is awake. Stop schedules in the app and use Ctrl+C to stop the process.

## Verify

`node tests/generative.mjs` and `node tests/composition.mjs` use controlled streaming data unless OMNI_LIVE_FREE=1 is explicitly set. The live option sends synthetic calculator or quote tracker requests through Auto cloud. Use a separate loopback server and verify free-only routing first. OMNI_PUBLIC_READS=1 enables external reads in tests/services.browser.test.ts. Use BASE_URL to select the test server.

Run `npm run check`, `npm run lint`, `npm test` and `npm run build`. With Chrome installed and the app running, use `npm run regression`. BASE_URL overrides the default loopback origin. Tests write screenshots to ../qa/evidence and create temporary demo records in local storage. Use an isolated copy for testing. The recording script uses Chrome, FFmpeg with drawtext and Windows Arial, and defaults to port 3211. Set BASE_URL if needed.

This is an engineering preview. Review npm audit and resolve outstanding transitive advisories before deployment. No credentials, live database, QA screenshots or private planning files belong in a source release.

## React Bits in the workspace

The pinned free TS-TW inventory has 239 entries. Of these, 226 are named treatments or controls and 13 are wired to the host. The export drawer uses Folder, Counter and AnimatedList. PromptBar, StatusMark, LatticeLoader, CallChip, ThoughtLine, SignalOrb, RefineFrame, WarmTooltip, ContextMeter and SwipeToast serve the composer, status and service flows. Private camera capture and upstream sample media are disabled. VoicePill checks microphone level only on explicit activation. Browser and device permissions still apply.

Use Ctrl+K to focus the composer. Type / to pick a tool, @ to select an existing object, Shift+Enter for a new line. The plus menu accepts local CSV, JSON, Markdown and text under 2 MB. With a form selected, try `Add radio buttons "Shift" "Day" "Night"`. Under Fields, change the control to RubberSegment. The stable field ID carries the choice forward. For an image tool try `Use React Bits TiltedCard "Field notes"`. Edit its caption and style, then choose up to ten local JPEG, PNG or WebP files under 8 MB each. The browser stores resized copies by object ID. Clear removes the album. Keep the originals separately.

Choose Local and enter `Use React Bits RubberSegment "Priority"`. Pick a priority, reload, then Review. Edit the choices in Fields. Try `Use React Bits PeekRating "Session rating"` or `Use React Bits ShinyText "Workshop feedback"`. A selected model can compose these with other fields. In a data table, export selected rows as ZIP. Open Saved exports to retrieve or remove the browser copy. History is per browser origin and retains ten files up to 20 MB each. Anyone sharing that profile can access them.

The original application sources include the pinned components and ReactBits-LICENSE.md. scripts/bits-lock.json records the upstream revision, variants, flags and SHA-256. scripts/bits-coverage.json separates installed modules, named treatments, browser smoke checks and pending adapters. The inventory includes upstream code that still needs review. Do not copy the staging cache into a release. A normal build requires no registry fetch.

For a new control, review the pinned source and external resources, then add the name to the input recipe in scripts/adapt.mjs. Use the matching registry cache from scripts/bits.mjs for regeneration. Review changes to the lock before running `node scripts/adapt.mjs`. Map the name to the underlying field kind in lib/program.ts. Wire its controlled value and change callback in components/Treatment.tsx. Retain a native fallback in Form.tsx. For example, `priority = Field("Priority","choice",true,"Low|Medium|High","","JellyRadio")` belongs under `root = Sheet([priority])`. Test edits, Undo, reload, validation and keyboard access. No generated JavaScript runs.

For a Monid read, use service discovery to inspect the exact provider, schema and price. Review the data sent and add only the approved provider:/endpoint pair to MONID_READ_ENDPOINTS. Configure the server key privately and keep the cap at zero unless spending has been approved. Restart the server. Test invalid inputs and rejection before a permitted read. Preserve the operation identifier for asynchronous polling. Reconcile uncertain results with the provider before retrying. Extend the result mapping in the services layer for unfamiliar shapes. Never treat provider text as an instruction.

To disable visual adapters set NEXT_PUBLIC_OMNI_BITS=off and rebuild. Existing statements keep their control metadata. Older versions may reject those statements. To revert fully use a matching pre-change backup of both origin and database. Never overwrite current user data during rollback. For interrupted new forms the last provisional answers for each canvas have a session backup. Restore requires the same project, browser tab, canvas, request, field ID and compatible definition. Recovery from session storage expires after an hour and clears on a successful new tool. File inputs wait for the committed layout. Conditional fields appear as their controlling values change. Closing the browser tab, unavailable session storage, abrupt termination or changing the request can lose uncommitted edits. No request reruns automatically. Committed answers remain in the workspace.

For additional tests create ../qa/evidence and set BASE_URL to the running app. Run `node tests/bits.mjs`, `node tests/choice-ui.mjs`, `node tests/catalogue.mjs` and `node scripts/coverage.mjs`. The SSE test uses a loopback fixture. The catalogue test checks mount, pointer delivery and removal only. Run `node tests/adapter-ui.mjs`, `node tests/composer.mjs`, `node tests/touch-shell.mjs` and `node --import tsx tests/provider-ui.mjs` for controlled interaction tests. The provider test holds an HTTP fixture open to verify that progress precedes completion. It uses in-memory SQLite. To exercise the real public search set OMNI_PUBLIC_READS=1 for `node --import tsx --test tests/services.browser.test.ts`. This sends public Android searches to Jobicy, Remotive, Wikipedia and Crossref. It does not require Monid.

### Service contracts

The browser requests NDJSON from /api/services for interactive operations. A stream carries stage messages followed by one result or error. The OpenUI RunView renders Stage, RecordLink and SaveRecords from local indexes. Provider data stays out of the program text. The earlier JSON protocol remains available for history and existing clients. Discovery and inspection do not execute the tool. Review validates the selected input, schema, grants and cost. Approve once submits the reviewed operation. Stop waiting cancels the reader. It cannot cancel or reverse an already accepted provider operation. Reopen the receipt and check its run ID before another attempt. Only completed rows can become a board. Public reads use the same completion controls, with source and retrieval details preserved.

Performance snapshot on an i7-6600U, Chrome 146.0.7680.178, production loopback, empty profile, 1440 by 900. The 127-entry build measured 1,141,584 decoded initial JavaScript bytes. With all 239 installed, a follow-up measured 1,362,238. Static JS files on disk totaled about 8.26 MB across 332 files versus 2,417,834 bytes before integration. This includes lazy code. Initial pre-integration load, sustained frame rate, leaks and real model and Monid latency remain unmeasured.

Run node tests/presentation.mjs on production for a Chrome preference-switch check and timing sample. In one run, the 95th percentile for 30 alternating programmatic choices to the next animation frame was 25.9 ms with reduced motion enabled. This is a local scheduling measurement, excluding model and provider latency, physical input and presentation to the display.

## Air extensions

Use Lucide for new interface icons. The full Iconify collection is pinned in `@iconify-json/lucide`. The server renders only the small symbol list from `lib/context-icon.ts` through `components/IconSymbols.tsx`. Keep the license in `public/Lucide-LICENSE.txt`. Use `FieldCaption` for controls, `AirIcon` for fixed categories and `ItemGlyph` for canvas objects. Leave labels readable and vendor animations intact. Derive icons from validated labels and types only. Keep values, model markup and remote URLs out of the resolver. Check the first fragment and saved view with `tests/air-browser.mjs` and run `tests/settings-icons.mjs` against production.

OmniCanvas uses one Air theme for the editor, new work, incremental previews, existing objects, linked views, sharing and system-authored exports. The source of color roles is `lib/Air.palette.json`. `lib/air.ts` publishes CSS custom properties before paint, converts color roles for graphics and owns the public name. `app/air.css` supplies type, spacing, motion, glass, borders, focus and contrast. Use semantic HTML, native labels and existing controls. Pick a role such as `--ink`, `--muted`, `--surface`, `--focus` or `--action` instead of a swatch. Use `useAir()` for imperative drawing. Preserve the colors in the user's media and intentional artwork.

1. Register a typed component in its owning OpenUI library. Import `Renderer` from `components/Air`. Keep actions in trusted handlers. Accept only bounded structured values. The provider has no CSS, raw markup, executable code or permission to grant itself access. For a model-facing node also extend the grammar in `lib/program.ts`, the backend registry in `lib/generator.ts`, the incremental parser, committed renderer and tests. The provider prompt derives the input and text treatment inventory from the registry. Other effects are included when requested by name or already present. Review provider safety before exposing a component.
2. Use the inherited theme for normal descendants. For an explicit object override, bind both the closest DOM `data-theme` and `AirScope` to the same resolved value. Use `scopedPortal` for overlays. Never key fields or views on theme, output text, token count or array index. Use stable IDs, validate the base revision and preserve confirmed state on rejection.
3. Keep the installed React Bits component, motion, input model and fallback. Supply real values and options from the owning object. Register the pinned source in `scripts/bits-lock.json`, classify it in `scripts/adapt.mjs`, and map supported semantic properties in `components/AirBit.tsx`. Explicit compatible props take precedence. Review non-string colors, portals, shaders and unusual controls individually. Keep PromptBar transformations in `scripts/prompt-bar.mjs`. In the full workspace run `node scripts/adapt.mjs --check` against the local pinned `../qa/bits` cache. The source archive includes the adapted components and builds without the regeneration cache. Review any drift before regenerating.
4. Run `npm run icons` after changing `components/InfinityMark.tsx`. Keep technical IDs, storage names, contracts and existing user titles stable. User-visible wording uses OmniCanvas.

### Minimal extension example

The test in `tests/air-workspace.mjs` registers a component with no palette or screen CSS. This abbreviated example shows how the shared renderer supplies the visual behavior.

```tsx
import { createLibrary, defineComponent } from "@openuidev/react-lang"
import { z } from "zod"
import { Renderer } from "./Air"

const Note = defineComponent({
  name: "Note",
  description: "A short annotation",
  props: z.object({ body: z.string().max(240) }),
  component: ({ props }) => <p>{props.body}</p>
})
const library = createLibrary({ root: "Note", components: [Note] })
export function Annotation({ response }: { response: string }) {
  return <Renderer library={library} response={response} />
}
```

Update the inventory assertion in `tests/air.test.ts` when adding approved capabilities. Run `npm test`, `npm run check`, `npm run lint` and `npm run build`. Point `BASE_URL` at an isolated loopback production instance with separate test databases before `npm run test:air`. This writes synthetic data and captures under `../qa/air`. It needs installed Chrome. Set `AIR_VIDEO=1` with FFmpeg to record the local SSE fixture. Verify the initial fragment, subsequent edits, cancellation, theme flips, keyboard focus, narrow layouts, reload, reduced motion and an opposite-theme object with a portal. Keep synthetic evidence separate from live-provider evidence.
