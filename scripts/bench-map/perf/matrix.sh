#!/bin/zsh
# The bench matrix for the performance assessment (run from the worktree).
# A served build elsewhere: URL=http://localhost:3070 BUILD_DIR=/path ./matrix.sh
cd "$(dirname "$0")/../../.."
B="node scripts/bench-map.mjs --port 3066"
[[ -n "$URL" ]] && B="node scripts/bench-map.mjs --url $URL --build-dir ${BUILD_DIR:-.}"
echo "=== A: verify (errors), webgpu 1km normal"; ${=B} --only jerusalen-1km --renderers webgpu --warm 20 --secs 8
echo "=== B: memoria baja, webgpu 1km + year rounds"; ${=B} --only jerusalen-1km,cambio-de-año --renderers webgpu --memoria baja --warm 20 --secs 8 --rounds 3
echo "=== C: uncapped, interleaved x3, webgpu"; ${=B} --only jerusalen-1km,jerusalen-calle,mediterraneo,historia,tormenta --renderers webgpu --runs 3 --uncapped --no-profiler --warm 20 --secs 8
echo "=== D: ablations (street and 1 km, uncapped, interleaved)"; ${=B} --only jerusalen-calle,jerusalen-1km --renderers webgpu --runs 2 --uncapped --no-profiler --warm 20 --secs 8 --ablate post=0,nubes=0,clima=0,bosques=0,sombras=1
echo "=== E: webgl reference 1km/calle held to 60"; ${=B} --only jerusalen-1km,jerusalen-calle --renderers webgl,webgpu --warm 20 --secs 8
echo "=== F: first minute and hitches, Mac and phone proxy"; ${=B} --first-minute; ${=B} --first-minute --phone; ${=B} --hitch storm,story,cine,year,new-era,fly; ${=B} --hitch storm,story,cine,year,new-era,fly --phone
echo "=== DONE"
