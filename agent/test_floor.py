import asyncio
import unittest

from floor import FloorController


class FloorTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.events, self.calls, self.spoken = [], [], []
        self.interruptions = 0

        async def generate(history):
            self.calls.append(history)
            return "A response to " + history[-1]["text"]

        async def speak(text):
            self.spoken.append(text)

        async def emit(event):
            self.events.append(event)

        def interrupt():
            self.interruptions += 1

        self.floor = FloorController(generate, speak, interrupt, emit, quiet_seconds=.01)

    async def asyncTearDown(self):
        await self.floor.aclose()

    async def until(self, predicate):
        async with asyncio.timeout(2):
            while not predicate():
                await asyncio.sleep(.005)

    async def test_listens_to_unaddressed_conversation_without_answering(self):
        await self.floor.utterance("a", "Maya", "We should try a shorter introduction.")
        await asyncio.sleep(.04)
        self.assertEqual(self.calls, [])
        self.assertEqual(self.events[0]["name"], "Maya")

    async def test_waits_for_every_overlapping_speaker_and_keeps_names(self):
        self.floor.speech_started("a")
        self.floor.speech_started("b")
        await self.floor.utterance("a", "Maya", "Gather, what should we try?")
        self.floor.speech_ended("a")
        await self.floor.utterance("b", "Alex", "Keep the experiment small.")
        await asyncio.sleep(.05)
        self.assertEqual(self.spoken, [])
        self.floor.speech_ended("b")
        await self.until(lambda: len(self.spoken) == 1)
        self.assertEqual([m["name"] for m in self.calls[0]], ["Maya", "Alex"])
        self.assertIn("Keep the experiment small", self.spoken[0])

    async def test_new_speaker_cancels_generation_and_rebuilds_context(self):
        generating, cancelled = asyncio.Event(), asyncio.Event()

        async def generate(history):
            self.calls.append(history)
            if len(self.calls) == 1:
                generating.set()
                try:
                    await asyncio.Event().wait()
                except asyncio.CancelledError:
                    cancelled.set()
                    raise
            return "Updated answer"

        self.floor.generate = generate
        await self.floor.utterance("a", "Maya", "Gather, help us decide.")
        await generating.wait()
        self.floor.speech_started("b")
        await cancelled.wait()
        await self.floor.utterance("b", "Alex", "One more constraint.")
        self.floor.speech_ended("b")
        await self.until(lambda: len(self.spoken) == 1)
        self.assertEqual(self.spoken, ["Updated answer"])
        self.assertEqual(self.calls[-1][-1]["name"], "Alex")

    async def test_interrupts_audio_without_claiming_whole_reply_was_spoken(self):
        started = asyncio.Event()

        async def speak(text):
            started.set()
            await asyncio.Event().wait()

        self.floor.speak = speak
        await self.floor.utterance("a", "Maya", "Gather, go ahead.")
        await started.wait()
        self.floor.speech_started("b")
        await self.until(lambda: any(e["type"] == "interrupted" for e in self.events))
        self.floor.speech_ended("b")
        self.assertFalse(any(e["type"] == "transcript" and e["role"] == "assistant"
                             for e in self.events))
        self.assertIn("interrupted", self.floor.history[-1]["text"])
        self.assertFalse(self.floor.pending)

    async def test_muting_discards_pending_request_and_unmute_does_not_replay(self):
        self.floor.speech_started("a")
        await self.floor.utterance("a", "Maya", "Gather, summarize.")
        await self.floor.control("mute", True)
        self.floor.speech_ended("a")
        await self.floor.control("mute", False)
        await asyncio.sleep(.05)
        self.assertEqual(self.spoken, [])
        await self.floor.utterance("a", "Maya", "New question", addressed=True)
        await self.until(lambda: len(self.spoken) == 1)

    async def test_late_transcript_invalidates_generated_answer(self):
        first_started, release = asyncio.Event(), asyncio.Event()

        async def generate(history):
            self.calls.append(history)
            if len(self.calls) == 1:
                first_started.set()
                await release.wait()
            return history[-1]["text"]

        self.floor.generate = generate
        await self.floor.utterance("a", "Maya", "Gather, recap.")
        await first_started.wait()
        await self.floor.utterance("b", "Alex", "A transcript that arrived late.")
        release.set()
        await self.until(lambda: len(self.spoken) == 1)
        self.assertEqual(self.spoken[0], "A transcript that arrived late.")

    async def test_checks_floor_again_after_broadcast_before_starting_audio(self):
        original_emit = self.floor.emit

        async def emit(event):
            await original_emit(event)
            if event.get("state") == "speaking" and not self.floor.speakers:
                self.floor.speech_started("b")

        self.floor.emit = emit
        await self.floor.utterance("a", "Maya", "Gather, respond.")
        await self.until(lambda: self.floor.speakers == {"b"})
        await asyncio.sleep(.03)
        self.assertEqual(self.spoken, [])

    async def test_invalid_control_values_do_not_change_settings(self):
        await self.floor.control("mute", "false")
        await self.floor.control("quiet_ms", True)
        await self.floor.control("quiet_ms", 100)
        await self.floor.control("quiet_ms", float("nan"))
        self.assertFalse(self.floor.muted)
        self.assertEqual(self.floor.quiet_seconds, .01)
        await self.floor.control("quiet_ms", 1200)
        self.assertEqual(self.floor.quiet_seconds, 1.2)

    async def test_error_is_visible_and_next_question_can_recover(self):
        original = self.floor.generate

        async def broken(history):
            raise RuntimeError("private provider error")

        self.floor.generate = broken
        await self.floor.utterance("a", "Maya", "Gather, try.")
        await self.until(lambda: any(e["type"] == "error" for e in self.events))
        self.assertNotIn("private provider error", str(self.events))
        self.floor.generate = original
        await self.floor.utterance("a", "Maya", "Gather, try again.")
        await self.until(lambda: len(self.spoken) == 1)

    async def test_history_is_bounded_and_empty_input_ignored(self):
        await self.floor.utterance("a", "Maya", "   ")
        for i in range(100):
            await self.floor.utterance("a", "Maya", str(i))
        self.assertEqual(len(self.floor.history), 80)
        self.assertEqual(self.floor.history[0]["text"], "20")
        self.assertIsNone(self.floor._worker)

    async def test_close_cancels_waiting_without_orphan_tasks(self):
        self.floor.speech_started("a")
        await self.floor.utterance("a", "Maya", "Gather, wait.")
        await asyncio.sleep(.01)
        worker = self.floor._worker
        await self.floor.aclose()
        self.assertTrue(worker.done())
        self.assertEqual(self.spoken, [])


if __name__ == "__main__":
    unittest.main()
