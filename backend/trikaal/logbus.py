"""Structured log bus.

Every module logs through `log(module, msg, **fields)`. Records go to stdout, to an
in-memory ring buffer (served at /v1/logs) and to every subscriber queue (the
WebSocket stream the dashboard terminal reads).
"""
from __future__ import annotations

import asyncio
import itertools
import sys
import threading
import time
from collections import deque
from datetime import datetime, timezone, timedelta

IST = timezone(timedelta(hours=5, minutes=30))
_COLORS = {"INFO": "\033[36m", "OK": "\033[32m", "WARN": "\033[33m", "ERROR": "\033[31m", "DEBUG": "\033[90m"}


class LogBus:
    def __init__(self, maxlen: int = 2000) -> None:
        self._buf: deque[dict] = deque(maxlen=maxlen)
        self._lock = threading.Lock()
        self._seq = itertools.count(1)
        self._subs: set[tuple[asyncio.AbstractEventLoop, asyncio.Queue]] = set()

    def emit(self, module: str, msg: str, level: str = "INFO", **fields) -> dict:
        now = datetime.now(IST)
        rec = {
            "seq": next(self._seq),
            "ts": now.isoformat(timespec="milliseconds"),
            "t": time.time(),
            "level": level,
            "module": module,
            "msg": msg,
        }
        if fields:
            rec["fields"] = fields
        with self._lock:
            self._buf.append(rec)
            subs = list(self._subs)
        color = _COLORS.get(level, "")
        sys.stdout.write(f"{color}{now:%H:%M:%S.%f}"[:-3] + f" {level:<5} [{module}] {msg}\033[0m\n")
        sys.stdout.flush()
        for loop, q in subs:
            try:
                loop.call_soon_threadsafe(_put_nowait, q, {"type": "log", "data": rec})
            except RuntimeError:
                pass
        return rec

    def recent(self, n: int = 200, module: str | None = None) -> list[dict]:
        with self._lock:
            items = list(self._buf)
        if module:
            items = [r for r in items if r["module"] == module]
        return items[-n:]

    def subscribe(self, loop: asyncio.AbstractEventLoop, q: asyncio.Queue) -> None:
        with self._lock:
            self._subs.add((loop, q))

    def unsubscribe(self, loop: asyncio.AbstractEventLoop, q: asyncio.Queue) -> None:
        with self._lock:
            self._subs.discard((loop, q))

    def publish(self, event: dict) -> None:
        """Push a non-log event (bar, signal, regime...) to all subscribers."""
        with self._lock:
            subs = list(self._subs)
        for loop, q in subs:
            try:
                loop.call_soon_threadsafe(_put_nowait, q, event)
            except RuntimeError:
                pass


def _put_nowait(q: asyncio.Queue, item: dict) -> None:
    if q.full():
        try:
            q.get_nowait()
        except asyncio.QueueEmpty:
            pass
    q.put_nowait(item)


BUS = LogBus()


def log(module: str, msg: str, level: str = "INFO", **fields) -> dict:
    return BUS.emit(module, msg, level, **fields)


class Timer:
    """`with Timer("features", "built daily features") as t:` logs elapsed ms on exit."""

    def __init__(self, module: str, msg: str, level: str = "OK", quiet: bool = False) -> None:
        self.module, self.msg, self.level, self.quiet = module, msg, level, quiet
        self.ms = 0.0

    def __enter__(self) -> "Timer":
        self._t0 = time.perf_counter()
        return self

    def __exit__(self, *exc) -> None:
        self.ms = (time.perf_counter() - self._t0) * 1000
        if not self.quiet and exc[0] is None:
            log(self.module, f"{self.msg} · {self.ms:,.0f} ms", self.level, ms=round(self.ms, 1))
