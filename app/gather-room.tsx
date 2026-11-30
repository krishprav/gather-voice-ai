"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Participant, Room } from "livekit-client";
import { acceptAgentEvent } from "@/lib/room-contract.mjs";
import { AcousticSculpture, GatherMark } from "@/components/gather-symbol";
import { AudioLines, Check, Download, Headphones, HelpCircle, Link2,
  MessageSquare, Mic, MicOff, PhoneOff, Play, Plus, Send,
  ShieldCheck, Square, Users, Volume2, Waves, X } from "lucide-react";

type Mode = "preview" | "demo" | "connecting" | "live" | "ended";
type Person = { id: string; name: string; detail: string; color: string; speaking: boolean; muted: boolean };
type Message = { id: string; name: string; text: string; role: string; time: string; interrupted?: boolean };
const SAMPLES: Person[] = [
  { id: "praveen", name: "Praveen", detail: "Sample participant", color: "sage", speaking: false, muted: false },
  { id: "rohit", name: "Rohit", detail: "Sample participant", color: "sand", speaking: false, muted: false },
  { id: "saijeet", name: "Saijeet", detail: "Sample participant", color: "lilac", speaking: false, muted: false },
];
const SEED: Message[] = [
  { id: "seed-1", name: "Praveen", role: "user", time: "00:12", text: "What if we made the first five minutes feel a little more personal?" },
  { id: "seed-2", name: "Rohit", role: "user", time: "00:19", text: "I like that. Maybe we start with a question instead of a feature tour." },
  { id: "seed-3", name: "Saijeet", role: "user", time: "00:22", text: "Could we try it with a small group first?" },
];
const initials = (name: string) => name.split(" ").map(w => w[0]).slice(0, 2).join("").toUpperCase();
const clock = (s: number) => `${Math.floor(s / 60).toString().padStart(2, "0")}:${(s % 60).toString().padStart(2, "0")}`;

function invitationFrom(url: URL) {
  const code = url.searchParams.get("room");
  const invite = new URLSearchParams(url.hash.slice(1)).get("invite");
  if (!code || !/^gather-[a-z0-9]{8,32}$/.test(code) || !invite || !/^\d{10}\.[a-f0-9]{64}$/.test(invite)) return null;
  return { code, invite };
}

