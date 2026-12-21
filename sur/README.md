# SDGGold SUR uniform containers (additive, sur/** only)

Thin uniform Somniel Universal Runtime containers adapted from the Pheme
pattern (CI all green, run 50885643805). Web source and main are untouched;
this branch adds sur/** only. One signed schema-2 bundle (key
somniel-sur-2026-1, pinned public key) pulled by all containers; content
updates in-container, no new installer.

- Bundle: explicit 30-file allowlist (repo-root vanilla web, SW shell list +
  tts.js), in sur/tools/build-bundle.mjs. Private course packages: any
  *c715* path is hard-rejected in the builder, stage-interface.sh,
  build-bundle.sh and artifact verification. sw.js excluded (native no-op).
- Android: com.somniel.sdggold.android preserved (android-release.yml),
  versionCode = commit count (asserted > 183), origin
  https://appassets.androidplatform.net/assets/ preserved so local
  progress/imported courses survive. Release signing remains the existing
  encrypted keystore + SDGGOLD_ANDROID_* secrets; CI APK is UNSIGNED and
  must not ship as an upgrade. Native pinch/insets/zoom/external-link hooks
  ported; SDGShell shell-APK self-update and unsigned webroot fetcher dropped.
- Desktop: Tauri 2 (Windows/Linux/macOS portable, unsigned).
  iOS: Swift/WKWebView, bundled interface, content-only (2.5.2), unsigned.
- Kokoro: tts.js is bundled, but kokoro-js (jsdelivr/esm.run) and the ONNX
  model are fetched at runtime, unsigned and not offline — unchanged from web.
  Supabase JS likewise CDN. Decide later; not silently changed here.
- Manifest URL https://marcusdhaynes.github.io/SDGGold/sur/stable.json is
  PROPOSED, not live. No release, no secrets in this tree.
- CI: sur/ci/sur-matrix.yml must be copied to .github/workflows/ in browser.
