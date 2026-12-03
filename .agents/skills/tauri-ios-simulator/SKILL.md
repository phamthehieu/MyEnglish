---
name: tauri-ios-simulator
description: >-
  Build, install, launch, and visually verify native Tauri iOS Simulator builds
  for MyEnglish without signing certificates or breaking on CommandLineTools DEVELOPER_DIR.
  Use when asked to run, build, or debug the iOS app or disambiguate attached debug devices.
---

# Tauri iOS Simulator & Device Build Runbook

## Pre-Flight Checks
1. Inspect available targets before choosing a build command:
   ```bash
   DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer xcrun simctl list devices booted
   DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer xcrun devicectl list devices
   adb devices
   security find-identity -v -p codesigning
   ```
2. If the user asks for "máy debug" while both a USB Android device and a booted iOS Simulator are attached (or if physical iOS devices are offline with `0 valid identities found`), ask the user which target they want before running a long build.
3. For a brand-new onboarding check without wiping the user's current simulator container, boot a secondary simulator (e.g., `iPhone 17`) instead of uninstalling from their active simulator (`iPhone 17 Pro Max`). Shut down the temporary simulator afterward.

## Simulator Build (Release or Debug)
1. Ensure `DEVELOPER_DIR` points to Xcode (never `/Library/Developer/CommandLineTools`) so Xcode's `Build Rust Code` phase resolves `iphonesimulator` SDK cleanly:
   - **Release Simulator build:**
     ```bash
     DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer npx tauri ios build --target aarch64-sim --no-sign --ci
     ```
   - **Debug Simulator build:**
     ```bash
     DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer npx tauri ios build --debug --target aarch64-sim --no-sign --ci
     ```
2. Never place literal `<PLACEHOLDER>` brackets (like `APPLE_DEVELOPMENT_TEAM=<TEAM_ID>`) in zsh commands; tell the user to substitute the value without angle brackets.

## Install, Launch & Verify
1. Install and relaunch `com.myenglish.app` on the booted simulator:
   ```bash
   DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer xcrun simctl install booted /Users/bess/Documents/nghich/MyEnglish/src-tauri/gen/apple/build/arm64-sim/MyEnglish.app
   DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer xcrun simctl terminate booted com.myenglish.app 2>/dev/null || true
   DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer xcrun simctl launch booted com.myenglish.app
   ```
2. Wait ~3 seconds for WKWebView initialization, capture a screenshot, and inspect it with `read_file`:
   ```bash
   sleep 3 && DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer xcrun simctl io booted screenshot /Users/bess/.gemini/antigravity/brain/<conversation-id>/scratch/ios-sim-check.png
   ```
   *(Note: switching macOS simulator appearance via `xcrun simctl ui booted appearance light|dark` does not override an explicit app theme saved in `localStorage`.)*
