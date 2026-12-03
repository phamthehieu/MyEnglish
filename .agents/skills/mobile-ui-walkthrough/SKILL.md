---
name: mobile-ui-walkthrough
description: >-
  Run an automated 375x812 interactive walkthrough against MyEnglish's production Vite preview
  covering A0 onboarding, Day-1 speaking celebration, Talk listen-first/self-speak, legacy full
  track invite, Light/Dark themes, and prefers-reduced-motion when Chrome remote debugging is not active.
---

# Mobile 375pt UI Walkthrough & Theme Verification

## When to Use
- After UI or learning-flow changes, especially before handoff.
- When `browser` subagent cannot connect because the user's Chrome does not have `chrome://inspect/#remote-debugging` enabled (`DevToolsActivePort` missing).

## Workflow
1. Build production assets first (`npm run check && npm run build`) and launch preview as a daemon:
   ```bash
   npx vite preview --host 127.0.0.1 --port 4173
   ```
2. Run a scratch CDP script in `<appDataDir>/brain/<conversation-id>/scratch/` using headless Chrome with an isolated `--user-data-dir` (never modify the user's Chrome profile) and `Emulation.setDeviceMetricsOverride({ width: 375, height: 812, deviceScaleFactor: 2, mobile: true })`.
3. Follow these MyEnglish DOM automation pitfalls when scripting clicks:
   - Serialize browser callbacks cleanly (`(${fn.toString()})(...args)`) instead of string templates to avoid escaping bugs.
   - Wait for `<TypingDots />` (`450ms` partner typing) and quiz auto-advance (`750–900ms`) rather than breaking on a single empty frame.
   - Exclude `<header>`, `<nav>`, chat-bubble audio playback buttons, and `"Từ điển"`/`"Nghe"` icon buttons when selecting exercise options.
   - Prefer `"Tiếp tục"` / `"Xong"` over `"Nói lại"` on finished screens, and switch to `"Tự nói"` when headless Chrome enables Web Speech (`"Bấm để nói"`).
   - Check onboarding completion carefully (`await topUpNewWords()` initializes SQL.js on first run, so poll up to ~9s for `DaySession` mount).
4. Verify key states and capture screenshots (`read_file` to inspect visually):
   - **Fresh A0 Day-1:** `localStorage.clear()`, set `myenglish_theme="light"`, verify Step 3 auto-selects `"fast"`, Step 4 defaults `20 phút` + shows `5/10/15/20/30 phút`, completes Day 1 into `"Bạn vừa tự giới thiệu bằng tiếng Anh!"`, and populates `Today` + `Tôi > Tiến độ`.
   - **Legacy `full` user:** To simulate an upgraded pre-fast-track account showing the dismissible 12-week invite card, **remove** `myenglish_learning_track_v1` (setting it to `"full"` marks `hasChosenLearningTrack() === true` and suppresses the card!).
   - **Dark Mode + Reduce Motion:** `Emulation.setEmulatedMedia` with `prefers-color-scheme: dark` and `prefers-reduced-motion: reduce`, plus `localStorage.setItem("myenglish_theme", "dark")`.
   - Assert `document.documentElement.scrollWidth <= window.innerWidth` and zero `Runtime.exceptionThrown` / `console.error`.
5. Kill the background `vite preview` daemon (`manage_task`) when finished and re-run `npm test` after any UI fixes triggered by screenshots.
