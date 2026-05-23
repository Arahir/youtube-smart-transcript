# YouTube Smart Transcribe

A tiny personal FastAPI app that accepts a YouTube URL and runs one of two analyses:

- **Get tierlist**: if the video is a tier list, extract the tiers, items, timestamps, and reasons.
- **I want to learn**: transform the transcript into timestamped study notes in the video's language.
- **Deep dive**: create a more detailed advanced learning brief for dense videos.

The app uses YouTube captions through `youtube-transcript-api` and sends the transcript to OpenRouter.

## Setup

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -e .
cp .env.example .env
```

Then edit `.env` and set:

```bash
OPENROUTER_API_KEY=sk-or-v1-...
```

You can choose caption/output language priority with:

```bash
TRANSCRIPT_LANGUAGES=en,fr
```

The app uses the selected transcript language for model output. For example, keep `en,fr` if you mostly watch English videos and sometimes French videos; use `fr,en` if French should win when both caption tracks exist.

## Run

```bash
uvicorn app.main:app --reload
```

Open http://127.0.0.1:8000.

## Model choice

The default is `anthropic/claude-sonnet-4.6`, which is a strong fit for long transcripts and structured summaries. If you want cheaper runs, try changing `OPENROUTER_MODEL` in `.env` to one of these:

- `~anthropic/claude-haiku-latest`
- `~google/gemini-flash-latest`
- `~openai/gpt-mini-latest`

The model is deliberately an environment variable so the app does not need code changes when OpenRouter’s catalogue changes.

## Notes

`youtube-transcript-api` uses an undocumented YouTube web-client endpoint, so it is great for personal use but can break if YouTube changes internals or blocks your IP. For this personal local app, it keeps the setup pleasantly small.
