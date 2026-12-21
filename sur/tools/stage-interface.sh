#!/usr/bin/env bash
# usage: stage-interface.sh <repo-root> <dest>  (allowlist; never C715, never sw.js)
set -euo pipefail; SRC="$1"; DST="$2"; mkdir -p "$DST"
for f in index.html styles.css graph-tracks.css graph-layout.js layout-controls.css tree-gestures.js architect.css settings.css app.js study-engine.js progress-sync.js somniel-login.js course-package.js architect-store.js course-cloud.js studio-copy-kit.js course-studio.js settings-reference.js settings-ui.js settings-panel.html architect-panel.html CHATGPT_COURSE_TEMPLATE.md EXAMPLE_COMPLETE_COURSE.json EXAMPLE_BATCH_B001.jsonl EXAMPLE_BATCH_B002.jsonl EXAMPLE_BATCH_B003.jsonl COURSE_PACKAGE_SCHEMA.json icon.svg manifest.webmanifest tts.js; do
  case "$f" in *[Cc]715*) echo "REFUSED private C715: $f"; exit 1;; esac
  cp "$SRC/$f" "$DST/$f"
done
test ! -e "$DST/sw.js"
test -z "$(find "$DST" -iname '*c715*')"
