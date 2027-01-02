#!/bin/bash
cd /mnt/d/deepchat/web || exit 1
export TSX_LOADER=/opt/node22/lib/node_modules/tsx/dist/loader.mjs
PROBE=src/learning/services/__gateProbe.ts

echo '=== [1] plant violation: learning/services -> services/storage/localKv ==='
cat > "$PROBE" <<'EOF'
// 临时门禁探针：验证 structure.test.ts 能抓到这个违规边，验证后立即删除。
import { localKv } from '../../services/storage/localKv.js'
export const __gateProbe = (): typeof localKv => localKv
EOF

echo '=== [2] run structure test, expect RED ==='
node --import "$TSX_LOADER" --test test/structure.test.ts 2>&1 | grep -E '^# (pass|fail)|__gateProbe|学习规则层' | head -8
echo "planted_exit=$?"

echo '=== [3] remove probe ==='
rm "$PROBE"

echo '=== [4] full test suite, expect GREEN ==='
pnpm test 2>&1 | tail -8
