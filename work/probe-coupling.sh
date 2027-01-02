#!/bin/bash
cd /mnt/d/deepchat/web/src || exit 1

echo "=== chat files importing learning (count file) ==="
for f in $(find services/chat -name '*.ts'); do
  n=$(grep -cE "from ['\"].*learning/" "$f")
  if [ "$n" -gt 0 ]; then echo "$n $f"; fi
done | sort -rn

echo
echo "=== fan-in top 25 (relative import specifiers, resolved approx) ==="
grep -rhoE "from ['\"][^'\"]+['\"]" --include='*.ts' --include='*.tsx' . \
  | sed -E "s/from ['\"]//; s/['\"]//; s/\.js$//" \
  | grep '^\.' \
  | sort | uniq -c | sort -rn | head -25

echo
echo "=== cardsStore.ts size ==="
wc -l learning/state/cardsStore.ts services/chat/learningHook.ts 2>/dev/null

echo
echo "=== components importing services/chat/store directly ==="
grep -rln "services/chat/store" components app --include='*.tsx' --include='*.ts' 2>/dev/null | head -20

echo
echo "=== components importing learning/storage or services directly (sample) ==="
grep -rln "learning/storage" components --include='*.tsx' 2>/dev/null | head -10

echo
echo "=== cross-domain: learning files importing services/ (any) ==="
for f in $(find learning -name '*.ts'); do
  m=$(grep -E "from ['\"].*services/" "$f" | grep -v "learning/services" | head -3)
  if [ -n "$m" ]; then echo "--- $f"; echo "$m"; fi
done
