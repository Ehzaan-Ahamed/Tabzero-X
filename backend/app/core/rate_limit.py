"""Simple sliding-window rate limiter (in-process, Redis-ready interface)."""
from __future__ import annotations

import threading
import time
from collections import defaultdict, deque
from typing import Deque, Dict, Tuple


class RateLimiter:
    def __init__(self, max_requests: int = 240, window_seconds: int = 60) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._hits: Dict[str, Deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def allow(self, key: str) -> Tuple[bool, int, int]:
        """Return (allowed, remaining, reset_seconds)."""
        now = time.monotonic()
        cutoff = now - self.window_seconds
        with self._lock:
            q = self._hits[key]
            while q and q[0] <= cutoff:
                q.popleft()
            if len(q) >= self.max_requests:
                reset = max(1, int(self.window_seconds - (now - q[0])))
                return False, 0, reset
            q.append(now)
            remaining = max(0, self.max_requests - len(q))
            return True, remaining, self.window_seconds

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()
