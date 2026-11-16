# Gather

A group audio room with an explicitly identified AI participant. Built with a custom interface, LiveKit WebRTC, a Python floor controller, and **Gemini** for transcription, replies, and speech. OpenAI credentials are not used.

## Try the interface

Node.js 22.13+ is required. Run these commands from this directory:

```sh
npm ci
npm run dev -- --port 3017
```

Open http://localhost:3017. **Try demo** plays a scripted sample conversation without accessing your microphone or making model requests. You can ask a sample question, pause Gather, adjust the quiet gap, interrupt it, and download the transcript. Enable Demo voice in Gather’s settings to hear sample replies with your browser’s speech synthesis. The demo is a simulation, not a model evaluation.

## Run a local group call

The local path uses the open-source LiveKit server and your Gemini Developer API key. No paid speech provider, OpenAI account, or LiveKit Cloud subscription is required. Docker must be running.

1. Start the room service from the project root:

   ```sh
   docker compose up -d
   cp .env.example .dev.vars
   ```

   The included room credentials are the standard development values. The Compose ports are restricted to this computer. Restart the web preview after creating `.dev.vars`.

2. From the `agent` directory, install the pinned Python environment:

   ```sh
   uv sync --locked
   cp .env.example .env.local
   ```

   Create or select a Gemini key in [Google AI Studio](https://aistudio.google.com/apikey) and enter it privately in `agent/.env.local` as `GOOGLE_API_KEY`. That file is ignored by Git. `GEMINI_API_KEY` in the process environment is also supported. Never put a key in browser code or a room link.

3. Start the AI participant from the `agent` directory:

   ```sh
   uv run main.py dev
   ```

4. Open the web preview, choose **Create live room**, enter your name, and agree to the audio processing notice. Join with your microphone off. Open the same room link in a second browser tab or browser profile, then enable microphones when ready. Use headphones when testing multiple tabs on one computer.

The development room link works on the computer running LiveKit. Calls between different devices need a reachable LiveKit server, HTTPS for microphone access, and appropriate networking/TURN configuration. The hosted web interface and the Python voice process are separate services; publishing the website does not start the Python process.

## Gemini configuration and free-tier limits

| Purpose | Default model | Setting |
| --- | --- | --- |
| Each participant’s speech recognition | `gemini-3.5-transcribe-live` | `GEMINI_STT_MODEL` |
| Shared group response | `gemini-3.1-flash-lite` | `GEMINI_MODEL` |
| Spoken response | `gemini-2.5-flash-preview-tts` | `GEMINI_TTS_MODEL` |

[Google’s pricing](https://ai.google.dev/gemini-api/docs/pricing/) lists free-tier availability for these models as checked on November 17, 2026. Access and quotas depend on the project, model, and region. Several participants create several transcription sessions, so a group call can reach a free-tier limit. This project does not enable billing, upgrade an account, or switch to another paid provider. An account already enrolled in paid API billing follows its own billing settings. Free-tier data handling follows Google’s published terms, including its product-improvement policy.

## How the group conversation works

- A separate LiveKit input session is pinned to every human participant. Speaker identity comes from the media track, rather than model-guessed diarization.
- All final transcripts feed one bounded shared history. Ordinary human conversation receives no automatic reply.
- Saying **Gather** or sending a text question requests a turn. One controller waits until every active human speaker has stopped and the quiet gap has elapsed.
- New speech cancels a pending generation or stops Gather’s audio. A reply interrupted during playback is marked as interrupted, rather than recorded as fully spoken.
- Muting Gather discards the pending request. Unmuting does not replay a stale answer. Pause, stop, and quiet-gap controls apply to the entire room.
- The AI publishes one audio track, so every caller hears the same response. Browser data events are accepted only from participants that LiveKit identifies as agents.

The controller holds at most 80 transcript entries, each capped at 2,000 characters, and bounds response generation and playout time. The browser displays the latest 200 transcript entries and stores no transcript in local storage or a database. Download a transcript before closing or reloading the tab. The app disables session recording; LiveKit and Google still process the live media required to provide the service.

## Validate

```sh
npm test
npx tsc --noEmit
python3 -m unittest discover -s agent -p 'test_floor.py' -v
```

The offline tests cover overlapping speakers, cancellation during generation and speech, late transcription, a speaker arriving immediately before playout, mute/unmute, recovery after an error, bounded history, token scope, and malformed room events. They do not validate recognition quality, Gemini free-tier access, real network latency, or a real multi-person audio call. The live path needs configured service credentials to validate those behaviors end to end.

## Design and source

The interface uses locally hosted Instrument Sans and Instrument Serif, warm paper surfaces, dark audio tiles, an original vector acoustic sculpture, and a custom Gather mark. Font licenses are included under `public/fonts`. Keyboard dialogs, reduced-motion behavior, and responsive layouts are included.

- `app/page.tsx`: room interface, explicit demo/live states, and LiveKit browser integration.
- `app/api/token/route.ts`: short-lived, room-scoped tokens and dispatch for `gather-agent`.
- `agent/main.py`: per-person transcription, shared Gemini generation, speech publication, and lifecycle cleanup.
- `agent/floor.py`: provider-independent group turn scheduling.
- `agent/test_floor.py` and `tests/room-contract.test.mjs`: offline validation.
- `compose.yaml`: loopback-only development room server.

Native Sites hosting uses `.openai/hosting.json` and the supplied build integration. Configure `LIVEKIT_URL`, `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET` as server environment values for a hosted live room. Run the Python process with the same LiveKit project and a Gemini key on a reachable host. The default private preview remains a clearly labeled demo until the room service is configured. A room code is an invitation identifier; production room membership and host-only controls would require a separate authorization layer.

References: [LiveKit multi-user transcription pattern](https://github.com/livekit/agents/blob/main/examples/other/transcription/multi-user-transcriber.py), [Gemini speech models](https://docs.livekit.io/agents/integrations/google/), and [Gemini API rate limits](https://ai.google.dev/gemini-api/docs/rate-limits).
