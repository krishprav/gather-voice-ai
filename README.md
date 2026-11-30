# Gather

Gather is a group audio room with an AI participant. Say “Hey Gather” or send it a question, and it waits for everyone to finish before answering. If someone starts speaking, Gather gives the floor back.

## Try Gather

[Open Gather](https://gather-voice-lab.tangyagate32.chatgpt.site/). To try a live call as a guest, open a room invitation from the host or paste it into **Join with an invite**. Enter a display name and join with your microphone off. Guest access needs no account or API key.

If you have the host key, select **Create live room** and use **Copy invite** to bring someone in. Invitations expire after two hours.

Select **Unmute** and say “Hey Gather,” or select **Catch me up** to hear a reply. Speak again while Gather is replying to take the floor back. Use **Transcript** to ask by text or download the conversation. You can keep listening if your browser blocks microphone access.

A deployment without live credentials opens the scripted preview. Choose **Try demo** to see the sample room with Praveen, Rohit, and Saijeet.

## Run it locally

Use Node.js 22.13 or later. From the project root, run:

```sh
npm ci
npm run dev -- --port 3017
```

Open [localhost:3017](http://localhost:3017) to try the demo.

### Start a live room

1. Start LiveKit with Docker. Create the local server configuration and add a randomly generated host key. The included LiveKit credentials are for the loopback-only development server.

   ```sh
   docker compose up -d
   cp .env.example .dev.vars
   openssl rand -hex 32
   ```

   Set `GATHER_HOST_KEY` in `.dev.vars` to the generated value, then restart the web preview.

2. From `agent/`, install the locked Python environment and prepare the agent configuration.

   ```sh
   uv sync --locked
   cp .env.example .env.local
   ```

   Set `GOOGLE_API_KEY` in `agent/.env.local` using a key from [Google AI Studio](https://aistudio.google.com/apikey). The worker also accepts `GEMINI_API_KEY`. Start it from `agent/`.

   ```sh
   uv run main.py dev
   ```

3. In the preview, select **Create live room**. Enter a display name and the host key, accept the audio notice, and join. Select **Copy invite** and open the link in a separate browser profile. Both microphones start off. Use headphones if both sessions are on the same computer.

4. Unmute both participants and check audio in both directions. Have one person ask, “Hey Gather, what did we decide?” while the other is still speaking. Gather should wait for both to finish. Start speaking during its reply to check that playback stops.

## Host live rooms

The website runs on ChatGPT Sites. It serves the demo and signs LiveKit tokens in its server runtime. LiveKit provides WebRTC, and the Python worker runs as a separate service.

1. Create a dedicated [LiveKit Cloud](https://cloud.livekit.io/) project on Build. Use its WebSocket URL and a server API key and secret. For self-hosting, use a publicly reachable LiveKit server with trusted TLS and configure its WebRTC ports and TURN for clients on different networks. [LiveKit deployment guide](https://docs.livekit.io/transport/self-hosting/deployment/).
2. Put `GOOGLE_API_KEY` in an ignored agent secrets file. In `agent/`, connect the [LiveKit CLI](https://docs.livekit.io/reference/developer-tools/livekit-cli/) to the dedicated project and run `lk agent create --secrets-file <path-to-secrets-file>`. LiveKit Cloud injects its own project credentials at runtime. On a separate host, supply `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, and `GOOGLE_API_KEY` to the worker and use `uv sync --locked` followed by `uv run main.py start`. [LiveKit agent deployment guide](https://docs.livekit.io/deploy/agents/quickstart/).
3. Once the worker is ready, set `LIVEKIT_URL`, `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET` in the Site’s runtime environment. Generate a separate strong `GATHER_HOST_KEY` and add it there as a secret. The Gemini key belongs only on the worker. Keep at least one of the live configuration values unset for a demo-only deployment.
4. Repeat the two-browser walkthrough at the hosted URL. Share the host key only with people authorized to create rooms. Each copied invitation expires after two hours and grants guest access to one room. Anyone with that link can join until it expires. Guests can talk and ask questions. The host can also pause, stop, and set the quiet gap. The worker checks the role assigned by LiveKit, and the server issues 15-minute, room-scoped microphone and data tokens.

### Plans and model settings

LiveKit Cloud Build is $0 per month and includes 5,000 WebRTC participant minutes, 50 GB of downstream transfer, and 1,000 hosted agent session minutes. It allows one deployed agent and five concurrent agent sessions. A cold start can take 10–20 seconds. Ship starts at $50 per month. These limits fit a small invite-only trial if the Gemini project can sustain simultaneous transcription sessions. [LiveKit pricing](https://livekit.com/pricing) · [LiveKit quota and cold-start details](https://docs.livekit.io/deploy/admin/quotas-and-limits/).

| Purpose | Default Gemini model | Setting |
| --- | --- | --- |
| One transcription session per participant | `gemini-3.5-transcribe-live` | `GEMINI_STT_MODEL` |
| Shared reply | `gemini-3.5-flash-lite` | `GEMINI_MODEL` |
| Spoken reply | `gemini-2.5-flash-preview-tts` | `GEMINI_TTS_MODEL` |

Google lists free-tier access for these models. Check the project’s active limits in AI Studio before relying on it for group calls. Google lists use of free-tier data for product improvement. The browser keeps the transcript in the tab and the app disables session recording. LiveKit and Google still process the live media. [Gemini pricing and data handling](https://ai.google.dev/gemini-api/docs/pricing/) · [Gemini rate limits](https://ai.google.dev/gemini-api/docs/rate-limits).

## Validate

```sh
npm test
npx tsc --noEmit
npm run build
python3 -m unittest discover -s agent -p 'test_floor.py' -v
```

The browser uses LiveKit for human audio. The worker pins a transcription session to each speaker, sends final transcripts to one bounded conversation history, and publishes one shared reply track. The floor tests cover overlapping speakers, late transcripts, interruption during generation and playback, and recovery after a provider error. Use a configured room to check Gemini recognition and playback end to end.

- `app/gather-room.tsx` renders the live room, transcript, and scripted preview.
- `app/api/token/route.ts` checks access and issues room-scoped LiveKit credentials.
- `agent/main.py` connects LiveKit tracks to Gemini transcription and publishes replies.
- `agent/floor.py` tracks who is speaking and decides when Gather can respond.
