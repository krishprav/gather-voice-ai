"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Participant, Room } from "livekit-client";
import { acceptAgentEvent } from "@/lib/room-contract.mjs";
import { AcousticSculpture, GatherMark } from "@/components/gather-symbol";
import { ArrowRight, AudioLines, Check, Download, Headphones, HelpCircle, Link2,
  MessageSquare, Mic, MicOff, MoreHorizontal, PhoneOff, Plus, Send, Settings2,
  ShieldCheck, Sparkles, Square, Users, Volume2, Waves, X } from "lucide-react";

type Mode = "preview" | "demo" | "connecting" | "live" | "ended";
type Person = { id: string; name: string; detail: string; color: string; speaking: boolean; muted: boolean };
type Message = { id: string; name: string; text: string; role: string; time: string };
const SAMPLES: Person[] = [
  { id: "maya", name: "Maya Chen", detail: "Sample participant", color: "sage", speaking: false, muted: false },
  { id: "alex", name: "Alex Rivera", detail: "Sample participant", color: "sand", speaking: false, muted: false },
  { id: "you", name: "You", detail: "Your seat", color: "lilac", speaking: false, muted: true },
];
const SEED: Message[] = [
  { id: "seed-1", name: "Maya Chen", role: "user", time: "00:12", text: "What if we made the first five minutes feel a little more personal?" },
  { id: "seed-2", name: "Alex Rivera", role: "user", time: "00:19", text: "I like that. Maybe we start with a question instead of a feature tour." },
];
const initials = (name: string) => name.split(" ").map(w => w[0]).slice(0, 2).join("").toUpperCase();
const clock = (s: number) => `${Math.floor(s / 60).toString().padStart(2, "0")}:${(s % 60).toString().padStart(2, "0")}`;

