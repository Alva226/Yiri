#!/usr/bin/env bash
set -e
cd /home/claude/video
S=(0 4.5 10 16.5 22.5 29.5 35.5 40 46)
run() { i=$1; python3 frames.py scene ${S[$i]} ${S[$((i+1))]} frames/s$i > /dev/null 2>&1; }
( for i in 0 2 4 6; do run $i; done ) &
( for i in 1 3 5 7; do run $i; done ) &
wait
for i in 0 1 2 3 4 5 6 7; do echo "s$i: $(ls frames/s$i | wc -l) images"; done
