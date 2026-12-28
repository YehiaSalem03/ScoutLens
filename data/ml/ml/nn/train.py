"""Fit the network on one fold: both targets at once, early stopping on held-out TRAINING matches, fixed seeds."""

from __future__ import annotations

import time
from dataclasses import dataclass
from typing import Any

import numpy as np
import torch
from torch import nn

from .dataset import Standardiser, to_tokens, validation_matches
from .model import ActionValueNet, build_net, count_parameters


@dataclass
class FittedNet:
    net: ActionValueNet
    scaler: Standardiser
    epochs: int
    seconds: float
    best_val_loss: float
    parameters: int
    history: list[float]


def _tensors(x: np.ndarray, scaler: Standardiser) -> tuple[torch.Tensor, torch.Tensor]:
    tokens, context = to_tokens(scaler.apply(x))
    return torch.from_numpy(tokens), torch.from_numpy(context)


def predict(fitted: FittedNet, x: np.ndarray, batch: int = 16384) -> np.ndarray:
    """(n, 2) probabilities: P(score), P(concede)."""
    tokens, context = _tensors(x, fitted.scaler)
    fitted.net.eval()
    out = []
    with torch.no_grad():
        for i in range(0, len(x), batch):
            out.append(torch.sigmoid(fitted.net(tokens[i : i + batch], context[i : i + batch])).numpy())
    return np.concatenate(out).astype(np.float64) if out else np.zeros((0, 2))


def fit_net(
    x: np.ndarray, y: np.ndarray, match_ids: np.ndarray, cfg: dict[str, Any], seed_offset: int = 0
) -> FittedNet:
    """`x` is the flat feature matrix of the TRAINING matches, `y` is (n, 2). The validation matches come out of it."""
    tc, nc = cfg["train"], cfg["net"]
    torch.set_num_threads(int(tc["threads"]))
    seed = int(tc["seed"]) + seed_offset
    torch.manual_seed(seed)
    started = time.perf_counter()
    val = validation_matches(match_ids, int(tc["validation_share"]))
    if val.sum() == 0 or val.all():  # tiny synthetic runs: fall back to every fifth match
        val = np.isin(match_ids, np.unique(match_ids)[::5])
    scaler = Standardiser.fit(x[~val])
    tokens, context = _tensors(x, scaler)
    target = torch.from_numpy(y.astype(np.float32))
    train_idx = np.flatnonzero(~val)
    val_idx = torch.from_numpy(np.flatnonzero(val))
    net = build_net(tokens.shape[2], context.shape[1], nc)
    opt = torch.optim.AdamW(net.parameters(), lr=float(tc["lr"]), weight_decay=float(tc["weight_decay"]))
    steps = max(1, int(np.ceil(len(train_idx) / tc["batch_size"])))
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, max_lr=float(tc["lr"]), total_steps=steps * int(tc["max_epochs"]))
    loss_fn = nn.BCEWithLogitsLoss()
    gen = torch.Generator().manual_seed(seed)
    best, best_state, stale, history = float("inf"), None, 0, []
    epochs = 0
    for epoch in range(int(tc["max_epochs"])):
        net.train()
        order = torch.from_numpy(train_idx)[torch.randperm(len(train_idx), generator=gen)]
        for i in range(0, len(order), tc["batch_size"]):
            b = order[i : i + tc["batch_size"]]
            opt.zero_grad(set_to_none=True)
            loss = loss_fn(net(tokens[b], context[b]), target[b])
            loss.backward()
            nn.utils.clip_grad_norm_(net.parameters(), 1.0)
            opt.step()
            sched.step()
        net.eval()
        with torch.no_grad():
            v = float(loss_fn(net(tokens[val_idx], context[val_idx]), target[val_idx]))
        history.append(v)
        epochs = epoch + 1
        if v < best - 1e-6:
            best, stale = v, 0
            best_state = {k: t.detach().clone() for k, t in net.state_dict().items()}
        else:
            stale += 1
            if stale >= int(tc["patience"]):
                break
    if best_state is not None:
        net.load_state_dict(best_state)
    net.eval()
    return FittedNet(net, scaler, epochs, time.perf_counter() - started, best, count_parameters(net), history)
