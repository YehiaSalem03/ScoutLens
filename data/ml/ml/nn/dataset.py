"""Turn the VAEP feature matrix into sequence tensors for the network. Same rows, same labels, same folds.

Design position: the boosted model reads one flat vector (three action blocks plus the clock and the score). The
network reads the same numbers as a short sequence: one token per action (the current action and the two before it)
and one context token (period, clock, score). Nothing is added or dropped, so any difference between the models is
down to the architecture and not to the information they were given. Standardisation is fitted on the training
matches of each fold only.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from ml.vaep.features import FEATURE_NAMES, FOLD_MULTIPLIER, STATES

CONTEXT_NAMES = ["period", "time_in_period", "goals_team", "goals_opponent", "goal_diff"]
PAD = -1  # an index into the flat features that means "no such feature": the token gets a standardised zero


def _token_template() -> list[str]:
    """Feature names of one action token, without the state prefix. The last two exist only for earlier actions."""
    names = [n[3:] for n in FEATURE_NAMES if n.startswith("a1_")]
    return names


TOKEN_NAMES = _token_template()


def token_index() -> np.ndarray:
    """(STATES, len(TOKEN_NAMES)) positions in the flat vector; the current action has no same_team or time_delta."""
    where = {n: i for i, n in enumerate(FEATURE_NAMES)}
    out = np.full((STATES, len(TOKEN_NAMES)), PAD, dtype=int)
    for s in range(STATES):
        for j, name in enumerate(TOKEN_NAMES):
            out[s, j] = where.get(f"a{s}_{name}", PAD)
    return out


def context_index() -> np.ndarray:
    where = {n: i for i, n in enumerate(FEATURE_NAMES)}
    return np.array([where[n] for n in CONTEXT_NAMES], dtype=int)


@dataclass
class Standardiser:
    mean: np.ndarray
    std: np.ndarray

    @classmethod
    def fit(cls, x: np.ndarray) -> Standardiser:
        mean = x.mean(axis=0)
        std = x.std(axis=0)
        return cls(mean.astype(np.float32), np.where(std < 1e-6, 1.0, std).astype(np.float32))

    def apply(self, x: np.ndarray) -> np.ndarray:
        return ((x - self.mean) / self.std).astype(np.float32)


def to_tokens(z: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Standardised flat features -> (tokens (n, STATES, D), context (n, 5)). Missing slots are zero."""
    padded = np.concatenate([z, np.zeros((len(z), 1), dtype=np.float32)], axis=1)
    idx = token_index()
    idx = np.where(idx == PAD, z.shape[1], idx)
    tokens = padded[:, idx.reshape(-1)].reshape(len(z), STATES, idx.shape[1])
    return np.ascontiguousarray(tokens), np.ascontiguousarray(z[:, context_index()])


def validation_matches(match_ids: np.ndarray, share: int) -> np.ndarray:
    """True for the matches that stop training early, about 1 in `share`. A second hash of the id, independent of the fold rule."""
    mixed = (np.asarray(match_ids, dtype=np.uint64) * np.uint64(FOLD_MULTIPLIER)) & np.uint64(0xFFFFFFFF)
    return ((mixed >> np.uint64(4)) % np.uint64(share)) == 0