export default function Home() {
  const [mode, setMode] = useState<Mode>("preview");
  const [people, setPeople] = useState<Person[]>(SAMPLES);
  const [messages, setMessages] = useState<Message[]>(SEED);
  const [agentState, setAgentState] = useState("listening");
  const [agentMuted, setAgentMuted] = useState(false);
  const [micOn, setMicOn] = useState(false);
  const [configured, setConfigured] = useState(false);
  const [agentPresent, setAgentPresent] = useState(false);
  const [panel, setPanel] = useState<"transcript" | "settings">("transcript");
  const [modal, setModal] = useState<"join" | "help" | null>(null);
  const [name, setName] = useState("");
  const [roomCode, setRoomCode] = useState("");
  const [consent, setConsent] = useState(false);
  const [input, setInput] = useState("");
  const [notice, setNotice] = useState("");
  const [elapsed, setElapsed] = useState(0);
  const [quietMs, setQuietMs] = useState(900);
  const [needsAudio, setNeedsAudio] = useState(false);
  const [speakingVoice, setSpeakingVoice] = useState(false);
  const [copied, setCopied] = useState(false);
  const room = useRef<Room | null>(null);
  const audioRoot = useRef<HTMLDivElement>(null);
  const transcriptEnd = useRef<HTMLDivElement>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const attempt = useRef(0);
  const elapsedRef = useRef(elapsed);
  const demoVoice = useRef(false);
  const mutedRef = useRef(false);
  const transcriptKind = useRef("Scripted demo transcript");
  const modeRef = useRef(mode);
  const quietRef = useRef(quietMs);
  const modalRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!modal) return;
    const previous = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusable = () => Array.from(modalRef.current?.querySelectorAll<HTMLElement>(
      'button:not(:disabled), input:not(:disabled), a[href], [tabindex="0"]') || []);
    focusable()[0]?.focus();
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setModal(null);
      if (event.key !== "Tab") return;
      const nodes = focusable(), first = nodes[0], last = nodes[nodes.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener("keydown", keydown);
    return () => { document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", keydown); previous?.focus(); };
  }, [modal]);

  useEffect(() => { elapsedRef.current = elapsed; }, [elapsed]);
  useEffect(() => { modeRef.current = mode; }, [mode]);
  useEffect(() => { quietRef.current = quietMs; }, [quietMs]);
  useEffect(() => { mutedRef.current = agentMuted; }, [agentMuted]);
  useEffect(() => {
    fetch("/api/config").then(r => r.json()).then(v => {
      setConfigured(Boolean((v as { configured?: boolean }).configured));
    }).catch(() => {});
    const invited = new URLSearchParams(window.location.search).get("room");
    if (invited && /^gather-[a-z0-9]{8,24}$/.test(invited)) { setRoomCode(invited); setModal("join"); }
    return () => { attempt.current++; timers.current.forEach(clearTimeout);
      void room.current?.disconnect(); if (demoVoice.current) window.speechSynthesis?.cancel(); };
  }, []);
  useEffect(() => {
    if (mode !== "demo" && mode !== "live") return;
    const timer = setInterval(() => setElapsed(n => n + 1), 1000);
    return () => clearInterval(timer);
  }, [mode]);
  useEffect(() => { transcriptEnd.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, [messages]);
  useEffect(() => { if (!notice) return; const timer = setTimeout(() => setNotice(""), 6500);
    return () => clearTimeout(timer); }, [notice]);
  const addMessage = useCallback((speaker: string, text: string, role = "user") => {
    setMessages(rows => [...rows.slice(-199), { id: crypto.randomUUID(), name: speaker,
      text, role, time: clock(elapsedRef.current) }]);
  }, []);
  function clearDemo() {
    timers.current.forEach(clearTimeout); timers.current = [];
    if (demoVoice.current) window.speechSynthesis?.cancel();
  }
  function later(callback: () => void, ms: number) { timers.current.push(setTimeout(callback, ms)); }
  function demoReply(text: string) {
    if (mutedRef.current) return;
    setAgentState("waiting"); later(() => setAgentState("thinking"), quietRef.current);
    later(() => {
      if (mutedRef.current) return;
      setAgentState("speaking"); addMessage("Gather", text, "assistant");
      if (demoVoice.current && "speechSynthesis" in window) {
        const speech = new SpeechSynthesisUtterance(text); speech.rate = 1.03;
        speech.onend = speech.onerror = () => setAgentState("listening");
        window.speechSynthesis.speak(speech);
      } else later(() => setAgentState("listening"), 3200);
    }, quietRef.current + 650);
  }
  async function startDemo() {
    attempt.current++;
    const previous = room.current;
    room.current = null;
    previous?.removeAllListeners();
    await previous?.disconnect();
    audioRoot.current?.replaceChildren();
    setAgentPresent(false); setNeedsAudio(false);
    transcriptKind.current = "Scripted demo transcript";
    clearDemo(); setMode("demo"); modeRef.current = "demo"; setPeople(SAMPLES);
    setMessages(SEED); setElapsed(24); setAgentState("listening"); setAgentMuted(false);
    mutedRef.current = false; setMicOn(false); setModal(null);
    setNotice("Demo started. Participants and replies are scripted; your microphone stays off.");
    later(() => setPeople(rows => rows.map(p => ({ ...p, speaking: p.id === "maya" }))), 700);
    later(() => {
      addMessage("Maya Chen", "Gather, can you help us turn that into a simple experiment?");
      setPeople(rows => rows.map(p => ({ ...p, speaking: false })));
      demoReply("Try one welcoming question in the first session: ‘What brought you here today?’ Compare it with the feature tour, and see which group reaches their first useful moment sooner.");
    }, 2800);
  }
  async function sendControl(action: string, value?: unknown) {
    if (modeRef.current !== "live" || !room.current) return;
    try { await room.current.localParticipant.publishData(new TextEncoder().encode(JSON.stringify({ action, value })),
      { reliable: true, topic: "gather.control" }); }
    catch { setNotice("That change did not reach the room. Please try again."); }
  }
  async function toggleAgent() {
    const muted = !agentMuted;
    if (mode === "live") { await sendControl("mute", muted); return; }
    setAgentMuted(muted); mutedRef.current = muted; if (muted) clearDemo();
    setAgentState(muted ? "muted" : "listening");
  }
  function interrupt() {
    if (mode === "live") { void sendControl("interrupt"); return; }
    clearDemo(); setPeople(rows => rows.map(p => ({ ...p, speaking: false })));
    setAgentState(agentMuted ? "muted" : "listening"); setNotice("Gather gave the floor back to the room.");
  }
  async function toggleMic() {
    if (mode !== "live" || !room.current) { setNotice("Your microphone is off in the demo. Join a live room to talk."); return; }
    try { await room.current.localParticipant.setMicrophoneEnabled(!micOn,
      { echoCancellation: true, noiseSuppression: true }); setMicOn(!micOn); }
    catch { setNotice("Microphone access was unavailable. Check your browser permissions."); }
  }
  async function leave() {
    attempt.current++; clearDemo(); room.current?.removeAllListeners();
    await room.current?.disconnect(); room.current = null;
    audioRoot.current?.replaceChildren(); setMicOn(false); setAgentPresent(false); setPeople([]);
    setAgentState("listening"); setMode("ended"); modeRef.current = "ended";
    setNotice("You left the room. Your transcript is still available to download.");
  }
  async function joinLive(event: React.FormEvent) {
    event.preventDefault(); if (!consent || !name.trim() || !configured) return;
    clearDemo(); const generation = ++attempt.current;
    const previous = room.current;
    room.current = null;
    previous?.removeAllListeners();
    await previous?.disconnect();
    audioRoot.current?.replaceChildren();
    const code = roomCode || `gather-${crypto.randomUUID().replaceAll("-", "").slice(0, 12)}`;
    setRoomCode(code); setMode("connecting"); modeRef.current = "connecting"; setModal(null);
    let connection: Room | null = null;
    try {
      const response = await fetch("/api/token", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, room: code }) });
      const data = await response.json() as { token: string; url: string; error?: string };
      if (!response.ok) throw new Error(data.error || "Could not join this room.");
      const { Room: LiveRoom, RoomEvent, Track, ParticipantKind } = await import("livekit-client");
      if (generation !== attempt.current) return;
      connection = new LiveRoom({ adaptiveStream: true, dynacast: true,
        audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true } });
      room.current = connection; const current = connection;
      const refresh = () => {
        const everyone: Participant[] = [current.localParticipant, ...current.remoteParticipants.values()];
        setAgentPresent(everyone.some(p => p.kind === ParticipantKind.AGENT));
        setPeople(everyone.filter(p => p.kind !== ParticipantKind.AGENT).map((p, i) => ({
          id: p.identity, name: p === current.localParticipant ? `${name} (you)` : p.name || "Participant",
          detail: p === current.localParticipant ? "You’re in the room" : "In the room",
          color: ["lilac", "sage", "sand", "blue"][i % 4], speaking: p.isSpeaking, muted: !p.isMicrophoneEnabled,
        }))); setMicOn(current.localParticipant.isMicrophoneEnabled);
      };
      [RoomEvent.ParticipantConnected, RoomEvent.ParticipantDisconnected, RoomEvent.ActiveSpeakersChanged,
        RoomEvent.TrackMuted, RoomEvent.TrackUnmuted, RoomEvent.LocalTrackPublished,
        RoomEvent.LocalTrackUnpublished].forEach(e => current.on(e, refresh));
      current.on(RoomEvent.TrackSubscribed, track => {
        if (track.kind === Track.Kind.Audio) { const audio = track.attach() as HTMLAudioElement;
          audioRoot.current?.appendChild(audio); void audio.play().catch(() => setNeedsAudio(true)); }
        refresh();
      });
      current.on(RoomEvent.TrackUnsubscribed, track => track.detach().forEach(e => e.remove()));
      current.on(RoomEvent.AudioPlaybackStatusChanged, () => setNeedsAudio(!current.canPlaybackAudio));
      current.on(RoomEvent.Reconnecting, () => setNotice("Connection interrupted. Reconnecting to the room…"));
      current.on(RoomEvent.Reconnected, () => setNotice("You’re connected again."));
      current.on(RoomEvent.DataReceived, (payload, participant, _kind, topic) => {
        if (topic !== "gather.events" || participant?.kind !== ParticipantKind.AGENT || payload.length > 20000) return;
        try { const item = acceptAgentEvent(JSON.parse(new TextDecoder().decode(payload))); if (!item) return;
          if (item.type === "transcript") addMessage(item.name, item.text, item.role);
          if (item.type === "agent_state") { setAgentState(item.state); setAgentMuted(Boolean(item.muted)); }
          if (item.type === "settings") setQuietMs(item.quiet_ms);
          if (item.type === "interrupted") setNotice("Gather paused for a participant.");
          if (item.type === "error") setNotice(item.message);
        } catch { /* Ignore malformed room messages. */ }
      });
      current.on(RoomEvent.Disconnected, () => { if (generation !== attempt.current) return;
        setMode("ended"); modeRef.current = "ended"; setMicOn(false); setPeople([]); setAgentPresent(false);
        setNotice("The connection ended. You can join the room again."); });
      await current.connect(data.url, data.token);
      if (generation !== attempt.current) { await current.disconnect(); return; }
      await current.startAudio().catch(() => setNeedsAudio(true));
      transcriptKind.current = "Live room transcript";
      setMessages([]); setElapsed(0); setAgentMuted(false); setAgentState("listening");
      setMode("live"); modeRef.current = "live";
      window.history.replaceState({}, "", `?room=${code}`); refresh();
      setNotice("You joined with your microphone off. Turn it on when you’re ready.");
    } catch (error) {
      connection?.removeAllListeners();
      await connection?.disconnect(); if (generation !== attempt.current) return;
      room.current = null; setMode("preview"); modeRef.current = "preview";
      setNotice(error instanceof Error ? error.message : "Could not connect. Please try again.");
    }
  }
  async function ask(event: React.FormEvent, prompt = input) {
    event.preventDefault(); if (!prompt.trim() || agentMuted || mode === "connecting" || mode === "ended") return;
    if (mode === "live" && room.current) {
      if (!agentPresent) { setNotice("Gather has not joined yet. Start the voice agent service, then try again."); return; }
      try { await room.current.localParticipant.publishData(new TextEncoder().encode(JSON.stringify({ text: prompt.slice(0, 1000) })),
        { reliable: true, topic: "gather.ask" }); setInput(""); }
      catch { setNotice("Your question did not reach Gather. Please try again."); } return;
    }
    clearDemo(); if (mode === "preview") { setMode("demo"); modeRef.current = "demo"; }
    addMessage("You", prompt); setInput("");
    demoReply(/summar|recap|decid|action/i.test(prompt)
      ? "In this sample discussion, Maya suggested a more personal welcome and Alex proposed starting with a question. The next step is to compare that approach with the existing feature tour. No owner or deadline has been agreed yet."
      : "Here’s one possibility for this sample discussion: test a single welcoming question before the feature tour. Keep the experiment small, and agree on what a useful first session looks like before choosing a winner.");
    setNotice("This is a scripted sample response. Live AI answers become available in a connected room.");
  }
  async function copyInvite() {
    if (mode !== "live" || !roomCode) { setModal("join"); return; }
    try { await navigator.clipboard.writeText(`${window.location.origin}/?room=${roomCode}`);
      setCopied(true); later(() => setCopied(false), 2000); }
    catch { setNotice(`Room code: ${roomCode}. Copy this page’s address to invite someone.`); }
  }
  function downloadTranscript() {
    const text = ["Gather · The idea room", transcriptKind.current, "",
      ...messages.map(m => `[${m.time}] ${m.name}${m.role === "assistant" ? " (AI)" : ""}: ${m.text}`)].join("\n");
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const a = document.createElement("a"); a.href = url; a.download = "gather-transcript.txt"; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const live = mode === "live";
  const inRoom = mode === "demo" || live;
  const stateLabel = live && !agentPresent ? "Waiting to join" : agentMuted ? "Paused" :
    ({ listening: "Listening", waiting: "Waiting for the floor", thinking: "Considering a response", speaking: "Speaking" }[agentState] || "Listening");

  return <div className="app-shell">
    <aside className="sidebar">
      <a className="brand" href="/" aria-label="Gather home"><span className="brand-icon"><GatherMark size={29} /></span>gather</a>
      <div className="workspace-label"><span className="workspace-icon">W</span><div>Personal workspace<small>CONVERSATIONS, CONSIDERED.</small></div></div>
      <button className="new-room" onClick={() => { setRoomCode(""); setModal("join"); }}><Plus size={17} /> New conversation</button>
      <div className="nav-label">YOUR SPACE</div>
      <button className="nav-item selected" onClick={() => setPanel("transcript")}><Headphones size={18} />The idea room<span className="nav-live" /></button>
      <button className="nav-item" onClick={downloadTranscript}><MessageSquare size={18} />Conversation notes<Download size={14} className="nav-tail" /></button>
      <div className="sidebar-note"><div className="nav-label">ROOM DETAILS</div><div className="room-detail"><Headphones size={15} /><span>Audio only</span></div><div className="room-detail"><GatherMark size={15} /><span>AI speaks when invited</span></div><div className="room-detail"><ShieldCheck size={15} /><span>No recording in this app</span></div><button onClick={() => setModal("help")}>About this room <ArrowRight size={13} /></button></div>
      <div className="sidebar-bottom"><button className="nav-item" onClick={() => setPanel("settings")}><Settings2 size={18} />Room preferences</button><button className="nav-item" onClick={() => setModal("help")}><HelpCircle size={18} />A little help</button><div className="profile"><span>KP</span><div>Your workspace<small>Let’s make something good</small></div></div></div>
    </aside>
    <div className="main-shell">
      <header className="topbar"><div className="breadcrumb">Your space <span>/</span> <strong>The idea room</strong></div><div className="topbar-right"><span className={`connection-pill ${live ? "connected" : ""}`}><i />{live ? "Live room" : mode === "connecting" ? "Connecting" : "Demo preview"}</span><button className="icon-button" aria-label="Room preferences" onClick={() => setPanel(panel === "settings" ? "transcript" : "settings")}><MoreHorizontal size={22} /></button></div></header>
      <main>
        <section className="room-heading"><div><div className="eyebrow"><span>01</span> OPEN CONVERSATION</div><h1>The idea room</h1><p>Your people. One new perspective. Room to think.</p></div><button className="invite-button" onClick={copyInvite}>{copied ? <Check size={16} /> : <Plus size={16} />}{live ? copied ? "Link copied" : "Invite someone" : "Create live room"}</button></section>
        <div className="meeting-layout"><section className="stage-column">
          <div className="stage-toolbar"><div><span className="room-dot" />{live ? "IN THE ROOM" : "A LOOK INSIDE"}<span className="participant-total"><Users size={13} />{live ? people.length + Number(agentPresent) : 4}</span></div><span className="meeting-timer">{clock(elapsed)} <span>·</span> {live ? roomCode : "Sample conversation"}</span></div>
          {mode === "ended" ? <div className="ended-room"><Headphones size={40} /><h2>A good place to pause.</h2><p>You’ve left the room. Take your notes with you, or start another conversation.</p><button className="primary-button" onClick={() => setModal("join")}>Join a room <ArrowRight size={16} /></button><button className="text-button" onClick={startDemo}>Explore the demo</button></div> : <div className={`participant-grid ${people.length > 3 ? "many" : ""}`}>
            {people.map(person => <article key={person.id} className={`person-card ${person.color} ${person.speaking ? "is-speaking" : ""}`}><span className="card-corner"><span className="signal-bars"><i /><i /><i /></span></span><div className="avatar-wrap"><div className="person-avatar">{initials(person.name)}</div>{person.speaking && <span className="speaking-ring" />}</div><div className="person-footer"><div><strong>{person.name}</strong><small>{person.detail}</small></div><span className={`mic-indicator ${person.speaking ? "speaking" : ""}`}>{person.muted ? <MicOff size={15} /> : person.speaking ? <AudioLines size={17} /> : <Mic size={15} />}</span></div></article>)}
            <article className={`person-card agent-card ${agentState === "speaking" ? "is-speaking" : ""}`}><div className="ai-badge"><GatherMark size={12} /> AI PARTICIPANT</div><button className="agent-menu icon-button" aria-label={agentMuted ? "Resume Gather" : "Pause Gather"} onClick={toggleAgent}>{agentMuted ? <Volume2 size={17} /> : <MoreHorizontal size={20} />}</button><div className={`orb-container ${agentState === "speaking" ? "speaking" : ""} ${agentState === "thinking" ? "thinking" : ""}`}><AcousticSculpture active={agentState === "speaking" || agentState === "thinking"} /></div><div className="person-footer"><div><strong>Gather <span>AI</span></strong><small><i className={agentMuted ? "paused-dot" : "listening-dot"} />{stateLabel}</small></div><button className="mic-indicator agent-pause" onClick={toggleAgent} aria-label={agentMuted ? "Resume Gather" : "Pause Gather"}>{agentMuted ? <MicOff size={15} /> : <Waves size={17} />}</button></div></article>
          </div>}
          <div className="agent-hint"><span><GatherMark size={17} /></span><p>{live ? !agentPresent ? "Gather is waiting for the voice agent service to connect." : <>Say <strong>“Hey Gather”</strong> to bring a new perspective into the conversation.</> : <><strong>A seat for a new perspective.</strong> Explore the room before going live.</>}</p></div>
          <div className="call-controls"><span className="privacy-note"><ShieldCheck size={14} />{live ? "Audio shared with the room & AI" : "Your microphone is off"}</span><div className="control-center"><button className={`control-button ${micOn ? "" : "off"}`} onClick={toggleMic} aria-label={micOn ? "Mute microphone" : "Unmute microphone"}>{micOn ? <Mic size={20} /> : <MicOff size={20} />}</button><button className="control-button" aria-label="Stop Gather speaking" onClick={interrupt}><Square size={17} /></button><button className={`control-button ${panel === "transcript" ? "toggled" : ""}`} aria-label="Show conversation transcript" onClick={() => setPanel("transcript")}><MessageSquare size={19} /></button><span className="controls-divider" />{inRoom || mode === "connecting" ? <button className="leave-button" onClick={leave} aria-label="Leave room"><PhoneOff size={19} /><span>Leave</span></button> : <button className="primary-button demo-start" onClick={startDemo}>Try demo <ArrowRight size={17} /></button>}</div><span className="controls-label">{live ? "You’re in control" : "No sign-up needed"}</span></div>
          {needsAudio && live && <button className="audio-enable" onClick={() => void room.current?.startAudio().then(() => setNeedsAudio(false))}><Volume2 size={16} /> Click to hear the room</button>}
          <div className="below-stage"><span><span className="mini-orb"><GatherMark size={14} /></span>Human conversation. A little more perspective.</span><button onClick={() => setModal("help")}>How Gather works <ArrowRight size={13} /></button></div>
        </section>
        <aside className="conversation-panel"><div className="panel-tabs"><button className={panel === "transcript" ? "active" : ""} onClick={() => setPanel("transcript")}>Conversation</button><button className={panel === "settings" ? "active" : ""} onClick={() => setPanel("settings")}>Gather’s settings</button></div>
          {panel === "transcript" ? <><div className="transcript-heading"><span><i />{live ? "LIVE TRANSCRIPT" : "SAMPLE TRANSCRIPT"}</span><button className="icon-button" aria-label="Download transcript" onClick={downloadTranscript}><Download size={16} /></button></div><div className="transcript-list" role="log" aria-label="Conversation transcript"><div className="session-start"><span />{live ? "A new conversation begins" : "A little inspiration to get started"}<span /></div>{messages.map(m => <article className={`transcript-message ${m.role === "assistant" ? "ai-message" : ""}`} key={m.id}><span className={`message-avatar ${m.role === "assistant" ? "ai" : m.name.startsWith("Maya") ? "sage" : "sand"}`}>{m.role === "assistant" ? <GatherMark size={15} /> : initials(m.name)}</span><div><div className="message-meta"><strong>{m.name}</strong>{m.role === "assistant" && <span className="message-ai-label">AI</span>}<time>{m.time}</time></div><p>{m.text}</p></div></article>)}<div ref={transcriptEnd} /></div><div className="ask-area"><button className="summary-button" onClick={e => void ask(e, "Gather, can you recap the conversation?")} disabled={agentMuted || mode === "ended" || mode === "connecting"}><GatherMark size={14} /> Catch me up <ArrowRight size={13} /></button><form className="ask-form" onSubmit={ask}><input value={input} onChange={e => setInput(e.target.value)} maxLength={1000} placeholder="Ask Gather a question…" aria-label="Message Gather" disabled={mode === "ended" || mode === "connecting"} /><button type="submit" aria-label="Send message to Gather" disabled={!input.trim() || agentMuted || mode === "ended" || mode === "connecting"}><Send size={16} /></button></form><small>{live ? "Gather hears everyone. Responses are AI generated." : "Demo replies are scripted. No live audio is used."}</small></div></> : <div className="settings-content"><div className="settings-intro"><span className="settings-orb"><GatherMark size={27} /></span><h2>A thoughtful plus one.</h2><p>Give Gather a little direction, then let the conversation flow.</p></div><div className="setting-row"><div><strong>Gather’s microphone</strong><p>Pause the AI’s responses.</p></div><button role="switch" aria-checked={!agentMuted} aria-label="Gather responses enabled" className={`switch ${!agentMuted ? "on" : ""}`} onClick={toggleAgent}><i /></button></div><div className="setting-detail"><strong>When should Gather speak?</strong><div className="setting-choice"><Sparkles size={16} /><div>When invited<small>Say “Gather” or send a question.</small></div><Check size={16} /></div></div><div className="setting-detail"><label htmlFor="quiet-gap">Leave a little breathing room <span>{(quietMs / 1000).toFixed(1)}s</span></label><input id="quiet-gap" type="range" min="600" max="1800" step="100" value={quietMs} onChange={e => { const value = Number(e.target.value); setQuietMs(value); quietRef.current = value; }} onPointerUp={() => void sendControl("quiet_ms", quietMs)} onKeyUp={() => void sendControl("quiet_ms", quietMs)} /><p>Wait for everyone to finish before replying.</p></div><div className="setting-row"><div><strong>Demo voice</strong><p>Read sample replies aloud.</p></div><button role="switch" aria-checked={speakingVoice} aria-label="Demo voice enabled" disabled={live} className={`switch ${speakingVoice ? "on" : ""}`} onClick={() => { const enabled = !speakingVoice; setSpeakingVoice(enabled); demoVoice.current = enabled; if (!enabled) window.speechSynthesis?.cancel(); }}><i /></button></div><div className="settings-footnote"><ShieldCheck size={17} /><p>Transcripts stay in this tab until you download them. Live audio is processed by LiveKit and the AI provider.</p></div></div>}
        </aside></div>
      </main><footer className="page-footer"><span>DESIGNED FOR THE WAY WE THINK TOGETHER.</span><span>GATHER — CONVERSATION, WITH PERSPECTIVE.</span></footer>
    </div><div ref={audioRoot} className="remote-audio" />
    {notice && <div className="toast" role="status"><span>{notice}</span><button aria-label="Dismiss notification" onClick={() => setNotice("")}><X size={15} /></button></div>}
    {modal && <div className="modal-backdrop" onClick={e => { if (e.target === e.currentTarget) setModal(null); }}><section ref={modalRef} className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><button className="modal-close icon-button" aria-label="Close dialog" onClick={() => setModal(null)}><X size={20} /></button><span className="modal-emblem"><GatherMark size={29} /></span><h2 id="modal-title">{modal === "join" ? "There’s room for you." : "Meet your new plus one."}</h2>{modal === "join" ? <><p>A shared audio room for your people, and one thoughtful AI participant.</p>{!configured && <div className="setup-notice"><strong>Live rooms are not connected yet.</strong><p>This preview is ready to explore. Live calls need a LiveKit connection and a running Gather voice agent.</p><button className="text-button" onClick={startDemo}>Explore the demo <ArrowRight size={15} /></button></div>}<form onSubmit={joinLive}><label htmlFor="display-name">What should we call you?</label><input id="display-name" autoFocus value={name} onChange={e => setName(e.target.value)} maxLength={40} placeholder="Your name" required /><label htmlFor="room-code">Room code <span>(leave blank to create one)</span></label><input id="room-code" value={roomCode} onChange={e => setRoomCode(e.target.value)} pattern="gather-[a-z0-9]{8,24}" placeholder="gather-…" /><label className="consent"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} /><span>I agree to share my voice with the room and AI providers for live transcription and responses.</span></label><button type="submit" className="primary-button" disabled={!configured || !consent || !name.trim()}>Join with microphone off <ArrowRight size={17} /></button></form></> : <><p>Gather is an AI participant that listens to everyone and adds a thought when invited.</p><div className="help-items"><div><span>01</span><p><strong>Bring everyone into one room.</strong> Share the room link. Every person gets their own audio track.</p></div><div><span>02</span><p><strong>Invite a fresh perspective.</strong> Say “Gather” or ask a question in the conversation panel.</p></div><div><span>03</span><p><strong>The floor is always yours.</strong> Gather waits for a pause and stops when someone begins talking.</p></div></div><button className="primary-button" onClick={startDemo}>Take a look inside <ArrowRight size={17} /></button><small className="modal-fineprint">The demo uses sample participants and scripted responses.</small></>}</section></div>}
  </div>;
}
