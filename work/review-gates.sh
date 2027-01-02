#!/bin/bash
cd /mnt/d/deepchat/web || exit 1
unset http_proxy https_proxy HTTP_PROXY HTTPS_PROXY all_proxy ALL_PROXY
echo '=== GATE unit-test ==='
pnpm dlx tsx@4.20.6 --test "test/*.test.ts" 2>&1 | tail -8
echo "test_exit=${PIPESTATUS[0]}"
echo '=== GATE type ==='
pnpm type >/dev/null 2>&1
echo "type_exit=$?"
echo '=== GATE lint ==='
pnpm lint 2>&1 | tail -3
echo "lint_exit=${PIPESTATUS[0]}"
echo '=== GATE build ==='
pnpm build >/tmp/build.log 2>&1
echo "build_exit=$?"
tail -5 /tmp/build.log
