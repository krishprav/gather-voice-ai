"""One speaking floor shared by every human track in a room.

No SDK dependency: the scheduling and cancellation policy can be tested offline.
"""

from __future__ import annotations

import asyncio
import re
import time
from collections import deque
from collections.abc import Awaitable, Callable


class FloorController:
    def __init__(
        self,
        generate: Callable[[list[dict]], Awaitable[str]],
        speak: Callable[[str], Awaitable[None]],
        interrupt: Callable[[], None],
        emit: Callable[[dict], Awaitable[None]],
        *,
        quiet_seconds: float = 0.9,
    ):
        self.generate = generate
        self.speak = speak
        self.interrupt = interrupt
        self.emit = emit
        self.quiet_seconds = quiet_seconds
        self.history: deque[dict] = deque(maxlen=80)
        self.speakers: set[str] = set()
        self.last_activity = time.monotonic()
        self.revision = 0
        self.pending = False
        self.muted = False
        self.state = "listening"
        self._worker: asyncio.Task | None = None
        self._work: asyncio.Task | None = None
        self._closed = False

    async def _state(self, state: str):
        self.state = state
        await self.emit({"type": "agent_state", "state": state, "muted": self.muted})

    def speech_started(self, identity: str):
        self.speakers.add(identity)
        self.last_activity = time.monotonic()
        self.revision += 1
        if self._work and not self._work.done():
            self.interrupt()
            self._work.cancel()

    def speech_ended(self, identity: str):
        self.speakers.discard(identity)
        self.last_activity = time.monotonic()

    async def utterance(self, identity: str, name: str, text: str, *, addressed=False):
        text = text.strip()[:2_000]
        if not text or self._closed:
            return
        self.history.append({"role": "user", "name": name[:60], "text": text})
        self.revision += 1
        self.last_activity = time.monotonic()
        await self.emit({"type": "transcript", "identity": identity, "name": name[:60],
                         "text": text, "role": "user"})
        if not self.muted and (addressed or re.search(r"\bgather\b", text, re.I)):
            self.pending = True
            self._ensure_worker()

    def _ensure_worker(self):
        if self._worker is None or self._worker.done():
            self._worker = asyncio.create_task(self._run())

    async def control(self, action: str, value=None):
        if action == "mute" and type(value) is bool:
            self.muted = value
            if self.muted:
                self.pending = False
                self.interrupt()
                if self._work:
                    self._work.cancel()
            await self._state("muted" if self.muted else "listening")
        elif action == "interrupt":
            self.pending = False
            self.interrupt()
            if self._work:
                self._work.cancel()
            await self._state("muted" if self.muted else "listening")
        elif action == "quiet_ms" and type(value) in (int, float) and 600 <= value <= 1800:
            self.quiet_seconds = value / 1000
            await self.emit({"type": "settings", "quiet_ms": value})

    async def _run(self):
        try:
            while self.pending and not self.muted and not self._closed:
                await self._state("waiting")
                while (self.speakers or
                       time.monotonic() - self.last_activity < self.quiet_seconds):
                    await asyncio.sleep(0.025)
                    if not self.pending or self.muted or self._closed:
                        return
                revision = self.revision
                snapshot = list(self.history)
                await self._state("thinking")
                started = time.monotonic()
                self._work = asyncio.create_task(self.generate(snapshot))
                try:
                    text = await asyncio.wait_for(self._work, timeout=30)
                except asyncio.CancelledError:
                    if self._closed:
                        raise
                    continue
                if revision != self.revision or self.speakers:
                    continue
                if self.muted or not self.pending or self._closed:
                    return
                if not text.strip():
                    self.pending = False
                    continue
                await self._state("speaking")
                await self.emit({"type": "response_latency",
                                 "ms": round((time.monotonic() - started) * 1000)})
                if revision != self.revision or self.speakers or self.muted or not self.pending:
                    continue
                self.pending = False
                self._work = asyncio.create_task(self.speak(text))
                try:
                    await asyncio.wait_for(self._work, timeout=60)
                except asyncio.CancelledError:
                    if self._closed:
                        raise
                    # The full generated reply was not necessarily heard by the group.
                    self.history.append({"role": "assistant", "name": "Gather",
                                         "text": "[Previous response interrupted by a participant.]"})
                    await self.emit({"type": "interrupted"})
                    continue
                self.history.append({"role": "assistant", "name": "Gather", "text": text})
                await self.emit({"type": "transcript", "identity": "gather-agent",
                                 "name": "Gather", "role": "assistant", "text": text})
        except Exception:
            self.pending = False
            self.interrupt()
            await self.emit({"type": "error", "message": "Gather could not respond. Try asking again."})
        finally:
            self._work = None
            if not self._closed:
                await self._state("muted" if self.muted else "listening")
            self._worker = None
            if self.pending and not self.muted and not self._closed:
                self._ensure_worker()

    async def aclose(self):
        self._closed = True
        self.pending = False
        self.interrupt()
        if self._work:
            self._work.cancel()
        if self._worker:
            self._worker.cancel()
            await asyncio.gather(self._worker, return_exceptions=True)
