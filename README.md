# ClickFlow

ClickFlow is a Chrome extension and an Electron desktop app that records a work process and turns
it into a step-by-step instruction with screenshots.

Click record, do the work, and every meaningful action — clicks, typed text, shortcuts,
navigations — becomes a step with an annotated screenshot. Edit the result, replay it live on a
page, or export it.

Everything runs on your machine: no account, no cloud, no telemetry. AI is optional and uses your
own key.

## Features

- **Step-by-step capture** — clicks, form input, keyboard shortcuts and navigations become steps
  with screenshots that highlight the element you acted on.
- **Smart Blur** — masks personal data (emails, phone numbers, card numbers and more) in
  screenshots, with a manual blur picker for anything custom.
- **AI descriptions (optional)** — bring your own API key and get human-readable step
  descriptions instead of bare action names.
- **Voice dictation (optional)** — narrate the process while you record; audio is transcribed by
  a local transcription server and matched to the steps it belongs to.
- **Guide editor** — crop, annotate and redact screenshots, rewrite steps, reorder them, and roll
  back through version history.
- **Guide Me replay** — walk through a guide on a live page with the next step highlighted.
- **Export** — DOCX, PDF, HTML, Markdown, video, GIF, and `.clickflow` files that import back
  into ClickFlow and stay editable.

## How to install

### Requirements

