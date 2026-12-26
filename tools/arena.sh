#!/bin/sh
# Four arenas at once: tools/arena.sh <matches each> [levelA] [levelB] [companyA] [companyB]
n=${1:-6}
for k in 0 1 2 3; do npx vite-node tools/arena.ts "$n" "${2:-fierce}" "${3:-fierce}" $((k * n)) "${4:-ironwrights}" "${5:-tallow}" & done
wait
