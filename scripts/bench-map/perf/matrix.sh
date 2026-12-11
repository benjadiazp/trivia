#!/bin/zsh
# The bench matrix for the performance assessment (run from the worktree).
cd "$(dirname "$0")/../../.."
B="node scripts/bench-map.mjs --port 3066"
echo "=== A: verify (errors), webgpu 1km normal"; ${=B} --only jerusalen-1km --renderers webgpu --warm 20 --secs 8 2>&1 | grep -E "^jerusalen|errors|^\|"
echo "=== B: memoria baja, webgpu 1km + year rounds"; ${=B} --only jerusalen-1km,cambio-de-año --renderers webgpu --memoria baja --warm 20 --secs 8 --rounds 3 2>&1 | grep -E "^(jerusalen|cambio)|errors|^\|"
echo "=== C: uncapped, interleaved x3, webgpu"; ${=B} --only jerusalen-1km,jerusalen-calle,mediterraneo,historia,tormenta --renderers webgpu --runs 3 --uncapped --no-profiler --warm 20 --secs 8 2>&1 | grep -E "^(jerusalen|medit|hist|torm)|^\|"
for p in "post=0" "nubes=0" "clima=0" "bosques=0" "sombras=1" "none=1"; do
  echo "=== D: ablation $p (calle, uncapped)"; ${=B} --only jerusalen-calle,jerusalen-1km --renderers webgpu --runs 2 --uncapped --no-profiler --warm 20 --secs 8 --params "$p" 2>&1 | grep -E "^(jerusalen)"
done
echo "=== E: webgl reference 1km/calle held to 60"; ${=B} --only jerusalen-1km,jerusalen-calle --renderers webgl,webgpu --warm 20 --secs 8 2>&1 | grep -E "^(jerusalen)|^\|"
echo "=== DONE"
