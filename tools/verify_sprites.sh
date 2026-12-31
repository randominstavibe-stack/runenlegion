#!/bin/sh
# Volle Parity in zwei Batches: Ein einzelner Lauf überschreitet auf einem
# 4-Kern-Host das 295-s-Limit der Chat-/CI-Ausführung. Beide Batches zusammen
# prüfen trotzdem jeden der 4.708 Frames.
set -eu
sh tools/py.sh tools/build_frames.py --verify --batch 1/2
sh tools/py.sh tools/build_frames.py --verify --batch 2/2