export default function GatherRoom({ configured }: { configured: boolean }) {
  const [mode, setMode] = useState<Mode>("preview");
  const [people, setPeople] = useState<Person[]>(SAMPLES);
  const [messages, setMessages] = useState<Message[]>(SEED);
  const [hasLiveTranscript, setHasLiveTranscript] = useState(false);
  const [agentState, setAgentState] = useState("listening");
  const [agentMuted, setAgentMuted] = useState(false);
  const [micOn, setMicOn] = useState(false);
  const [agentPresent, setAgentPresent] = useState(false);
  const [agentWaitExpired, setAgentWaitExpired] = useState(false);
  const [agentError, setAgentError] = useState("");
  const [reconnecting, setReconnecting] = useState(false);
  const [connectionError, setConnectionError] = useState("");
  const [joinError, setJoinError] = useState("");
  const [micError, setMicError] = useState("");
  const [micBusy, setMicBusy] = useState(false);
  const [role, setRole] = useState<"host" | "guest" | null>(null);
  const [panel, setPanel] = useState<"transcript" | "settings">("transcript");
  const [modal, setModal] = useState<"join" | "invite" | "help" | "share" | null>(null);
  const [name, setName] = useState("");
  const [roomCode, setRoomCode] = useState("");
  const [consent, setConsent] = useState(false);
  const [hostKey, setHostKey] = useState("");
  const [guestInvite, setGuestInvite] = useState("");
  const [pastedInvite, setPastedInvite] = useState("");
  const [inviteError, setInviteError] = useState("");
  const [shareInvite, setShareInvite] = useState("");
  const [input, setInput] = useState("");
  const [notice, setNotice] = useState("");
  const [elapsed, setElapsed] = useState(0);
  const [quietMs, setQuietMs] = useState(900);
  const [needsAudio, setNeedsAudio] = useState(false);
  const [speakingVoice, setSpeakingVoice] = useState(false);
  const [copied, setCopied] = useState(false);
  const room = useRef<Room | null>(null);
  const audioRoot = useRef<HTMLDivElement>(null);
  const transcriptList = useRef<HTMLDivElement>(null);
  const followTranscript = useRef(true);
  const conversationPanel = useRef<HTMLElement>(null);
  const roomFeedback = useRef<HTMLDivElement>(null);
  const callMic = useRef<HTMLButtonElement>(null);
  const joinFeedback = useRef<HTMLParagraphElement>(null);
  const createOrJoinButton = useRef<HTMLButtonElement>(null);
  const pasteInviteButton = useRef<HTMLButtonElement>(null);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const currentSpeech = useRef<SpeechSynthesisUtterance | null>(null);
  const activeDemoReply = useRef<string | null>(null);
  const demoStartButton = useRef<HTMLButtonElement>(null);
  const attempt = useRef(0);
  const elapsedRef = useRef(elapsed);
  const demoVoice = useRef(false);
  const mutedRef = useRef(false);
  const modeRef = useRef(mode);
  const quietRef = useRef(quietMs);
  const modalRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!modal) return;
    const previous = document.activeElement as HTMLElement | null;
    const fallback = modal === "join" ? createOrJoinButton.current : modal === "invite" ? pasteInviteButton.current : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusable = () => Array.from(modalRef.current?.querySelectorAll<HTMLElement>(
      'button:not(:disabled), input:not(:disabled), a[href], [tabindex="0"]') || []);
    (modalRef.current?.querySelector<HTMLElement>("[data-initial-focus]") || focusable()[0])?.focus();
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setModal(null);
      if (event.key !== "Tab") return;
      const nodes = focusable(), first = nodes[0], last = nodes[nodes.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener("keydown", keydown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", keydown);
      if (previous && previous !== document.body && previous.isConnected) previous.focus();
      else if (fallback?.isConnected) fallback.focus();
    };
  }, [modal]);

  useEffect(() => { elapsedRef.current = elapsed; }, [elapsed]);
  useEffect(() => { modeRef.current = mode; }, [mode]);
  useEffect(() => { quietRef.current = quietMs; }, [quietMs]);
  useEffect(() => { mutedRef.current = agentMuted; }, [agentMuted]);
  useEffect(() => {
    if (!configured) return;
    const frame = window.requestAnimationFrame(() => {
      const url = new URL(window.location.href);
      if (!url.searchParams.has("room") && !new URLSearchParams(url.hash.slice(1)).has("invite")) return;
      const invitation = invitationFrom(url);
      if (invitation) {
        setRoomCode(invitation.code); setGuestInvite(invitation.invite); setModal("join");
      } else {
        setInviteError("This invitation is incomplete. Ask the host for the full link.");
        setModal("invite");
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [configured]);
  const cleanUpRoom = useCallback(() => {
    attempt.current++;
    timers.current.forEach(clearTimeout);
    const current = room.current;
    current?.removeAllListeners();
    void current?.disconnect();
    if (demoVoice.current) window.speechSynthesis?.cancel();
  }, []);
  useEffect(() => cleanUpRoom, [cleanUpRoom]);
  useEffect(() => {
    if (mode !== "demo" && mode !== "live") return;
    const timer = setInterval(() => setElapsed(n => n + 1), 1000);
    return () => clearInterval(timer);
  }, [mode]);
  useEffect(() => {
    const list = transcriptList.current;
    if (list && followTranscript.current) list.scrollTop = list.scrollHeight;
  }, [messages, panel]);
  useEffect(() => {
    if (mode !== "live" || reconnecting || agentPresent) return;
    const timer = setTimeout(() => setAgentWaitExpired(true), 25000);
    return () => clearTimeout(timer);
  }, [mode, agentPresent, reconnecting]);
  useEffect(() => {
    if (mode === "live") callMic.current?.focus({ preventScroll: true });
    if (mode === "ended" || mode === "connecting") {
      roomFeedback.current?.focus({ preventScroll: true });
    }
  }, [mode]);
  useEffect(() => {
    if (modal === "join" && joinError) joinFeedback.current?.focus();
  }, [modal, joinError]);
  useEffect(() => { if (!notice) return; const timer = setTimeout(() => setNotice(""), 6500);
    return () => clearTimeout(timer); }, [notice]);
  const addMessage = useCallback((speaker: string, text: string, role = "user") => {
    const id = crypto.randomUUID();
    const time = clock(elapsedRef.current);
    setMessages(rows => [...rows.slice(-199), { id, name: speaker, text, role, time }]);
    return id;
  }, []);
  function clearDemo() {
    timers.current.forEach(clearTimeout); timers.current.clear();
    const replyId = activeDemoReply.current;
    if (replyId) {
      activeDemoReply.current = null;
      setMessages(rows => rows.map(message => message.id === replyId ? { ...message, interrupted: true } : message));
    }
    if (currentSpeech.current) {
      currentSpeech.current = null;
      window.speechSynthesis?.cancel();
    }
  }
  function later(callback: () => void, ms: number) {
    const timer = setTimeout(() => { timers.current.delete(timer); callback(); }, ms);
    timers.current.add(timer);
  }
  function demoReply(text: string) {
    if (mutedRef.current) return;
    setAgentState("waiting"); later(() => setAgentState("thinking"), quietRef.current);
    later(() => {
      if (mutedRef.current) return;
      setAgentState("speaking");
      activeDemoReply.current = addMessage("Gather", text, "assistant");
      const finishReply = () => {
        activeDemoReply.current = null;
        setAgentState("listening");
      };
      if (demoVoice.current && "speechSynthesis" in window) {
        const speech = new SpeechSynthesisUtterance(text); speech.rate = 1.03;
        currentSpeech.current = speech;
        speech.onend = speech.onerror = () => {
          if (currentSpeech.current !== speech) return;
          currentSpeech.current = null;
          finishReply();
        };
        window.speechSynthesis.speak(speech);
      } else later(finishReply, 3200);
    }, quietRef.current + 650);
  }
  async function startDemo() {
    attempt.current++;
    const previous = room.current;
    room.current = null;
    previous?.removeAllListeners();
    await previous?.disconnect();
    audioRoot.current?.replaceChildren();
    setAgentPresent(false); setNeedsAudio(false); setAgentError(""); setAgentWaitExpired(false);
    setReconnecting(false); setMicError(""); setMicBusy(false); setConnectionError(""); setRole(null);
    followTranscript.current = true;
    setHasLiveTranscript(false);
    clearDemo(); setMode("demo"); modeRef.current = "demo"; setPeople(SAMPLES);
    setPanel("transcript"); setInput(""); setMessages(SEED); setElapsed(24); setAgentState("listening"); setAgentMuted(false);
    mutedRef.current = false; setMicOn(false); setModal(null);
    setNotice("");
    if (modal) requestAnimationFrame(() => demoStartButton.current?.focus());
    later(() => setPeople(rows => rows.map(p => ({ ...p, speaking: p.id === "praveen" }))), 700);
    later(() => {
      addMessage("Praveen", "Gather, can you help us turn that into a simple experiment?");
      setPeople(rows => rows.map(p => ({ ...p, speaking: false })));
      demoReply("Try one welcoming question in the first session: ‘What brought you here today?’ Compare it with the feature tour, and see which group reaches their first useful moment sooner.");
    }, 2800);
  }
  async function sendControl(action: string, value?: unknown) {
    if (modeRef.current !== "live" || !room.current || role !== "host" || !agentPresent || reconnecting) return;
    try { await room.current.localParticipant.publishData(new TextEncoder().encode(JSON.stringify({ action, value })),
      { reliable: true, topic: "gather.control" }); }
    catch { setNotice("That change did not reach the room. Please try again."); }
  }
  async function toggleAgent() {
    const muted = !agentMuted;
    if (mode === "live") { await sendControl("mute", muted); return; }
    setAgentMuted(muted); mutedRef.current = muted;
    if (muted) {
      clearDemo();
      setPeople(rows => rows.map(person => ({ ...person, speaking: false })));
    }
    setAgentState(muted ? "muted" : "listening");
  }
  function interrupt() {
    if (!busyAgent) return;
    if (mode === "live") { void sendControl("interrupt"); return; }
    clearDemo(); setPeople(rows => rows.map(p => ({ ...p, speaking: false })));
    setAgentState(agentMuted ? "muted" : "listening"); setNotice("Gather gave the floor back to the room.");
  }
  async function toggleMic() {
    const current = room.current;
    if (mode !== "live" || !current || micBusy || reconnecting) return;
    setMicBusy(true); setMicError("");
    try {
      await current.localParticipant.setMicrophoneEnabled(!micOn,
        { echoCancellation: true, noiseSuppression: true });
      if (room.current === current) setMicOn(current.localParticipant.isMicrophoneEnabled);
    } catch (error) {
      if (room.current !== current) return;
      setMicOn(current.localParticipant.isMicrophoneEnabled);
      const denied = error instanceof Error && ["NotAllowedError", "PermissionDeniedError"].includes(error.name);
      setMicError(denied
        ? "Microphone permission was denied. Allow it in your browser’s site settings, then try again. You can still listen."
        : "Your microphone is unavailable. Check your device, then try again. You can still listen.");
    } finally {
      if (room.current === current) setMicBusy(false);
    }
  }
  async function enableAudio() {
    try {
      await room.current?.startAudio();
      if (room.current?.canPlaybackAudio) setNeedsAudio(false);
    } catch { setNotice("Audio is still blocked. Check your browser’s sound settings."); }
  }
  async function leave() {
    attempt.current++; clearDemo();
    const current = room.current;
    const connecting = modeRef.current === "connecting";
    const next = connecting && !hasLiveTranscript ? "preview" : "ended";
    modeRef.current = next;
    room.current = null;
    current?.removeAllListeners();
    await current?.disconnect();
    audioRoot.current?.replaceChildren(); setMicOn(false); setAgentPresent(false); setPeople(next === "preview" ? SAMPLES : []);
    setAgentState("listening"); setMode(next); setPanel("transcript");
    if (connecting && next === "preview") setModal("join");
    if (!connecting) setConnectionError("");
    setReconnecting(false); setMicError(""); setMicBusy(false);
    setNeedsAudio(false); setNotice("");
  }
  async function joinLive(event: React.FormEvent) {
    event.preventDefault();
    if (!consent || !name.trim() || !configured || modeRef.current === "connecting") return;
    clearDemo();
    const generation = ++attempt.current;
    const previousMode = mode === "ended" ? "ended" : "preview";
    const code = roomCode || `gather-${crypto.randomUUID().replaceAll("-", "")}`;
    const previous = room.current;
    room.current = null;
    previous?.removeAllListeners();
    setRoomCode(code); setMode("connecting"); modeRef.current = "connecting"; setModal(null);
    setReconnecting(false); setJoinError(""); setAgentError(""); setAgentWaitExpired(false);
    setMicError(""); setMicBusy(false); setNeedsAudio(false); setAgentPresent(false); setNotice("");
    let connection: Room | null = null;
    let failureMessage = "Couldn’t connect to the room. Check your connection and try again.";
    try {
      await previous?.disconnect();
      if (generation !== attempt.current) return;
      audioRoot.current?.replaceChildren();
      const response = await fetch("/api/token", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), room: code, ...(guestInvite ? { invite: guestInvite } : { hostKey }) }) });
      const data = await response.json() as { token: string; url: string; role: "host" | "guest"; invite?: string; error?: string };
      if (response.status === 403) {
        failureMessage = guestInvite ? "This invitation is invalid or has expired. Ask the host for a fresh link." : "That host key didn’t match. Check it and try again.";
      }
      if (response.status === 400 && data.error) failureMessage = data.error;
      if (response.status === 503) failureMessage = "Live rooms are temporarily unavailable. Try again in a moment.";
      if (!response.ok) throw new Error(data.error || failureMessage);
      const { Room: LiveRoom, RoomEvent, Track, ParticipantKind } = await import("livekit-client");
      if (generation !== attempt.current) return;
      connection = new LiveRoom({ adaptiveStream: true, dynacast: true,
        audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true } });
      room.current = connection; const current = connection;
      const refresh = () => {
        if (room.current !== current) return;
        const everyone: Participant[] = [current.localParticipant, ...current.remoteParticipants.values()];
        const agentJoined = everyone.some(p => p.kind === ParticipantKind.AGENT && p.name === "Gather · AI");
        setAgentPresent(agentJoined);
        if (agentJoined) setAgentWaitExpired(false);
        setPeople(everyone.filter(p => p.kind !== ParticipantKind.AGENT).map((p, i) => ({
          id: p.identity, name: p.name || "Participant",
          detail: p === current.localParticipant ? "You" : "",
          color: ["lilac", "sage", "sand", "blue"][i % 4], speaking: p.isSpeaking, muted: !p.isMicrophoneEnabled,
        }))); setMicOn(current.localParticipant.isMicrophoneEnabled);
      };
      [RoomEvent.ParticipantConnected, RoomEvent.ParticipantDisconnected, RoomEvent.ParticipantNameChanged,
        RoomEvent.ActiveSpeakersChanged,
        RoomEvent.TrackMuted, RoomEvent.TrackUnmuted, RoomEvent.LocalTrackPublished,
        RoomEvent.LocalTrackUnpublished].forEach(e => current.on(e, refresh));
      current.on(RoomEvent.TrackSubscribed, track => {
        if (track.kind === Track.Kind.Audio) { const audio = track.attach() as HTMLAudioElement;
          audioRoot.current?.appendChild(audio); void audio.play().catch(() => setNeedsAudio(true)); }
        refresh();
      });
      current.on(RoomEvent.TrackUnsubscribed, track => track.detach().forEach(e => e.remove()));
      current.on(RoomEvent.AudioPlaybackStatusChanged, () => setNeedsAudio(!current.canPlaybackAudio));
      const reconnect = () => { setReconnecting(true); setNotice(""); };
      current.on(RoomEvent.SignalReconnecting, reconnect);
      current.on(RoomEvent.Reconnecting, reconnect);
      current.on(RoomEvent.Reconnected, () => {
        setReconnecting(false); setNotice("You’re connected again."); refresh();
      });
      current.on(RoomEvent.DataReceived, (payload, participant, _kind, topic) => {
        if (topic !== "gather.events" || participant?.kind !== ParticipantKind.AGENT || payload.length > 20000) return;
        try { const item = acceptAgentEvent(JSON.parse(new TextDecoder().decode(payload))); if (!item) return;
          if (item.type === "transcript") addMessage(item.name, item.text, item.role);
          if (item.type === "agent_state") {
            setAgentState(item.state); setAgentMuted(Boolean(item.muted));
            if (item.state === "thinking" || item.state === "speaking") setAgentError("");
          }
          if (item.type === "settings") setQuietMs(item.quiet_ms);
          if (item.type === "interrupted") setNotice("Gather paused for a participant.");
          if (item.type === "error") setAgentError(item.message);
        } catch { /* Ignore malformed room messages. */ }
      });
      current.on(RoomEvent.Disconnected, () => {
        if (generation !== attempt.current || modeRef.current !== "live") return;
        room.current = null; current.removeAllListeners(); audioRoot.current?.replaceChildren();
        setMode("ended"); modeRef.current = "ended"; setMicOn(false); setPeople([]); setAgentPresent(false);
        setReconnecting(false); setNeedsAudio(false); setMicError(""); setMicBusy(false); setNotice("");
        setConnectionError("The connection ended. Rejoin to get back to the room.");
      });
      await current.connect(data.url, data.token);
      if (generation !== attempt.current) { await current.disconnect(); return; }
      void current.startAudio().catch(() => { if (room.current === current) setNeedsAudio(true); });
      setHasLiveTranscript(true);
      followTranscript.current = true;
      setMessages([]); setElapsed(0); setAgentMuted(false); setAgentState("listening");
      setPanel("transcript"); setInput(""); setConnectionError("");
      setRole(data.role); setShareInvite(data.invite || "");
      setMode("live"); modeRef.current = "live"; refresh();
    } catch {
      connection?.removeAllListeners();
      await connection?.disconnect(); if (generation !== attempt.current) return;
      room.current = null; audioRoot.current?.replaceChildren();
      setMode(previousMode); modeRef.current = previousMode;
      setPeople(previousMode === "preview" ? SAMPLES : []);
      setJoinError(failureMessage);
      setModal("join");
    }
  }
  async function ask(event: React.FormEvent, prompt = input) {
    event.preventDefault();
    if (!prompt.trim() || agentMuted || reconnecting || (mode !== "demo" && mode !== "live")) return;
    if (mode === "live" && room.current) {
      if (!agentPresent) return;
      try { await room.current.localParticipant.publishData(new TextEncoder().encode(JSON.stringify({ text: prompt.slice(0, 1000) })),
        { reliable: true, topic: "gather.ask" }); setInput(""); }
      catch { setNotice("Your question did not reach Gather. Please try again."); } return;
    }
    clearDemo(); followTranscript.current = true;
    setNotice("");
    setPeople(rows => rows.map(p => ({ ...p, speaking: false })));
    addMessage("You", prompt); setInput("");
    demoReply(/summar|recap|decid|action/i.test(prompt)
      ? "In this sample discussion, Praveen wanted a more personal welcome, Rohit suggested leading with a question, and Saijeet proposed starting with a small group. The next step is to compare that approach with the existing feature tour."
      : "Here’s one possibility for this sample discussion: test a single welcoming question before the feature tour. Keep the experiment small, and agree on what a useful first session looks like before choosing a winner.");
  }
  async function copyInvite() {
    if (mode !== "live" || !shareInvite) return;
    const invitation = `${window.location.origin}/?room=${roomCode}#invite=${shareInvite}`;
    try {
      await navigator.clipboard.writeText(invitation);
      setCopied(true); setTimeout(() => setCopied(false), 2000);
    } catch { setModal("share"); }
  }
  function downloadTranscript() {
    const text = ["Gather · The idea room", hasLiveTranscript ? "Live room transcript" : "Scripted demo transcript", "",
      ...messages.map(m => `[${m.time}] ${m.name}${m.role === "assistant" ? " (AI)" : ""}: ${m.interrupted ? "[Interrupted] " : ""}${m.text}`)].join("\n");
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const a = document.createElement("a"); a.href = url; a.download = "gather-transcript.txt"; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const live = mode === "live";
  const demo = mode === "demo";
  const inRoom = demo || live;
  const canControl = demo || (live && role === "host" && agentPresent && !reconnecting);
  const canAsk = !agentMuted && (demo || (live && agentPresent && !reconnecting));
  const busyAgent = ["waiting", "thinking", "speaking"].includes(agentState);
  const isGuest = Boolean(guestInvite);
  const showLiveLobby = configured && mode === "preview";
  const roomStatus = live ? reconnecting ? "Reconnecting" : "Live room" :
    mode === "connecting" ? "Connecting" : configured ? "Live rooms" : "Scripted demo";
  const stateLabel = live && !agentPresent ? agentWaitExpired ? "Unavailable" : "Joining…" :
    agentMuted ? "Paused" : !inRoom ? "Sample AI participant" :
    ({ listening: "Listening", waiting: "Waiting for quiet", thinking: "Thinking", speaking: "Speaking" }[agentState] || "Listening");

  function openInvitedRoom(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    let invitation: ReturnType<typeof invitationFrom> = null;
    try {
      const url = new URL(pastedInvite.trim(), window.location.origin);
      if (url.origin === window.location.origin) invitation = invitationFrom(url);
    } catch { /* The invite field shows the validation error below. */ }
    if (!invitation) {
      setInviteError("Paste a Gather invitation link from the room’s host.");
      return;
    }
    const { code, invite } = invitation;
    const params = new URLSearchParams({ room: code });
    const fragment = new URLSearchParams({ invite });
    window.history.replaceState(window.history.state, "", `/?${params}#${fragment}`);
    setRoomCode(code); setGuestInvite(invite); setInviteError(""); setJoinError(""); setModal("join");
  }

  function openHostRoom() {
    if (guestInvite) window.history.replaceState(window.history.state, "", "/");
    setRoomCode(""); setGuestInvite(""); setShareInvite(""); setJoinError(""); setModal("join");
  }

  function showConversation() {
    setPanel("transcript");
    conversationPanel.current?.focus({ preventScroll: true });
    conversationPanel.current?.scrollIntoView({ block: "nearest" });
  }

  return (
    <div className={`app-shell${demo ? " demo-active" : live ? " live-active" : ""}`}>
      <a className="skip-link" href="#gather-room">Skip to room</a>
      <aside className="sidebar" aria-label="Gather navigation">
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- Reloading the lobby disconnects audio and clears the invite. */}
        <a className="brand" href="/" aria-label="Gather home"><span className="brand-icon"><GatherMark size={29} /></span>gather</a>
        <div className="workspace-label">Group audio with AI</div>
        <button className="new-room" onClick={() => setModal("help")} aria-label="How it works"><HelpCircle size={17} /> How it works</button>
        {!showLiveLobby && <>
          <button className="nav-item selected" onClick={showConversation} aria-label="The idea room transcript"><Headphones size={18} /> The idea room</button>
          <button className="nav-item" onClick={downloadTranscript} disabled={!messages.length} aria-label="Download notes"><Download size={17} /> Download notes</button>
        </>}
        <div className="sidebar-note">
          <div className="nav-label">Room details</div>
          <div className="room-detail"><Headphones size={15} /> Audio only</div>
          <div className="room-detail"><GatherMark size={15} /> AI speaks when invited</div>
          <div className="room-detail"><ShieldCheck size={15} /> No in-app recording</div>
        </div>
      </aside>

      <div className="main-shell">
        <header className="topbar">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- Reloading the lobby disconnects audio and clears the invite. */}
          <a className="mobile-brand" href="/" aria-label="Gather home"><GatherMark size={21} /> gather</a>
          <span className="breadcrumb">Gather <span>/</span> <strong>{showLiveLobby ? "Live rooms" : "The idea room"}</strong></span>
          <div className="topbar-right">
            <span className={`connection-pill ${live && !reconnecting ? "connected" : ""}`} role="status"><i aria-hidden="true" />{roomStatus}</span>
            <button className="icon-button topbar-help" aria-label="How Gather works" onClick={() => setModal("help")}><HelpCircle size={20} /></button>
          </div>
        </header>
        <main id="gather-room" tabIndex={-1}>
          <section className="room-heading" aria-labelledby="room-heading">
            <div>
              <h1 id="room-heading">{showLiveLobby ? "Gather around" : "The idea room"}</h1>
              {(showLiveLobby || demo || mode === "preview") && <p>{demo ? "Watch Gather wait for a pause, then try asking for a recap." :
                "A group audio room with an AI participant that waits for its turn."}</p>}
              {!configured && !inRoom && mode !== "connecting" && <p className="demo-description">Try a scripted conversation in seconds. No account, microphone, or API key needed.</p>}
            </div>
            <div className="heading-actions">
              {!configured && !live && mode !== "connecting" && <button className="primary-button demo-start" onClick={startDemo} ref={demoStartButton}><Play size={16} />{demo ? "Replay demo" : "Try demo"}</button>}
              {showLiveLobby && <>
                <button ref={createOrJoinButton} className="primary-button demo-start" onClick={isGuest ? () => setModal("join") : openHostRoom}>
                  {isGuest ? <Headphones size={16} /> : <Plus size={16} />}{isGuest ? "Join live room" : "Create live room"}
                </button>
                <button ref={pasteInviteButton} className="invite-button" onClick={() => { setInviteError(""); setModal("invite"); }}><Link2 size={16} /> Join with an invite</button>
              </>}
              {!configured && !inRoom && mode !== "connecting" && <button className="invite-button" onClick={() => setModal("join")}><HelpCircle size={16} /> About live rooms</button>}
              {configured && mode === "ended" && <button className="invite-button" onClick={openHostRoom}><Plus size={16} /> Start a new room</button>}
              {live && role === "host" && <button className="invite-button" onClick={copyInvite} disabled={reconnecting}>
                {copied ? <Check size={16} /> : <Link2 size={16} />}{copied ? "Link copied" : "Copy invite"}
              </button>}
            </div>
            {showLiveLobby && !isGuest && <p className="lobby-access">Hosts use a private key. Guests join with an invite and a display name.</p>}
          </section>

          {live && <div className="live-toolbar">
            <div className="call-controls" role="group" aria-label="Call controls">
              <button ref={callMic} className={`control-button call-mic ${micOn ? "mic-on" : "off"}`} onClick={toggleMic}
                disabled={reconnecting} aria-disabled={micBusy} aria-label={micOn ? "Mute microphone" : "Unmute microphone"}
                aria-describedby="microphone-status">
                {micOn ? <Mic size={18} /> : <MicOff size={18} />}<span>{micOn ? "Mute" : "Unmute"}</span>
              </button>
              {role === "host" && <button className="control-button stop-gather" aria-label="Stop Gather" title="Stop Gather"
                disabled={!canControl || !busyAgent} onClick={interrupt}><Square size={16} /><span>Stop Gather</span></button>}
              <button className="control-button transcript-jump" aria-label="Show transcript" title="Show transcript" onClick={showConversation}>
                <MessageSquare size={18} /><span>Transcript</span>
              </button>
              <span className="live-mic-status" id="microphone-status" role="status">{micBusy ? "Checking microphone…" : micOn ? "Microphone on" : "Microphone off"}</span>
              <button className="leave-button" onClick={leave} aria-label="Leave room"><PhoneOff size={17} /><span>Leave</span></button>
            </div>
            {needsAudio && !reconnecting && <button className="audio-enable" onClick={enableAudio}><Volume2 size={17} /> Enable room audio</button>}
            <div className="live-feedback" role="status">
              {reconnecting && <p>Connection interrupted. Reconnecting to the room…</p>}
              {!reconnecting && micError && <p>{micError}</p>}
              {!reconnecting && agentError && <p>{agentError}</p>}
            </div>
          </div>}
          {showLiveLobby ? (
            <section className="live-lobby" aria-labelledby="live-lobby-title">
              <div className="live-lobby-art"><AcousticSculpture active={false} /></div>
              <div className="live-lobby-copy">
                <h2 id="live-lobby-title">A seat for Gather</h2>
                <p>Share an invitation, then say <strong>“Hey Gather”</strong> when you want it to weigh in. It waits for everyone to finish and stops if someone starts speaking.</p>
                <span><MicOff size={17} /> Everyone joins with their microphone off.</span>
              </div>
            </section>
          ) : <div className={`meeting-layout${mode === "connecting" ? " connecting-layout" : ""}`}>
            <section className="stage-column" aria-label={live ? "Live participants" : demo || mode === "preview" ? "Sample participants" : "Room connection"}>
              {(inRoom || mode === "preview") && <div className="stage-toolbar">
                <div>
                  <span className="room-dot" aria-hidden="true" />{live ? "In the room" : "Sample room"}
                  <span className="participant-total" aria-label={live ? `${people.length + Number(agentPresent)} participants` : "4 sample seats"}>
                    <Users size={14} aria-hidden="true" />{live ? people.length + Number(agentPresent) : 4}
                  </span>
                </div>
                <span className="meeting-timer">{live || demo ? clock(elapsed) : "Room preview"}</span>
              </div>}
              {mode === "connecting" ? (
                <div className="ended-room" ref={roomFeedback} tabIndex={-1}>
                  <Headphones size={40} aria-hidden="true" /><h2>Connecting to the room</h2>
                  <p>Your microphone will stay off when you join.</p>
                  <button className="leave-button" aria-label="Cancel connection" onClick={leave}><X size={17} /> Cancel</button>
                </div>
              ) : mode === "ended" ? (
                <div className="ended-room" ref={roomFeedback} tabIndex={-1}>
                  <Headphones size={40} aria-hidden="true" />
                  <h2>{connectionError ? "Disconnected" : "You left the room"}</h2>
                  <p>{connectionError || "Your transcript stays available in this tab."}</p>
                  {hasLiveTranscript && configured && <button className="primary-button" onClick={() => setModal("join")}>Rejoin live room</button>}
                </div>
              ) : (
                <div className={`participant-grid${people.length > 3 ? " many" : ""}${live && people.length === 2 ? " trio" : ""}`}>
                  {people.map(person => (
                    <article key={person.id} className={`person-card ${person.color} ${person.speaking ? "is-speaking" : ""}`}>
                      <span className="card-corner" aria-hidden="true"><span className="signal-bars"><i /><i /><i /></span></span>
                      <div className="avatar-wrap" aria-hidden="true"><div className="person-avatar">{initials(person.name)}</div>{person.speaking && <span className="speaking-ring" />}</div>
                      <div className="person-footer">
                        <div><strong>{person.name}</strong>{person.detail && <small>{person.detail}</small>}</div>
                        <span className={`mic-indicator ${person.speaking ? "speaking" : ""}`} role="img" aria-label={person.muted ? "Microphone off" : person.speaking ? "Speaking" : "Microphone on"}>
                          {person.muted ? <MicOff size={15} /> : person.speaking ? <AudioLines size={17} /> : <Mic size={15} />}
                        </span>
                      </div>
                    </article>
                  ))}
                  <article className={`person-card agent-card ${agentState === "speaking" ? "is-speaking" : ""}`}>
                    <div className="ai-badge"><GatherMark size={12} /> AI participant</div>
                    <div className={`orb-container ${agentState === "speaking" ? "speaking" : ""} ${agentState === "thinking" ? "thinking" : ""}`}>
                      <AcousticSculpture active={agentState === "speaking" || agentState === "thinking"} />
                    </div>
                    <div className="person-footer">
                      <div><strong>Gather</strong><small aria-live="polite"><i className={agentMuted ? "paused-dot" : "listening-dot"} />{stateLabel}</small></div>
                      {canControl && <button className="mic-indicator agent-pause" onClick={toggleAgent} aria-label={agentMuted ? "Resume Gather" : "Pause Gather"}>
                        {agentMuted ? <Volume2 size={16} /> : <Waves size={17} />}
                      </button>}
                    </div>
                  </article>
                </div>
              )}
              {live && <div className="agent-hint">
                <span><GatherMark size={17} /></span>
                <p>{!agentPresent ? (agentWaitExpired ? "Gather is unavailable. You can still talk with everyone in the room." : "Gather is connecting. You can talk while you wait.") :
                  <>Say <strong>“Hey Gather”</strong> or send a question. Gather waits for everyone to finish.</>}</p>
              </div>}
              {demo && <div className="call-controls">
                <div className="control-center">
                  <button className="control-button transcript-jump" aria-label="Show transcript" title="Show transcript" onClick={showConversation}>
                    <MessageSquare size={18} /><span>Transcript</span>
                  </button>
                  <button className="leave-button" onClick={leave}><PhoneOff size={18} /><span>Leave demo</span></button>
                </div>
              </div>}
            </section>

            {mode !== "connecting" && <aside className="conversation-panel" aria-label="Conversation and preferences" ref={conversationPanel} tabIndex={-1}>
              <div className="panel-tabs" aria-label="Room panels">
                <button className={panel === "transcript" ? "active" : ""} aria-pressed={panel === "transcript"} onClick={() => setPanel("transcript")}>Conversation</button>
                <button className={panel === "settings" ? "active" : ""} aria-pressed={panel === "settings"} onClick={() => setPanel("settings")}>Gather’s settings</button>
              </div>
              {panel === "transcript" ? <>
                {demo && <div className="demo-actions">
                  <button className="summary-button" onClick={e => void ask(e, "Gather, can you recap the conversation?")} disabled={!canAsk}><GatherMark size={15} /> Catch me up</button>
                  <button className="control-button stop-gather" aria-disabled={!busyAgent} onClick={interrupt}><Square size={15} /> Stop Gather</button>
                </div>}
                <div className="transcript-heading"><span>{hasLiveTranscript ? "Live transcript" : "Scripted transcript"}</span>
                  <button className="icon-button" aria-label="Download transcript" title="Download transcript" disabled={!messages.length} onClick={downloadTranscript}><Download size={17} /></button>
                </div>
                <div className="transcript-list" role="log" aria-label="Conversation transcript" tabIndex={0} ref={transcriptList}
                  onScroll={e => { const list = e.currentTarget; followTranscript.current = list.scrollHeight - list.clientHeight - list.scrollTop < 36; }}>
                  {!messages.length && <p className="transcript-empty">The transcript appears here as the room speaks.</p>}
                  {messages.map(m => <article className={`transcript-message ${m.role === "assistant" ? "ai-message" : ""}`} key={m.id}>
                    <span aria-hidden="true" className={`message-avatar ${m.role === "assistant" ? "ai" : (SAMPLES.find(person => person.name === m.name)?.color ?? "sand")}`}>{m.role === "assistant" ? <GatherMark size={15} /> : initials(m.name)}</span>
                    <div><div className="message-meta"><strong>{m.name}</strong>{m.role === "assistant" && <span className="message-ai-label">AI</span>}<span className="message-time">{m.time}</span>{m.interrupted && <span className="interrupted-label">Interrupted</span>}</div><p>{m.text}</p></div>
                  </article>)}
                </div>
                {inRoom && <div className="ask-area">
                  {!demo && <button className="summary-button" onClick={e => void ask(e, "Gather, can you recap the conversation?")} disabled={!canAsk}><GatherMark size={14} /> Catch me up</button>}
                  <form className="ask-form" onSubmit={ask}>
                    <input value={input} onChange={e => setInput(e.target.value)} maxLength={1000} placeholder={demo ? "Try a sample question…" : "Ask Gather a question…"} aria-label="Message Gather" disabled={!canAsk} />
                    <button type="submit" aria-label="Send message to Gather" disabled={!input.trim() || !canAsk}><Send size={16} /></button>
                  </form>
                  <small>{demo ? "Demo replies are scripted." : agentMuted ? "The host paused Gather’s replies." :
                    agentPresent ? "Questions and replies are shared with the room." :
                    agentWaitExpired ? "Gather is unavailable." : "You can ask a question when Gather joins."}</small>
                </div>}
              </> : <div className="settings-content">
                <div className="settings-intro"><span className="settings-orb"><GatherMark size={27} /></span><h2>Gather’s settings</h2>
                  {live && role === "guest" && <p>The host manages Gather’s settings. You can still ask Gather a question.</p>}
                  {!inRoom && <p>Start the demo to try these controls.</p>}
                </div>
                <div className="setting-row"><div><strong>Gather’s replies</strong><p>Pause replies for the room.</p></div>
                  <button role="switch" aria-checked={!agentMuted} aria-label="Gather responses enabled" disabled={!canControl} className={`switch ${!agentMuted ? "on" : ""}`} onClick={toggleAgent}><i /></button>
                </div>
                <div className="setting-detail">
                  <label htmlFor="quiet-gap">Wait for a quiet gap <span>{(quietMs / 1000).toFixed(1)}s</span></label>
                  <input id="quiet-gap" type="range" min="600" max="1800" step="100" value={quietMs} disabled={!canControl}
                    onChange={e => { const value = Number(e.target.value); setQuietMs(value); quietRef.current = value; }}
                    onPointerUp={() => void sendControl("quiet_ms", quietRef.current)} onKeyUp={() => void sendControl("quiet_ms", quietRef.current)} />
                  <p>Gather waits this long after everyone stops speaking.</p>
                </div>
                {!live && <div className="setting-row"><div><strong>Demo voice</strong><p>Read sample replies aloud.</p></div>
                  <button role="switch" aria-checked={speakingVoice} aria-label="Demo voice enabled" className={`switch ${speakingVoice ? "on" : ""}`} onClick={() => {
                    const enabled = !speakingVoice; setSpeakingVoice(enabled); demoVoice.current = enabled;
                    if (!enabled && currentSpeech.current) {
                      clearDemo();
                      setAgentState("listening");
                    }
                  }}><i /></button>
                </div>}
                <div className="settings-footnote"><ShieldCheck size={17} /><p>Transcripts stay in this tab until you download them. Live audio is processed by LiveKit and Google.</p></div>
              </div>}
            </aside>}
          </div>}
        </main>
      </div>
      <div ref={audioRoot} className="remote-audio" />
      {notice && <div className="toast" role="status"><span>{notice}</span><button aria-label="Dismiss notification" onClick={() => setNotice("")}><X size={15} /></button></div>}
      {modal && <div className="modal-backdrop" onClick={e => { if (e.target === e.currentTarget) setModal(null); }}>
        <section ref={modalRef} className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
          <button className="modal-close icon-button" aria-label="Close dialog" onClick={() => setModal(null)}><X size={20} /></button>
          <span className="modal-emblem"><GatherMark size={29} /></span>
          <h2 id="modal-title">{modal === "help" ? "How Gather works" : modal === "share" ? "Invite someone" : modal === "invite" ? "Join with an invite" : !configured ? "Live rooms" : isGuest ? "Join the live room" : "Host a live room"}</h2>
          {modal === "share" ? <>
            <p>Send this link to the people you’d like in the room. Invitations expire after two hours.</p>
            <input className="share-link" aria-label="Invitation link" data-initial-focus readOnly value={`${window.location.origin}/?room=${roomCode}#invite=${shareInvite}`} onFocus={e => e.target.select()} />
          </> : modal === "invite" ? <form onSubmit={openInvitedRoom}>
            <label htmlFor="room-invite">Invitation link</label>
            <input id="room-invite" data-initial-focus value={pastedInvite} onChange={e => { setPastedInvite(e.target.value); setInviteError(""); }}
              aria-describedby={inviteError ? "invite-error" : undefined} aria-invalid={Boolean(inviteError)}
              maxLength={500} autoComplete="off" spellCheck={false} required />
            {inviteError && <p id="invite-error" className="form-error" role="alert">{inviteError}</p>}
            <button type="submit" className="primary-button">Open invitation</button>
          </form> : modal === "join" ? !configured ? <>
            <p>This site runs the scripted demo. A live room uses LiveKit and an invitation from the host. Everyone joins with their microphone off.</p>
            <button className="primary-button" data-initial-focus onClick={startDemo}><Play size={16} /> Try demo</button>
          </> : <>
            <p>{isGuest ? "You were invited to the idea room. You can listen before turning on your microphone." : "Use your host key to open a room and invite your group."}</p>
            <form onSubmit={joinLive}>
              {joinError && <p className="form-error join-error" ref={joinFeedback} tabIndex={-1} aria-live="polite">{joinError}</p>}
              <label htmlFor="display-name">Display name</label>
              <input id="display-name" data-initial-focus value={name} onChange={e => setName(e.target.value)} maxLength={40} autoComplete="nickname" required />
              {!isGuest && <>
                <label htmlFor="host-key">Host key</label>
                <input id="host-key" type="password" autoComplete="off" value={hostKey} onChange={e => setHostKey(e.target.value)} maxLength={200} required />
              </>}
              <label className="consent"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} />
                <span>I agree to share my voice with the room and with LiveKit and Google for live transcription and responses.</span>
              </label>
              <button type="submit" className="primary-button" disabled={!consent || !name.trim() || (!isGuest && !hostKey)}>Join with microphone off</button>
              {isGuest && joinError && <button type="button" className="text-button another-invite"
                onClick={() => { setPastedInvite(""); setInviteError(""); setModal("invite"); }}>Use another invite</button>}
            </form>
          </> : <>
            <p>Gather is the AI participant in a group audio room. It listens to the conversation and adds a thought when invited.</p>
            <div className="help-items">
              <p><strong>Call on Gather.</strong> Say its name or send a question from the conversation panel.</p>
              <p><strong>Keep the floor.</strong> Gather waits for everyone to finish, then stops if someone starts speaking.</p>
              {!configured && <p><strong>Try it in the demo.</strong> Watch the sample speakers and choose Catch me up to see a scripted reply.</p>}
            </div>
            {!configured && !inRoom && <button className="primary-button" onClick={startDemo}><Play size={16} /> Try demo</button>}
          </>}
        </section>
      </div>}
    </div>
  );
}
