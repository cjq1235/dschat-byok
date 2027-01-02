#!/bin/bash
cd /mnt/d/deepchat || exit 1

echo '=== [1] learning -> services/chat edges (target 0) ==='
grep -rn "from ['\"].*services/chat/" web/src/learning --include='*.ts' --include='*.tsx' | grep -v '\.test\.' || echo 'ZERO ✓'

echo
echo '=== [2] learning/services -> providers/settings/storage runtime edges (target 0) ==='
grep -rn "^import .*from ['\"].*services/\(providers\|settings\|storage\)/" web/src/learning/services --include='*.ts' | grep -v 'import type' || echo 'ZERO runtime ✓'
echo '--- type-only (D3 exempt, expected: KvPort x2) ---'
grep -rn "^import type .*from ['\"].*services/storage/ports" web/src/learning/services --include='*.ts' || true

echo
echo '=== [3] presentation -> learning/storage except roots (target 0) ==='
grep -rn "from ['\"].*learning/storage/" web/src/components web/src/app --include='*.tsx' --include='*.ts' | grep -v 'serviceRoot\|/root\.js' || echo 'ZERO except roots ✓'

echo
echo '=== [4] file sizes after refactor ==='
wc -l web/src/services/chat/store.ts web/src/services/chat/replyFlow.ts web/src/services/chat/sessionRuntime.ts web/src/learning/services/sessionCarding*.ts web/src/learning/services/cardService.ts web/src/learning/services/cardRound.ts 2>/dev/null

echo
echo '=== [5] deleted/moved files confirmed ==='
for f in web/src/services/chat/db.ts web/src/services/chat/svgPrompt.ts web/src/services/chat/history/zipWriter.ts web/src/learning/storage/imageEntries.ts web/src/learning/storage/blobPredicate.ts web/src/learning/storage/root.ts; do
  [ -e "$f" ] && echo "STILL EXISTS: $f" || echo "gone ✓ $f"
done

echo
echo '=== [6] structure.test.ts new assertions ==='
grep -n 'services/chat\|learning/storage\|importKind\|typeOnly\|type-only' web/test/structure.test.ts | head -25

echo
echo '=== [7] tmp leftovers (untracked) ==='
git status -s | grep tmp || echo 'none'
