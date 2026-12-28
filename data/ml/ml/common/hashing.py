"""Short content hashes for model ids."""

from __future__ import annotations

import hashlib


def short_hash(payload: bytes) -> str:
    return hashlib.sha256(payload).hexdigest()[:8]
