"""Split midfielders into holding (6) and box-to-box or playmaker (8) from how they play.

Design position: the pipeline computes the style measures once and Python only fits the two centroids. The groups come
from how a player plays, never how well. The file holds numbers only (no player rows) and `midfield_id` is a content
hash, so a refit changes `data_version`. Rows are sorted by key and the seed is fixed, so a rerun gives the same file.
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.cluster import KMeans

MEASURES = ["height", "defend_share", "create_share", "final_third_share"]
STYLE_FILE = "midfield_style.parquet"
EXPORT_FILE = "midfield.json"
# Fixed so a rerun reproduces the committed split; changing it is a deliberate retrain.
SEED = 20151601
RESTARTS = 40


def load_style(parquet_dir: Path) -> pd.DataFrame:
    df = pd.read_parquet(parquet_dir / STYLE_FILE)
    return df.sort_values(["comp_season", "player_id"]).reset_index(drop=True)


def midfield_id(body: dict) -> str:
    text = json.dumps(body, sort_keys=True, separators=(",", ":")).encode()
    return f"midfield-{hashlib.sha256(text).hexdigest()[:8]}"


def fit(df: pd.DataFrame, seed: int = SEED) -> dict:
    """Standardise with the pool's mean and sample sd, then k-means with k = 2. MID6 is the centroid that defends more."""
    values = df[MEASURES].to_numpy(dtype=float)
    if not np.isfinite(values).all():
        raise ValueError("a style measure is missing; rebuild the pipeline")
    if len(values) < 3:
        raise ValueError(f"{len(values)} midfielders are too few to split in two")
    mean = values.mean(axis=0)
    sd = values.std(axis=0, ddof=1)
    z = np.divide(values - mean, sd, out=np.zeros_like(values), where=sd > 0)
    model = KMeans(n_clusters=2, init="k-means++", n_init=RESTARTS, random_state=seed).fit(z)
    centroids = model.cluster_centers_
    defend = MEASURES.index("defend_share")
    six = int(np.argmax(centroids[:, defend]))
    order = {"MID6": six, "MID8": 1 - six}
    rounded = lambda xs: [round(float(v), 8) for v in xs]  # noqa: E731
    body = {
        "measures": MEASURES,
        "mean": rounded(mean),
        "sd": rounded(sd),
        "centroids": {group: rounded(centroids[i]) for group, i in order.items()},
    }
    sizes = np.bincount(model.labels_, minlength=2)
    return {
        "midfield_id": midfield_id(body),
        "seed": seed,
        "restarts": RESTARTS,
        "players": int(len(values)),
        "sizes": {group: int(sizes[i]) for group, i in order.items()},
        **body,
    }


def write_export(exports_dir: Path, payload: dict) -> None:
    exports_dir.mkdir(parents=True, exist_ok=True)
    (exports_dir / EXPORT_FILE).write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8", newline="\n")
