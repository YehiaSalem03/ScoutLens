"""A small transformer over the last three actions and a context token. Needs torch (the optional `[dl]` group).

Design position: the sequence is four tokens long, so attention is cheap and the whole model is about forty
thousand weights. The attention block is written out (not `nn.TransformerEncoderLayer`) so that the ONNX export is
a plain graph without the library's inference fast path. Two logits come out of one shared trunk: P(score) and
P(concede). The network is multi-task because the two labels describe the same game state.
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np
import torch
from torch import nn

from .dataset import Standardiser, context_index, token_index


class Block(nn.Module):
    def __init__(self, d: int, heads: int, ff: int, dropout: float) -> None:
        super().__init__()
        self.heads = heads
        self.head_dim = d // heads
        self.scale = 1.0 / math.sqrt(d // heads)
        self.norm1 = nn.LayerNorm(d)
        self.qkv = nn.Linear(d, 3 * d)
        self.out = nn.Linear(d, d)
        self.norm2 = nn.LayerNorm(d)
        self.ff = nn.Sequential(nn.Linear(d, ff), nn.GELU(), nn.Linear(ff, d))
        self.drop = nn.Dropout(dropout)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        qkv = self.qkv(self.norm1(x)).reshape(-1, x.shape[1], 3, self.heads, self.head_dim).permute(2, 0, 3, 1, 4)
        q, k, v = qkv[0], qkv[1], qkv[2]
        att = torch.softmax(q @ k.transpose(-1, -2) * self.scale, dim=-1)
        mixed = (att @ v).transpose(1, 2).reshape(-1, x.shape[1], self.heads * self.head_dim)
        x = x + self.drop(self.out(mixed))
        return x + self.drop(self.ff(self.norm2(x)))


class ActionValueNet(nn.Module):
    """tokens (n, 3, D) and context (n, 5) -> logits (n, 2): P(score), P(concede)."""

    def __init__(
        self,
        token_dim: int,
        context_dim: int,
        d_model: int,
        heads: int,
        layers: int,
        ff: int,
        dropout: float,
        head_hidden: int,
    ) -> None:
        super().__init__()
        self.token_in = nn.Linear(token_dim, d_model)
        self.context_in = nn.Linear(context_dim, d_model)
        self.position = nn.Parameter(torch.zeros(4, d_model))
        nn.init.normal_(self.position, std=0.02)
        self.blocks = nn.ModuleList([Block(d_model, heads, ff, dropout) for _ in range(layers)])
        self.norm = nn.LayerNorm(d_model)
        # The current action and the context token carry the most; the head reads both plus the mean of all four.
        self.head = nn.Sequential(nn.Linear(3 * d_model, head_hidden), nn.GELU(), nn.Linear(head_hidden, 2))

    def forward(self, tokens: torch.Tensor, context: torch.Tensor) -> torch.Tensor:
        x = torch.cat([self.token_in(tokens), self.context_in(context).unsqueeze(1)], dim=1) + self.position
        for block in self.blocks:
            x = block(x)
        x = self.norm(x)
        return self.head(torch.cat([x[:, 0], x[:, 3], x.mean(dim=1)], dim=1))


def build_net(token_dim: int, context_dim: int, net_cfg: dict[str, Any]) -> ActionValueNet:
    return ActionValueNet(
        token_dim,
        context_dim,
        net_cfg["d_model"],
        net_cfg["heads"],
        net_cfg["layers"],
        net_cfg["ff"],
        net_cfg["dropout"],
        net_cfg["head_hidden"],
    )


def count_parameters(model: nn.Module) -> int:
    return int(sum(p.numel() for p in model.parameters()))


class FlatExport(nn.Module):
    """The trained network with the standardiser and the token gather baked in: flat VAEP features in, probabilities out.

    The input is the same 117-column vector the boosted models read, so a serving path only swaps the model file.
    """

    mean: torch.Tensor
    scale: torch.Tensor
    gather: torch.Tensor
    context: torch.Tensor

    def __init__(self, net: ActionValueNet, scaler: Standardiser, n_features: int) -> None:
        super().__init__()
        self.net = net
        self.register_buffer("mean", torch.from_numpy(scaler.mean))
        self.register_buffer("scale", torch.from_numpy(1.0 / scaler.std))
        idx = token_index()
        flat = np.where(idx < 0, n_features, idx).reshape(-1)
        self.register_buffer("gather", torch.from_numpy(flat.astype(np.int64)))
        self.register_buffer("context", torch.from_numpy(context_index().astype(np.int64)))
        self.shape = (idx.shape[0], idx.shape[1])

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        z = (x - self.mean) * self.scale
        padded = torch.cat([z, torch.zeros_like(z[:, :1])], dim=1)
        tokens = padded.index_select(1, self.gather).reshape(-1, self.shape[0], self.shape[1])
        return torch.sigmoid(self.net(tokens, z.index_select(1, self.context)))
