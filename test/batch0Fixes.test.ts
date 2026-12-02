import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import path from "node:path";
import { Rating } from "ts-fsrs";
import GradingBar from "@/components/review/GradingBar";
import VocabSetupScreen from "@/components/VocabSetupScreen";
import MnemonicPanel from "@/components/review/MnemonicPanel";
import { makeWord } from "./helpers";

describe("Batch 0 fixes (P0 + quick UX)", () => {
  it("VocabSetupScreen migrate mode renders a 'Để sau' dismiss button when onLater is provided", () => {
    const html = renderToStaticMarkup(
      createElement(VocabSetupScreen, {
        mode: "migrate",
        onDone: () => {},
        onLater: () => {},
      })
    );
    expect(html).toContain("Sao lưu &amp; bắt đầu lại");
    expect(html).toContain("Để sau");
  });

  it("GradingBar renders tilesAction 'Kiểm tra' button and disables it until canCheck is true", () => {
    const htmlDisabled = renderToStaticMarkup(
      createElement(GradingBar, {
        effectiveExerciseType: "letter_tiles",
        handleGrade: () => {},
        isAdvancing: false,
        isFlipped: false,
        setIsFlipped: () => {},
        hasCheckedAnswer: false,
        isCorrect: null,
        intervalPreviews: { [Rating.Again]: "1 phút", [Rating.Hard]: "6 phút", [Rating.Good]: "1 ngày", [Rating.Easy]: "4 ngày" },
        handleCheckAnswer: () => {},
        userInput: "",
        onlyAgain: false,
        allowEasy: true,
        pendingRating: null,
        onContinue: () => {},
        tilesAction: { canCheck: false, check: () => {} },
      })
    );
    expect(htmlDisabled).toContain("Kiểm tra");
    expect(htmlDisabled).toContain("disabled");

    const htmlReady = renderToStaticMarkup(
      createElement(GradingBar, {
        effectiveExerciseType: "letter_tiles",
        handleGrade: () => {},
        isAdvancing: false,
        isFlipped: false,
        setIsFlipped: () => {},
        hasCheckedAnswer: false,
        isCorrect: null,
        intervalPreviews: { [Rating.Again]: "1 phút", [Rating.Hard]: "6 phút", [Rating.Good]: "1 ngày", [Rating.Easy]: "4 ngày" },
        handleCheckAnswer: () => {},
        userInput: "",
        onlyAgain: false,
        allowEasy: true,
        pendingRating: null,
        onContinue: () => {},
        tilesAction: { canCheck: true, check: () => {} },
      })
    );
    expect(htmlReady).toContain("Kiểm tra");
    expect(htmlReady).not.toContain('disabled=""');
  });

  it("GradingBar hides FSRS interval previews when isPractice is true and shows pause prompt on Rating.Again", () => {
    const practiceHtml = renderToStaticMarkup(
      createElement(GradingBar, {
        effectiveExerciseType: "flip",
        handleGrade: () => {},
        isAdvancing: false,
        isFlipped: true,
        setIsFlipped: () => {},
        hasCheckedAnswer: false,
        isCorrect: null,
        intervalPreviews: { [Rating.Again]: "1 phút", [Rating.Hard]: "6 phút", [Rating.Good]: "3 ngày", [Rating.Easy]: "7 ngày" },
        handleCheckAnswer: () => {},
        userInput: "",
        onlyAgain: false,
        allowEasy: true,
        pendingRating: null,
        onContinue: () => {},
        isPractice: true,
      })
    );
    expect(practiceHtml).not.toContain("3 ngày");
    expect(practiceHtml).toContain("không làm thay đổi lịch ôn tập");

    const againWaitHtml = renderToStaticMarkup(
      createElement(GradingBar, {
        effectiveExerciseType: "multiple_choice",
        handleGrade: () => {},
        isAdvancing: false,
        isFlipped: false,
        setIsFlipped: () => {},
        hasCheckedAnswer: true,
        isCorrect: false,
        intervalPreviews: { [Rating.Again]: "1 phút", [Rating.Hard]: "6 phút", [Rating.Good]: "3 ngày", [Rating.Easy]: "7 ngày" },
        handleCheckAnswer: () => {},
        userInput: "",
        onlyAgain: false,
        allowEasy: false,
        pendingRating: Rating.Again,
        onContinue: () => {},
      })
    );
    expect(againWaitHtml).toContain("đọc lại rồi bấm Tiếp tục");
    expect(againWaitHtml).toContain("Enter ↵");
  });

  it("MnemonicPanel hides the AI generation button when features.ai() is false (web/node)", () => {
    const leech = makeWord("l1", {
      word: "resilient",
      meaning_vn: "kiên cường",
      srs: { lapses: 3, reps: 5, state: 2, stability: 1.5 },
    });
    const html = renderToStaticMarkup(createElement(MnemonicPanel, { currentWord: leech, wordIsLeech: true }));
    expect(html).not.toContain("Tạo câu ví dụ &amp; mẹo nhớ mới bằng AI");
  });

  it("CliGuideView does not advise --dangerously-skip-permissions and release.mjs keeps Android releases non-latest", () => {
    const cliGuide = readFileSync(path.resolve(__dirname, "../src/components/CliGuideView.tsx"), "utf8");
    expect(cliGuide).not.toContain("--dangerously-skip-permissions");
    expect(cliGuide).toContain("--sandbox --disable-slash-commands --model gemini-3.6-flash-medium");

    const releaseMjs = readFileSync(path.resolve(__dirname, "../scripts/release.mjs"), "utf8");
    expect(releaseMjs).toContain("--latest=false");

    const publishUpdateMjs = readFileSync(path.resolve(__dirname, "../scripts/publish-app-update.mjs"), "utf8");
    expect(publishUpdateMjs).toContain("--desktop-manifest");
    expect(publishUpdateMjs).toContain("process.exit(1)");
  });
});
