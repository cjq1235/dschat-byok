#!/bin/bash
cd /mnt/d/deepchat || exit 1
OLD=$(git show faf8783:web/src/learning/services/sessionCardingOps.ts | grep -oE 'export (async )?(function|const|class|interface|type) [A-Za-z_]+' | awk '{print $NF}' | sort -u)
NEW=$(cat web/src/learning/services/sessionCarding{Ops,Types,Candidates,Revision,Prompt,Confirm}.ts | grep -oE 'export (async )?(function|const|class|interface|type) [A-Za-z_]+' | awk '{print $NF}' | sort -u)
echo '=== old export count ==='; echo "$OLD" | wc -l
echo '=== new export count (split+barrel files) ==='; echo "$NEW" | wc -l
echo '=== in OLD but missing in NEW ==='
comm -23 <(echo "$OLD") <(echo "$NEW") || true
echo '=== barrel re-export coverage check ==='
grep -c 'export' web/src/learning/services/sessionCardingOps.ts
