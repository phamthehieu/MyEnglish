# MyEnglish Workspace Rules

## Build, Simulator & Device Targets
- When the user asks to run or build for iOS Simulator or "native app", build and install `MyEnglish.app` (`src-tauri/gen/apple`); do not substitute Safari pointing at a Vite dev URL unless explicitly requested.
- Always run Tauri Apple/iOS builds with `DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer` (`package.json` uses `${DEVELOPER_DIR:-/Library/Developer/CommandLineTools}`). Unset or `CommandLineTools`-only `DEVELOPER_DIR` causes `swift-rs` (`xcrun --sdk iphonesimulator --show-sdk-path`) to panic during Xcode's `Build Rust Code` phase.
- Use `--target aarch64-sim --no-sign --ci` for iOS Simulator builds (`--debug` for debug builds). Never emit raw `<PLACEHOLDER>` tokens (such as `<TEAM_ID>`) in copyable shell commands; `zsh` parses `<` as file redirection.
- Before building for an ambiguous target such as "máy debug", check `xcrun simctl list devices booted`, `xcrun devicectl list devices`, `adb devices`, and `security find-identity -v -p codesigning` — ask the user to confirm if multiple targets (e.g., USB Android + booted iOS Simulator) are active.

## Curriculum, Sync & FSRS Invariants
- Never modify `PRONUNCIATION_LESSONS` ordering (`[1..10]`, asserted by `test/content.test.ts`); put track-specific additions in `FAST_TRACK_EXTRA_LESSONS` (`src/data/pronunciation.ts`).
- Keep FSRS scheduling and 1-day step spacing unchanged. Keep `"full"` as default for existing users who have not set `myenglish_learning_track_v1`; only add additive `localStorage` keys.
- Keep device-only metrics (`myenglish_local_speaking_metrics_v1`) out of `SYNCED_KV` (`src/services/sync/keys.ts`) unless the user explicitly approves syncing them.

## UI & Mobile Verification Guardrails
- Use Tailwind semantic tokens (`skill.*`, `streak`, `success`, `slate`/`zinc`/`teal`); do not introduce raw hex colors in components.
- Use `lucide-react` icons with `aria-hidden="true"` for decorative icons; never use Unicode emojis inside buttons, tabs, or chips (including interactive chat-bubble buttons).
- Respect `prefers-reduced-motion` on all animations (`motion-reduce:animate-none` / CSS `@media (prefers-reduced-motion: reduce)`).
- Keep embedded `DaySession` `Conversation` wrappers sized `<= calc(100dvh - 13.5rem)` so bottom method controls stay visible above the bottom nav bar on `375x812` viewports.
- Run `npm run check && npm test && npm run build` after the final UI/logic edit, and visually inspect screenshots (`375pt`, Light + Dark).