- Node.js 22+
- [pnpm](https://pnpm.io) 10+
- Chrome 118+ or Firefox 128+
- Optional desktop app: Rust toolchain (for the `@clickflow/capture-native` addon) and the platform
  build tools Electron needs

### Browser extension (unpacked)

```bash
git clone https://github.com/suprasystems-ru/clickflow.git
cd clickflow
pnpm install
pnpm build
```

Open `chrome://extensions`, enable Developer mode, click **Load unpacked** and select
`apps/extension/.output/chrome-mv3`.

For Firefox:

```bash
pnpm build:firefox
```

Open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on** and choose
`apps/extension/.output/firefox-mv3/manifest.json`.

To build store packages:

```bash
pnpm zip:all
```

The Chrome, Firefox and source archives appear in `apps/extension/.output/`.

### Desktop app (from source)

```bash
pnpm install
pnpm --filter @clickflow/capture-native build
pnpm build:desktop
pnpm pack:desktop   # unpacked app in apps/desktop/dist
```

Run the desktop app in development with `pnpm dev:desktop`. Signed installers are built manually
with `apps/desktop/electron-builder.yml`; see `apps/desktop/AGENTS.md`.

## How to set up

ClickFlow works without any account or API key. AI descriptions and voice narration are optional.
Everything is stored on your machine; keys are stored locally and sent only to the provider you
choose.

### AI descriptions (optional)

The first-run onboarding asks whether steps should get basic heuristic titles or AI-written
descriptions. Choose **AI descriptions**, pick a provider and paste your API key. You can change
these settings later under **Settings → AI** (on desktop, provider keys are under
**Settings → API keys**).

Supported providers:

| Provider | Typical key | Where to get it |
| --- | --- | --- |
| OpenAI | `sk-...` | platform.openai.com |
| Anthropic | `sk-ant-...` | console.anthropic.com |
| DeepSeek | `sk-...` | platform.deepseek.com |
| OpenRouter | `sk-or-...` | openrouter.ai |
| Groq | `gsk_...` | console.groq.com |
| ElevenLabs | `sk_...` | elevenlabs.io (video voiceover) |

You can also connect your own OpenAI-compatible or Anthropic-protocol server: enter the base URL
(for example `http://localhost:11434/v1` for Ollama), an optional API key, the protocol and any
custom headers. Use **Check key** to validate the connection.

AI settings also let you choose the output language, enable descriptions for steps and guide
metadata, and edit the prompts.

### Local Whisper transcription (optional)

Voice narration needs a transcription endpoint. You can use OpenAI or Groq Whisper with an API key,
or run a local Whisper server. ClickFlow defaults to an OpenAI-compatible endpoint at
`http://127.0.0.1:8787/v1`.

Download a faster-whisper model (the server expects `config.json` and `model.bin` inside
`whisper-<name>`, for example `whisper-medium`):

```bash
huggingface-cli download Systran/faster-whisper-medium \
  --local-dir "D:\AI\Локальные модели\whisper-medium"
```

The default models directory is `D:\AI\Локальные модели`; set the `SMARTGUIDE_MODELS_DIR`
environment variable to use another folder. The model name in the app settings must match the
folder suffix (default: `medium`).

The local Whisper server is a Python service with `faster-whisper`, `fastapi`, `uvicorn` and
`websockets`. A small FastAPI wrapper (`whisper-server/server.py`) lives in the full ClickFlow
workspace next to this repository; start it with:

```bash
pip install faster-whisper fastapi uvicorn websockets numpy pydantic
python whisper-server/server.py --host 127.0.0.1 --port 8787
```

Check that it is ready at `http://127.0.0.1:8787/health`; it should report
`"service": "smartguide-whisper"` and `"status": "healthy"` after the model loads. In
**Settings → AI → Voice transcription**, set the server URL, model (`medium`), optional API key and
custom dictionary (terms and product names that Whisper should recognise), and choose a microphone.

The extension can start the local server itself when the Chrome Native Messaging host is
registered. The companion `whisper-server` folder is a separate local service and is not required
if you use an OpenAI-compatible cloud STT provider.

### Platform permissions

- **Chrome/Firefox extension**: grant microphone access when narration is enabled; the extension
  needs access to the current tab and `http://127.0.0.1:8787` for local Whisper.
- **macOS desktop**: allow Screen Recording, Accessibility and Microphone access in System
  Settings → Privacy & Security when prompted.
- **Windows desktop**: screen capture and global shortcuts work without extra permissions.
- **Linux desktop**: capture works on X11; use an X11 session rather than Wayland.

## Development

```bash
pnpm dev            # extension with hot reload
pnpm build          # production build of the extension
pnpm test           # run the tests
pnpm lint           # lint and repository checks
pnpm typecheck      # type checks
pnpm dev:desktop    # run the desktop app
pnpm pack:desktop   # pack the desktop app into apps/desktop/dist
```

## How to use - Use cases

### Record a browser workflow

1. Open the page you want to document.
2. Click the ClickFlow toolbar icon to open the side panel.
3. Press **Record** (or `Alt+Shift+1`) and perform the task normally — clicks, typing, shortcuts and
   navigations become steps with screenshots.
4. Press `Alt+Shift+2` to pause/resume, `Alt+Shift+3` to capture the current screen as a step (useful
   for open menus), or finish from the panel.
5. Optionally turn on the microphone to narrate while you work; speech is transcribed and aligned
   to steps by timeline.
6. Add **Smart Blur** masks for personal data or use the manual picker, then edit the guide in the
   side panel or dashboard.

### Record a desktop workflow

1. Launch ClickFlow Desktop.
2. Pick a capture mode: a window, the whole screen or an area.
3. Press `Alt+Shift+1` (or the Start button) and perform the task in any application.
4. Pause/resume with `Alt+Shift+2`, capture a step with `Alt+Shift+3`, and stop to save the guide.
5. Open the guide in the library to edit screenshots, descriptions and blur.

### Continue an existing guide

Open a saved guide and choose **Continue recording** from its card menu or editor. New steps are
appended to the existing guide, and their timestamps continue from the end of the last step.

### Replay a guide (Guide Me)

Open a guide recorded on a website and start **Guide Me** on the same site. ClickFlow walks through
the steps on the live page and highlights the next action.

### Export and share

Export a guide as DOCX, PDF, HTML, Markdown, video or GIF, or as a `.clickflow` bundle that imports
back into ClickFlow and stays editable. Screenshots in exports are rendered with edits and blur
burned in; transcripts are never included in exports.

Typical use cases:

- **Onboarding and SOPs** — record a process once, edit it, and share a step-by-step guide.
- **Customer support** — turn a solution into a visual how-to for the knowledge base.
- **Bug reports and QA** — capture exact clicks, screenshots and notes for reproducible reports.
- **Product tutorials** — document a web or desktop workflow with annotated screenshots.
- **Internal training** — narrate a workflow and export it as a video or DOCX.
- **Personal how-to library** — keep reusable instructions for tools you use every day.

## Star on GitHub

If ClickFlow saves you time, give the repository a star:
[github.com/suprasystems-ru/clickflow](https://github.com/suprasystems-ru/clickflow).
The same card lives in the app under **Settings → About**.

## License

MIT. See [LICENSE](./LICENSE).
