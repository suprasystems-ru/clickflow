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

## Install (unpacked)

```bash
pnpm install
pnpm build
```

Then open `chrome://extensions`, enable Developer mode, click **Load unpacked** and select
`apps/extension/.output/chrome-mv3`.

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

## Star on GitHub

If ClickFlow saves you time, give the repository a star:
[github.com/suprasystems-ru/clickflow](https://github.com/suprasystems-ru/clickflow).
The same card lives in the app under **Settings → About**.

## License

MIT. See [LICENSE](./LICENSE).
