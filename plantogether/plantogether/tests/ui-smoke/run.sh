#!/bin/sh
# Builds against a local fixture server, so rebuild afterwards with your real settings.
cd "$(dirname "$0")/../.."
export NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54999 NEXT_PUBLIC_SUPABASE_ANON_KEY=x
npm run build || exit 1
node tests/ui-smoke/stub.mjs >/dev/null 2>&1 & STUB=$!
./node_modules/.bin/next start -p 3112 >/dev/null 2>&1 & APP=$!
trap 'kill $STUB $APP 2>/dev/null' EXIT
sleep 4
python3 -I tests/ui-smoke/smoke.py
