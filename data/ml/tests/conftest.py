"""Tests never write to the MLflow store; tracking has its own test that opts back in."""

import os

os.environ.setdefault("SCOUTLENS_NO_TRACKING", "1")
