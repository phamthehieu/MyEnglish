# Nâng cấp và sửa lỗi MyEnglish: rà soát 2026-12-02

> Rà soát toàn bộ app ở **v0.5.5** (commit `5ed23a0`, branch `main`).
> Kích thước: **S** = vài giờ · **M** = 1–2 ngày · **L** = từ 3 ngày trở lên.
> Mức ưu tiên: **P0** = sửa ngay · **P1** = sớm · **P2** = nên làm · **P3** = nâng cấp / dọn dẹp.
> Trạng thái kiểm tra: ✅ = đã đối chiếu trong code · 🔍 = phát hiện khi rà soát, cần kiểm tra lại trước khi sửa.
> Nên làm trước: **#1 → #2 → #33–#37 → #3 → #4** (xem lý do ở cuối).
>
> **Bổ sung cùng ngày:** mục **#33–#42** về tính đồng nhất của việc học. Các phần của app đang chạy như những giáo trình
> riêng, nên khi ôn vẫn gặp từ chưa học, IPA không được dạy như một kỹ năng, và việc học chưa hướng tới giao tiếp.

---

## Bảng tóm tắt

| # | Việc | Ưu tiên | Cỡ | Kiểm tra |
|---|---|---|---|---|
| 1 | Thêm từ ngoài Oxford làm bật màn hình xoá toàn bộ từ vựng | P0 | S | ✅ |
| 2 | Release Android có thể làm hỏng cập nhật desktop | P0 | S | ✅ |
| 3 | XP thử thách phản xạ không có giới hạn theo ngày | P1 | S | ✅ |
| 4 | Client tự ghi được `profiles.level` | P1 | S | ✅ |
| 5 | Giới hạn tần suất theo `device_id` do client tự đặt | P1 | M | 🔍 |
| 6 | Hướng dẫn cài AI CLI dùng `--dangerously-skip-permissions` | P1 | S | ✅ |
| 7 | Gemini key trên Android lưu thành file | P1 | M | ✅ |
| 8 | Thông báo cập nhật APK không bắt buộc có `sha256` | P1 | S | ✅ |
| 9 | Trình quản lý mật khẩu không điền được form đăng nhập | P1 | S | ✅ |
| 10 | Kế hoạch "Hôm nay" dài gấp khoảng đôi số phút đã chọn | P2 | M | ✅ |
| 11 | Đáp án sau "Không nhớ" chỉ hiện 1,2 giây | P2 | S | ✅ |
| 12 | Bài "viết câu tự do" được chọn cả khi không có AI | P2 | S | ✅ |
| 13 | Điều kiện "đạt mục tiêu" khác nhau giữa các nền tảng | P2 | S | ✅ |
| 14 | Bước "đọc to trước khi học tiếp" không bao giờ bị bắt buộc | P2 | S | ✅ |
| 15 | "Kiểm tra từ đã biết" ghi `last_review = now` | P2 | S | ✅ |
| 16 | Thưởng thử thách tuần chỉ được trả khi mở một số màn hình | P2 | S | ✅ |
| 17 | Từ điển tự tạo câu ví dụ giả | P2 | S | ✅ |
| 18 | Ngưỡng "đã biết / nhớ lâu" không thống nhất | P2 | M | 🔍 |
| 19 | Từ trong gói ưu tiên có thể bị xoá khi đổi cấp | P2 | S | 🔍 |
| 20 | Shadowing: 69 mục trùng video, chỉ 14/182 có tiếng Việt | P2 | M | ✅ |
| 21 | Ngữ pháp chương 21 và 26 không có bài tập | P2 | M | ✅ |
| 22 | Từ điển Việt–Anh: "nó" chỉ trỏ tới "IT" | P2 | S | ✅ |
| 23 | Onboarding không hỏi mục tiêu nói (cố định "work") | P2 | S | ✅ |
| 24 | Nhận giọng nói cho bản desktop | P3 | L | ✅ |
| 25 | AI cho bản web | P3 | L | ✅ |
| 26 | Đưa Viết, Shadowing, Sổ lỗi vào "Hôm nay" | P3 | M | ✅ |
| 27 | Lưu tiến độ Shadowing theo từng bài | P3 | M | 🔍 |
| 28 | Quyết định số phận tính năng AI đang tắt | P3 | M | ✅ |
| 29 | Dùng hoặc xoá 3 thẻ không được gắn vào màn hình nào | P3 | S | ✅ |
| 30 | Dọn code chết và chú thích sai | P3 | S | ✅ |
| 31 | Test giao diện và test end-to-end | P3 | L | ✅ |
| 32 | CI: thêm lint, build Android và desktop | P3 | M | ✅ |
| 33 | Tách "Học từ mới" và "Ôn tập" | P1 | M | ✅ |
| 34 | Không kiểm tra thứ chưa dạy (phản xạ, shadowing, đáp án nhiễu) | P1 | S | ✅ |
| 35 | Từ của chặng nói: báo rõ và gắn câu của chặng | P1 | S | ✅ |
| 36 | Bấm vào IPA trên thẻ từ để học âm đó | P1 | M | ✅ |
| 37 | Phát âm là việc chính hằng ngày cho A0–A2 | P1 | S | ✅ |
| 38 | "Bài học giao tiếp": lấy chặng nói làm xương sống | P2 | L | ✅ |
| 39 | Từ mới lấy theo chủ đề đang học | P2 | M | ✅ |
| 40 | Ngữ pháp theo nhu cầu nói | P2 | M | ✅ |
| 41 | Một phiên "Ôn" chung cho mọi kỹ năng | P2 | L | ✅ |
| 42 | Đo tiến bộ bằng "nói được gì" | P3 | M | — |

---

## P0: Sửa ngay

### 1. Thêm từ ngoài Oxford làm bật màn hình xoá toàn bộ từ vựng (P0, S, ✅)

- **Vấn đề:**
  - Trong tab Từ điển, thêm một từ không thuộc Oxford 5000 thì `addDictionaryEntryToSrs` gọi `insertEnrichedWord` ([dictionary.ts:814](../../src/services/dictionary.ts)). Từ đó được lưu với `catalog_id = NULL`.
  - Lần mở app sau, `needsVocabMigration` ([vocabReset.ts:23](../../src/services/vocabReset.ts)) đếm thấy từ có `catalog_id IS NULL` nên bật màn hình "chuyển bộ từ" ở chế độ `migrate`.
  - Màn hình này ([VocabSetupScreen.tsx:93-101](../../src/components/VocabSetupScreen.tsx)) **không có nút đóng**. Nút duy nhất là "Sao lưu & bắt đầu lại". Nó xoá mọi từ, thẻ FSRS, `review_logs` và gửi tombstone lên cloud, nên thiết bị khác cũng mất theo.
  - Từ do thiết bị khác đồng bộ về (cũng có `catalog_id = NULL`) gây ra đúng lỗi này.
- **Ảnh hưởng:** người dùng mất toàn bộ tiến độ từ vựng chỉ vì thêm một từ từ Từ điển.
- **Hướng sửa:**
  - Lưu một cờ một lần, ví dụ `myenglish_vocab_deck_migrated_v1`, khi người dùng đã qua bước chuyển bộ từ, hoặc khi họ cài app sau lúc có bộ Oxford. Đã có cờ thì `needsVocabMigration` luôn trả `false`.
  - Hoặc đánh dấu nguồn của từ (thêm cột `origin`: `legacy | dictionary | catalog`) và chỉ đếm từ `legacy`.
  - Thêm nút "Để sau" vào màn hình `migrate`.
  - Thêm test: thêm một từ từ Từ điển rồi gọi `needsVocabMigration()`, kết quả phải là `false`.
- **File liên quan:** `src/services/vocabReset.ts`, `src/services/dictionary.ts`, `src/services/db.ts`, `src/components/VocabSetupScreen.tsx`, `src/components/MainDashboard.tsx` (đoạn gọi `needsVocabMigration`).

### 2. Release Android có thể làm hỏng cập nhật desktop (P0, S, ✅)

- **Vấn đề:**
  - `scripts/release.mjs:154` chạy `gh release create <tag> <apk>`, tức release **chỉ có APK**. Mặc định GitHub đặt release mới nhất làm "latest".
  - Updater desktop đọc `https://github.com/.../releases/latest/download/latest.json` ([tauri.conf.json:81](../../src-tauri/tauri.conf.json)). File `latest.json` chỉ do `scripts/release-all.sh` tạo ra.
  - Sau một lần phát hành Android, app desktop nhận lỗi 404 và không bao giờ thấy bản mới.
- **Hướng sửa (chọn 1):**
  - Thêm `--latest=false` vào lệnh `gh release create` của `release.mjs` khi release không có bản desktop.
  - Hoặc (khuyên dùng) đưa `latest.json` của desktop lên nhánh `app-update`, giống cách Android đọc `app-update.json`. Endpoint của updater khi đó không phụ thuộc release nào là "latest".
  - Kiểm tra trên repo thật: release "latest" hiện tại có `latest.json` không.
- **File liên quan:** `scripts/release.mjs`, `scripts/release-all.sh`, `scripts/publish-app-update.mjs`, `src-tauri/tauri.conf.json`.

---

## Đồng nhất việc học, hướng tới giao tiếp

### Chẩn đoán

App đang chạy 6 "giáo trình" song song. Mỗi phần tự chọn nội dung theo thứ tự riêng, và chỉ nối với nhau bằng vài sợi mỏng trong `learningLinks.ts`: câu nói đúng thì các từ trong câu được tính là đã ôn; câu sai thì các từ đó thành "từ yếu"; mẫu câu sai nhiều thì hiện mẹo ngữ pháp.

| Phần | Chọn nội dung theo | Nối với phần khác |
|---|---|---|
| Từ vựng | Danh sách Oxford, theo cấp và tần suất (`vocabFeed.ts`) | Nhận thêm 12 từ từ chặng nói, âm thầm đẩy lên đầu hàng |
| Mẫu câu | 120 chặng theo chủ đề | Mỗi chặng dẫn sang một hội thoại (`STAGE_CONVERSATION`) |
| Hội thoại | Tình huống của chặng | Gắn với chặng nói |
| Ngữ pháp | Thứ tự chương của sách (bắt đầu từ các thì) | Có mẹo theo chặng, nhưng bài sách mới bị ẩn khi đang theo lộ trình nói |
| Phát âm / IPA | 10 bài + 44 âm, thứ tự riêng | Gần như không nối |
| Shadowing | Video YouTube theo cấp | Không nối |

Hệ quả cho người học:
- Học từ theo một thứ tự, nói theo chủ đề khác, ngữ pháp theo sách, còn phát âm đứng riêng.
- Lúc ôn vẫn gặp từ chưa học.
- IPA chỉ là một dòng chữ trên thẻ.
- Màn hình "Hôm nay" là 5–7 việc rời rạc, không phải một bài học liền mạch.

**Điểm quan trọng:** gần như toàn bộ nội dung cần thiết **đã có sẵn**. Mỗi chặng nói đã có mẫu câu, hội thoại, mẹo ngữ pháp (`grammarTips`, 24 chủ đề mỗi cấp) và danh sách từ. Cái thiếu là một xương sống chung, chứ không phải nội dung mới.

**Năm nguyên tắc** cho mọi thay đổi bên dưới:
1. Không bao giờ kiểm tra thứ chưa dạy.
2. Học mới và Ôn tách bạch, mỗi phần một nút riêng.
3. Từ mới đến từ chủ đề đang học. Danh sách Oxford lùi lại làm kho từ mở rộng.
4. IPA là một kỹ năng: mỗi bài có một âm trọng tâm, gắn với từ của bài.
5. Mỗi bài kết thúc bằng nói và viết, không dừng ở trắc nghiệm.

### Giai đoạn 1: sửa nhanh, chưa đổi cấu trúc (khoảng 1 tuần)

#### 33. Tách "Học từ mới" và "Ôn tập" (P1, M, ✅)

- **Vấn đề:**
  - Mọi phiên từ vựng đều đi qua một lối vào duy nhất, `handleStartReview` ([MainDashboard.tsx:818](../../src/components/MainDashboard.tsx)), rồi tới `buildReviewSession` ([smartReview.ts:712](../../src/services/smartReview.ts)).
  - Hàm này rải từ mới đều giữa các thẻ ôn. Người học bấm "Ôn tập" mà vẫn gặp từ chưa từng thấy, và không biết mình đang học hay đang ôn.
  - Nút "Học thêm từ mới" ([TodayTab.tsx:274](../../src/components/dashboard/TodayTab.tsx), [ReviewTab.tsx:104](../../src/components/dashboard/ReviewTab.tsx)) cũng mở đúng loại phiên trộn này.
- **Hướng sửa:**
  - **Ôn tập:** gọi `buildReviewSession` với `noNewCards: true` (tùy chọn này đã có sẵn).
  - **Học từ mới:** một phiên riêng, mỗi nhóm 5 từ. Với mỗi từ: giới thiệu (nghe, IPA, câu ví dụ, đọc to) → kiểm tra ngay trong phiên → chốt. Dùng lại luồng giới thiệu từ mới có sẵn trong `useReviewSession.ts`.
  - **Hôm nay:** tách việc `vocab` thành 2 việc, "Ôn N từ đến hạn" rồi "Học N từ mới". Ôn trước, học sau.
  - **Phiên tập trung (có hẹn giờ):** cũng theo thứ tự ôn hết rồi mới học từ mới, thay vì trộn.
- **File liên quan:** `MainDashboard.tsx`, `smartReview.ts`, `useReviewSession.ts`, `todayPlan.ts`, `TodayTab.tsx`, `ReviewTab.tsx`, `runTask.ts`.

#### 34. Không kiểm tra thứ chưa dạy (P1, S, ✅)

- **Vấn đề:** ngoài #33, còn 3 chỗ lấy từ chưa học ra để kiểm tra:
  - **Thử thách phản xạ:** khi người học có dưới 40 từ, app thêm từ Oxford chưa học vào bài ([reflexChallenge.ts:217](../../src/services/reflexChallenge.ts)).
  - **Shadowing, chế độ điền từ:** `pickBlanks` cộng 100 điểm cho từ chưa học ([shadowingPractice.ts:72](../../src/services/shadowingPractice.ts)), tức **cố ý** đục lỗ đúng những từ người học chưa biết.
  - **Đáp án nhiễu của trắc nghiệm:** lấy cả từ Oxford chưa học ([vocabCatalog.ts:300](../../src/services/vocabCatalog.ts), gộp vào ở [MainDashboard.tsx:619](../../src/components/MainDashboard.tsx)). Người mới có thể gặp những lựa chọn tiếng Anh mình chưa từng thấy.
- **Hướng sửa:**
  - **Phản xạ:** chỉ mở khi người học đã có khoảng 30 từ đã học. Bỏ phần lấy thêm từ kho.
  - **Shadowing:** ưu tiên đục lỗ những từ đã học, để luyện nhớ lại. Từ chưa học thì chạm vào xem nghĩa, không đục lỗ.
  - **Đáp án nhiễu:** lựa chọn bằng tiếng Anh chỉ lấy từ đã học (cùng loại từ nếu được). Từ trong kho chỉ dùng khi lựa chọn là nghĩa tiếng Việt.
  - Thêm test cho nguyên tắc này: với một người học chỉ có N từ đã học, không bài nào được hỏi hay đục lỗ một từ ngoài N từ đó.
- **File liên quan:** `reflexChallenge.ts`, `ReflexChallengeModal.tsx`, `shadowingPractice.ts`, `ShadowingPractice.tsx`, `vocabCatalog.ts`, `MainDashboard.tsx`.

#### 35. Từ của chặng nói: báo rõ và gắn câu của chặng (P1, S, ✅)

- **Vấn đề:** `addStageWords` ([roadmap/words.ts](../../src/services/roadmap/words.ts)) âm thầm đẩy tối đa 12 từ của chặng nói lên đầu hàng từ mới. Các từ này xuất hiện trong phiên từ vựng không theo cấp người học đã chọn và không kèm câu của chặng, nên người học không biết vì sao chúng có mặt.
- **Hướng sửa:**
  - Khi thêm từ, hiện thông báo rõ, ví dụ "Đã thêm 10 từ của chủ đề *Gọi đồ uống*".
  - Thẻ giới thiệu ghi nguồn "Từ của chủ đề X", và dùng câu mẫu của chặng làm ví dụ đầu tiên thay cho câu ví dụ Oxford.
  - Cần lưu nguồn của từ: thêm cột `origin` / `stage_id` cho bảng `words`, dùng chung với cách sửa #1.
- **File liên quan:** `src/services/roadmap/words.ts`, `vocabFeed.ts` (`pullWordFromDeck`), `db.ts`, `src/components/review/FlipCard.tsx`, `RevealedWordContent.tsx`.

#### 36. Bấm vào IPA trên thẻ từ để học âm đó (P1, M, ✅)

- **Vấn đề:** IPA trên thẻ từ (`FlipCard`, `RevealedWordContent`, `WordInspector`) chỉ là chữ. Không có cách nào đi từ một từ sang bài học âm. 44 bài âm có video khẩu hình (`phonemes.ts`, `phonemeVideos.ts`) chỉ mở được từ tab Phát âm.
- **Hướng sửa:**
  - Tách chuỗi IPA thành từng âm. Bấm vào một âm thì mở `SoundIntro` (video khẩu hình và ví dụ).
  - Tô màu các âm người Việt hay sai: /θ/, /ð/, /ʃ/, /ʒ/, các âm cuối /s/, /z/, /t/, /d/, /k/, cặp /æ/–/e/… Dữ liệu lỗi đã có trong `src/data/pronunciation.ts`.
  - Ghi lại "đã gặp âm này trong từ X", để bài âm dùng chính những từ người học đang học làm ví dụ.
- **File liên quan:** `src/components/review/*`, `src/components/dashboard/WordInspector.tsx`, `SoundIntro.tsx`, `src/data/phonemes.ts`, `src/services/phonemeMatcher.ts`.

#### 37. Phát âm là việc chính hằng ngày cho A0–A2 (P1, S, ✅)

- **Vấn đề:** phát âm chỉ là việc chính với người mất gốc (A0) còn ở chặng 1 (`prioritizePronunciation`, [todayPlan.ts:63](../../src/components/dashboard/todayPlan.ts), [TodayTab.tsx:249](../../src/components/dashboard/TodayTab.tsx)). Với A1–A2 nó là việc "thêm", và vì kế hoạch hay vượt giờ (#10) nên gần như luôn rơi xuống "Thêm nếu muốn".
- **Hướng sửa:**
  - Đổi điều kiện sang `isBeginner()` ([learnerProfile.ts:46](../../src/services/learnerProfile.ts)), hàm đã bao gồm A0, A1, A2.
  - Mỗi ngày 3 phút, 1 âm, theo thứ tự lỗi người Việt hay mắc. Ưu tiên âm có trong các từ đang học (#36).

### Giai đoạn 2: tái cấu trúc quanh "bài học giao tiếp" (khoảng 2–4 tuần, cần tài liệu thiết kế riêng)

#### 38. "Bài học giao tiếp": lấy chặng nói làm xương sống (P2, L, ✅)

- **Ý tưởng:** mỗi chặng nói (24 chủ đề × 5 cấp = 120 chặng) trở thành một bài học. Ví dụ bài "Gọi đồ ở quán cà phê" (A1):
  1. **Từ và cụm từ của bài** (8–10 cái, lấy từ mẫu câu và hội thoại của bài), có audio và IPA.
  2. **Âm trọng tâm**, ví dụ /θ/ trong "thank you": xem video khẩu hình, rồi luyện trên các từ của bài.
  3. **Mẫu câu:** "Can I have a ___, please?", "How much is ___?"
  4. **Ngữ pháp cho nói:** chỉ phần mà các mẫu câu cần (Can I…?, a/an).
  5. **Hội thoại:** tình huống gọi món (`cafe-order` đã có sẵn).
  6. **Viết 2 câu về bản thân**, dùng mẫu câu vừa học.
  7. **Shadowing cùng chủ đề** (tùy chọn, nếu có video phù hợp).
- **"Hôm nay" chỉ còn 2 phần:**
  - **Ôn:** mọi thứ đến hạn (#41).
  - **Bài hôm nay:** bước tiếp theo của bài đang học.
  - Hai phần này thay cho 5–7 việc rời rạc hiện nay. Ngân sách phút chia cho 2 phần, nên #10 cũng được giải quyết luôn.
- **Dữ liệu cần thêm cho mỗi chặng:** âm trọng tâm (`sound`), đề bài viết (`writingPrompt`), và (nếu có) video shadowing cùng chủ đề.
- **File liên quan:** `src/services/roadmap/*`, `src/components/roadmap/DaySession.tsx`, `todayPlan.ts`, `TodayTab.tsx`, `src/data/patterns/*.json`.

#### 39. Từ mới lấy theo chủ đề đang học (P2, M, ✅)

- **Vấn đề:** thứ tự từ mới theo danh sách Oxford, theo cấp và tần suất (`vocabFeed.ts`), không liên quan tới chủ đề người học đang nói.
- **Hướng sửa:**
  - Nguồn chính là từ của bài đang học (#38).
  - Khi bài không đủ số từ mới mỗi ngày, bù bằng từ Oxford cùng cấp, ưu tiên từ cùng chủ đề.
  - Giữ các cách thêm từ hiện có ("Học sớm", gói từ, đánh dấu cả cấp "Đã biết"). Với người không theo lộ trình nói, vẫn dùng thứ tự Oxford.
- **Liên quan:** #23 (onboarding hỏi lại mục tiêu nói), vì chủ đề của bài phụ thuộc vào mục tiêu.

#### 40. Ngữ pháp theo nhu cầu nói (P2, M, ✅)

- **Vấn đề:** sổ tay ngữ pháp đi theo chương sách, và bài mới bị ẩn khi người học đang theo lộ trình nói ([todayPlan.ts:94](../../src/components/dashboard/todayPlan.ts)). Người theo lộ trình vì thế gần như không học sổ tay.
- **Hướng sửa:**
  - Mỗi bài học giao tiếp gắn 1–2 bài sổ tay liên quan (nối mẹo trong `grammarTips` với id bài của sổ tay).
  - Sổ tay trở thành tài liệu tra cứu, và chỉ đưa vào lịch ôn FSRS những bài đã được gắn vào bài học.

#### 41. Một phiên "Ôn" chung cho mọi kỹ năng (P2, L, ✅)

- **Vấn đề:** mỗi phần có hàng ôn riêng với lịch riêng:

  | Phần | Lịch ôn hiện tại |
  |---|---|
  | Từ vựng | FSRS |
  | Mẫu câu | 2, 4, 7, 15, 30 ngày |
  | Câu hội thoại | Các hộp 1, 2, 4, 7, 15, 30 ngày |
  | Ngữ pháp | FSRS |
  | Sổ lỗi | FSRS |
  | Phát âm | Tiêu chí thành thạo riêng |

  Người học phải tự đi từng tab để ôn.
- **Hướng sửa:** một phiên "Ôn" gộp mọi mục đến hạn, xen kẽ các loại bài và xếp theo mức khẩn cấp. Mỗi loại vẫn giữ lịch của mình, phiên chung chỉ là lớp gom và sắp xếp.

#### 42. Đo tiến bộ bằng "nói được gì" (P3, M)

- **Vấn đề:** màn hình Tiến độ đo số từ, XP và chuỗi ngày học, nhưng không cho thấy người học đã **nói được gì**.
- **Hướng sửa:**
  - Thêm mục "Có thể nói" theo chủ đề: số tình huống đã nói trôi chảy, số mẫu câu đã thành thạo, số âm đã vững.
  - Hiện dưới dạng câu "Tôi có thể…" theo CEFR, ví dụ "Tôi có thể gọi món ở quán cà phê".

---

## P1: Công bằng XP và bảo mật

### 3. XP thử thách phản xạ không có giới hạn theo ngày (P1, S, ✅)

- **Vấn đề:**
  - `recordReflexCompletion` gọi `awardXP(summary.totalXP)` mà không có giới hạn ([reflexChallenge.ts:563](../../src/services/reflexChallenge.ts)). Trong khi đó phiên tập trung giới hạn 60 XP/ngày và rương nhiệm vụ 30 XP.
  - Bảng xếp hạng tính theo XP, nên có thể chơi lặp lại để leo hạng, đến trần 5.000 XP/ngày của server.
  - Nhãn "+80 XP" ([TodayTab.tsx:456](../../src/components/dashboard/TodayTab.tsx)) thấp hơn mức tối đa thực tế là 90.
- **Hướng sửa:**
  - Thêm giới hạn XP/ngày cho phản xạ (ví dụ 60). Nên viết thành một helper chung `capDailyXP(kind, amount)`, dùng cho mọi nguồn XP phụ.
  - Sửa nhãn cho khớp, hoặc đọc nhãn từ hằng số.
  - Lưu `stats` của phản xạ bằng `persistKeyNow` để không mất khi app đóng đột ngột.

### 4. Client tự ghi được `profiles.level` (P1, S, ✅)

- **Vấn đề:** `grant update (display_name, level, streak, updated_at) on public.profiles to authenticated` ([0001_init.sql:27](../../supabase/migrations/0001_init.sql)). Server chỉ chặn `level` giảm (0004), nên client có thể đặt bất kỳ giá trị nào từ 1 đến 1000.
- **Hướng sửa:**
  - Migration mới: `revoke update (level) on public.profiles from authenticated`.
  - Tính `level` ở server từ tổng `xp_daily`, bằng trigger hoặc trong RPC đồng bộ XP.
  - Xem lại `streak` theo cùng cách: hiện đã bị kẹp theo các ngày có XP, nhưng vẫn do client gửi.

### 5. Giới hạn tần suất theo `device_id` do client tự đặt (P1, M, 🔍)

- **Vấn đề (từ rà soát, cần kiểm tra lại):**
  - Một số RPC (`send_feedback`, `report_errors`, `save_push_subscription`) giới hạn tần suất theo `device_id` do client tự đặt. Script chỉ cần đổi id là vượt giới hạn.
  - Các trần chung (feedback 60/giờ, lỗi 3.000/giờ, đăng ký push 60/phút) có thể bị một người dùng cạn, chặn luôn người khác.
  - `display_name_available` gọi được khi chưa đăng nhập, nên có thể dò danh sách tên người dùng.
- **Hướng sửa:**
  - Với người đã đăng nhập, giới hạn theo `auth.uid()`.
  - Với lời gọi ẩn danh, đi qua Edge Function và giới hạn theo IP.
  - Yêu cầu đăng nhập với `display_name_available`, hoặc giới hạn tần suất cho nó.
- **File liên quan:** `supabase/migrations/0008_feedback.sql`, `0009_client_errors.sql`, `0010_web_push.sql`, `0001_init.sql`.

### 6. Hướng dẫn cài AI CLI dùng `--dangerously-skip-permissions` (P1, S, ✅)

- **Vấn đề:**
  - Màn hình Cài đặt bảo người dùng copy lệnh `agy --dangerously-skip-permissions --model gemini-3.8-flash-low -p "Hello, world!"` ([CliGuideView.tsx:1741, 1855](../../src/components/CliGuideView.tsx)).
  - Trong khi đó Rust cố ý **không** dùng cờ này mà chạy `--sandbox` ([lib.rs:120-122](../../src-tauri/src/lib.rs)), có test kiểm tra điều đó, và dùng model `gemini-3.6-flash-medium` ([lib.rs:102](../../src-tauri/src/lib.rs)).
  - Hướng dẫn tập cho người dùng một thói quen không an toàn, và kiểm tra một model khác với model app thực sự dùng.
- **Hướng sửa:** dùng đúng tham số mà Rust dùng (`--sandbox`, model trong `AI_MODEL`). Tốt nhất là gọi lệnh `check_cli_status` để kiểm tra, thay vì bắt người dùng copy lệnh.

### 7. Gemini key trên Android lưu thành file (P1, M, ✅)

- **Vấn đề:**
  - Trên Android và Linux, key được lưu ở `<app data>/gemini_api_key.secret` ([ai_api.rs:94-115](../../src-tauri/src/ai_api.rs)).
  - Chú thích đầu file ([ai_api.rs:5](../../src-tauri/src/ai_api.rs)) lại nói key "không bao giờ" nằm trong file thường.
  - Thư mục riêng của app khó bị app khác đọc, nhưng máy đã root hoặc bản sao lưu adb vẫn đọc được.
- **Hướng sửa:**
  - Trên Android, lưu key qua Android Keystore (`EncryptedSharedPreferences`), thông qua một cầu nối Kotlin giống `AndroidTTS`.
  - Sửa chú thích cho đúng thực tế.

### 8. Thông báo cập nhật APK không bắt buộc có `sha256` (P1, S, ✅)

- **Vấn đề:** [appUpdate.ts:46](../../src/services/appUpdate.ts) chỉ kiểm tra `sha256` khi thông báo có trường này. Thông báo thiếu `sha256` vẫn được chấp nhận, nên APK được cài mà không đối chiếu hash.
- **Hướng sửa:**
  - Bắt buộc có `sha256` trong `parseAppUpdate` (thiếu thì trả `null`).
  - `scripts/publish-app-update.mjs` luôn tính và ghi hash.
  - Cập nhật test `appUpdate`.

### 9. Trình quản lý mật khẩu không điền được form đăng nhập (P1, S, ✅)

- **Vấn đề:** [inputGuards.ts:29-39](../../src/lib/inputGuards.ts) gắn `autocomplete="off"`, `data-lpignore`, `data-1p-ignore` lên **mọi** ô nhập, kể cả `type="password"` và ô email ở form đăng nhập Supabase. Người dùng phải gõ tay mật khẩu, nên dễ chọn mật khẩu yếu.
- **Hướng sửa:**
  - Bỏ qua các ô `type="password"` và `type="email"`, cùng các ô có thuộc tính `data-allow-autofill`.
  - Gắn `autocomplete="email"`, `current-password`, `new-password` đúng chỗ trong `AccountSettings`.
  - Thêm một trường hợp vào test `inputGuards`.

---

## P2: Logic học và trải nghiệm

### 10. Kế hoạch "Hôm nay" dài gấp khoảng đôi số phút đã chọn (P2, M, ✅)

- **Vấn đề:**
  - Lộ trình nói lập kế hoạch ngày với **toàn bộ** số phút đã chọn ([useRoadmap.ts:39](../../src/components/roadmap/useRoadmap.ts)).
  - `buildTodayTasks` lại luôn cộng thêm phần từ vựng, và chỉ xếp các việc "thêm" vào phần thời gian còn lại ([todayPlan.ts:199](../../src/components/dashboard/todayPlan.ts)).
  - Khi đang theo lộ trình nói, ngày học thường dài gấp khoảng đôi số phút người dùng đăng ký, và các việc thêm gần như luôn bị đẩy xuống "Thêm nếu muốn".
- **Hướng sửa:**
  - Chia ngân sách phút trước, ví dụ 50% nói và 50% từ vựng (tỉ lệ đổi theo trình độ), rồi truyền phần dành cho nói vào `buildDayPlan`.
  - Thêm test cho `buildTodayTasks`: tổng phút của các việc không tùy chọn không được vượt `input.minutes` (cho phép lệch khoảng 10%).
  - Sửa chú thích đầu `todayPlan.ts` ("at most 3 things"), vì nó không còn đúng.
- **Liên quan:** nếu làm #38, "Hôm nay" chỉ còn 2 phần (Ôn và Bài hôm nay), và ngân sách phút được chia ngay từ đầu.

### 11. Đáp án sau "Không nhớ" chỉ hiện 1,2 giây (P2, S, ✅)

- **Vấn đề:**
  - [FlashcardReview.tsx:149-157](../../src/components/FlashcardReview.tsx) tự chuyển thẻ sau 500 ms (trả lời đúng) và 1.200 ms (Again).
  - Chú thích trong `useReviewSession.ts` lại nói "không tự chuyển, người học bấm khi sẵn sàng".
  - Với câu sai, 1,2 giây không đủ để đọc đáp án, nghĩa và ví dụ. Đây lại là lúc học được nhiều nhất.
- **Hướng sửa:**
  - Khi trả lời đúng: giữ tự chuyển.
  - Khi Again hoặc sai: chờ người học bấm "Tiếp tục", hoặc nhấn Enter/Space.
  - Có thể thêm tùy chọn trong Cài đặt.

### 12. Bài "viết câu tự do" được chọn cả khi không có AI (P2, S, ✅)

- **Vấn đề:**
  - [useReviewSession.ts:433-442](../../src/hooks/useReviewSession.ts) chọn `free_writing` (AI chấm) mà không kiểm tra AI có sẵn không. Trên web `features.ai()` là `false`, và trên desktop có thể chưa có key hoặc CLI.
  - Người học viết xong câu mới bị chuyển sang bài đánh vần.
- **Hướng sửa:** chỉ chọn `free_writing` khi `features.ai()` đúng **và** đã có key hoặc CLI. Kết quả kiểm tra có thể lưu tạm lúc mở phiên.

### 13. Điều kiện "đạt mục tiêu" khác nhau giữa các nền tảng (P2, S, ✅)

- **Vấn đề:**
  - Desktop ([srs.ts:926-938](../../src/services/srs.ts)): đủ số câu **và** không còn từ đến hạn **và** không còn bài ngữ pháp đến hạn.
  - Android ([mobileReminders.ts:409](../../src/services/mobileReminders.ts)) và web push: chỉ cần đủ số câu.
  - Cùng một người có thể bị desktop nhắc tiếp, trong khi điện thoại đã ngừng nhắc.
- **Hướng sửa:** viết một hàm dùng chung `isDailyGoalMet(work)` trong `streak.ts` hoặc `dayClose.ts`, rồi dùng nó ở cả 3 nơi và trong Edge Function `send-reminders`.

### 14. Bước "đọc to trước khi học tiếp" không bao giờ bị bắt buộc (P2, S, ✅)

- **Vấn đề:**
  - `GradingBar` nhận `introLocked`, `isPractice`, `tilesAction` nhưng bỏ qua cả ba (đổi tên thành `_introLocked`…, [GradingBar.tsx:58-61](../../src/components/review/GradingBar.tsx)).
  - Bước "đọc to từ trước khi qua thẻ giới thiệu" mô tả ở `useReviewSession.ts` không bao giờ được bắt buộc.
  - Phần nối `tilesAction` là code chết.
- **Hướng sửa:** chọn một trong hai: làm cho bước này hoạt động (khóa nút khi `introLocked`), hoặc xoá các prop và chú thích liên quan.

### 15. "Kiểm tra từ đã biết" ghi `last_review = now` (P2, S, ✅)

- **Vấn đề:** `checkKnownNow` ([knownWords.ts:78](../../src/services/knownWords.ts)) đặt cả `next_review_date` và `last_review` bằng thời điểm hiện tại. Lần ôn kế tiếp vì thế được tính như ôn trong cùng ngày (thời gian trôi qua là 0, xác suất nhớ dự đoán là 1), làm sai cả dữ liệu cho bộ tối ưu FSRS.
- **Hướng sửa:** chỉ đổi `next_review_date`, giữ nguyên `last_review`.

### 16. Thưởng thử thách tuần chỉ được trả khi mở một số màn hình (P2, S, ✅)

- **Vấn đề:** `claimWeeklyRewards` chỉ được gọi khi `WeeklyProgressCard` hiển thị ([WeeklyProgressCard.tsx:59](../../src/components/WeeklyProgressCard.tsx)), tức khi mở tab Tiến độ hoặc Ôn tập. Ai không mở các tab đó thì không nhận được XP thử thách, hoặc nhận muộn sang tuần sau.
- **Hướng sửa:** gọi `claimWeeklyRewards` trong phần ghi nhận hoạt động (sau mỗi phiên, nơi `dailyQuests` đang được cập nhật), và chỉ để thẻ hiển thị kết quả.

### 17. Từ điển tự tạo câu ví dụ giả (P2, S, ✅)

- **Vấn đề:** khi mục từ không có ví dụ, [dictionary.ts:805-810](../../src/services/dictionary.ts) tạo câu `Let's look up the meaning of "X".` Bài điền từ (cloze) và nghe có thể dùng câu này, vốn không dạy được gì về nghĩa.
- **Hướng sửa:** để trống phần ví dụ, và khi chọn dạng bài thì loại các bài cần câu ví dụ nếu từ không có câu thật.

### 18. Ngưỡng "đã biết / nhớ lâu" không thống nhất (P2, M, 🔍)

- **Vấn đề:** "đã biết" có ít nhất 3 định nghĩa khác nhau: stability ≥ 7 ngày (`isWordKnown`), ≥ 21 ngày ("Nhớ lâu" trong `wordStatus`), và "ở trạng thái Review + đã có 1 lần ôn thật" (độ phủ trong `coverage`). Các con số trên những màn hình khác nhau vì thế có thể lệch nhau.
- **Hướng sửa:** gom về `wordStatus.ts` với tên rõ ràng (`isLearning`, `isKnown`, `isRememberedLong`), rồi thay các nơi đang tự tính.

### 19. Từ trong gói ưu tiên có thể bị xoá khi đổi cấp (P2, S, 🔍)

- **Vấn đề (từ rà soát):** `prioritizePackForStudy` không thêm từ vào danh sách "đã chọn" và không kiểm tra tombstone. Sau đó `changeStudyLevels` ([vocabFeed.ts:492-505](../../src/services/vocabFeed.ts)) có thể xoá các từ chưa học đó.
- **Hướng sửa:** cho các từ của gói đi qua đúng đường mà "Học sớm" đang dùng (ghi vào `myenglish_picked_words_v1`).

### 20. Shadowing: 69 mục trùng video, chỉ 14/182 có tiếng Việt (P2, M, ✅)

- **Vấn đề:**
  - `src/data/shadowing/index.json` có 182 mục nhưng chỉ 113 video khác nhau. Có video xuất hiện ở 3 cấp (A1, B1, B2).
  - Chỉ 14 mục có `hasVi`, nên phần "Bắt đầu cho người mới" gần như trống.
- **Hướng sửa:**
  - Mỗi video chỉ giữ một mục, ở cấp phù hợp nhất. Sửa `build-shadowing.mjs` để không thêm trùng.
  - Chạy `npm run shadowing:vi` để thêm bản dịch tiếng Việt, ưu tiên A1 và A2.

### 21. Ngữ pháp chương 21 và 26 không có bài tập (P2, M, ✅)

- **Vấn đề:** trong `grammarCatalog.json`, chương 21 và 26 có 0 nhóm bài tập. Các bài trong 2 chương này hoàn thành chỉ bằng cách đọc, và không bao giờ được ôn lại.
- **Hướng sửa:** thêm bài tập bằng quy trình nhập có sẵn (`docs/grammar-exercise-prompt.md` và `GrammarExerciseImportModal`), rồi đóng gói vào catalog.
- *Ghi chú:* chương 3–31 **có** bài tập. Chúng nằm trong `exerciseSets[].items`, và `extractPracticeGroups` ([grammarBook.ts:998](../../src/services/grammarBook.ts)) chuyển chúng thành nhóm luyện lúc nạp sách. Đây không phải lỗi.

### 22. Từ điển Việt–Anh: "nó" chỉ trỏ tới "IT" (P2, S, ✅)

- **Vấn đề:** `public/dict/vi-index.json` ghi `"nó" → [["IT","pron","nó, điều đó","B1"]]`. Đại từ "it" và viết tắt "IT" bị trùng khi dựng chỉ mục.
- **Hướng sửa:** khi dựng `vi-index`, so khớp có phân biệt hoa thường cho các từ viết tắt (hoặc ưu tiên bản chữ thường). Sau đó dựng lại file và rà các trường hợp tương tự (`US`/`us`, `AM`/`am`…).

### 23. Onboarding không hỏi mục tiêu nói (P2, S, ✅)

- **Vấn đề:**
  - Mục tiêu nói bị cố định là `"work"` ([OnboardingFlow.tsx:142, 199](../../src/components/OnboardingFlow.tsx)), trong khi lộ trình hỗ trợ Đi làm, Du lịch, Đời sống, Kết bạn.
  - Chú thích của component còn mô tả 4 bước, trong khi thực tế chỉ có 3 màn hình.
- **Hướng sửa:** thêm lại câu hỏi mục tiêu (1 màn hình chọn 4 lựa chọn), hoặc cho đổi mục tiêu ngay trên thẻ lộ trình. Sửa chú thích cho đúng.

---

## P3: Nâng cấp tính năng

### 24. Nhận giọng nói cho bản desktop (P3, L, ✅)

- **Hiện trạng:** `features.speechRecognition()` chỉ đúng khi có `AndroidASR` hoặc đang ở trình duyệt ([platform.ts](../../src/lib/platform.ts)). Trên Windows và macOS, người học chỉ có thể tự chấm hoặc gõ, nên Mẫu câu, Hội thoại, Phát âm và Shadowing kém hơn hẳn so với Android.
- **Hướng làm:** chạy Vosk (cùng mô hình small-en-us mà Android dùng) hoặc whisper.cpp phía Rust. Đưa ra lệnh `asr_start` / `asr_stop` với cùng giao diện với `AndroidASR`, để `pronunciationCheck.ts` không phải sửa.

### 25. AI cho bản web (P3, L, ✅)

- **Hiện trạng:** `features.ai()` là `false` trên web. Viết (sửa bài), tạo hội thoại và viết câu tự do đều không có.
- **Hướng làm:**
  - Viết một Supabase Edge Function làm trung gian gọi Gemini. Chỉ người đã đăng nhập được gọi, có giới hạn theo `auth.uid()`, và key nằm ở server.
  - Dùng lại prompt và validator hiện có (`validateSituation`, phần chấm câu).

### 26. Đưa Viết, Shadowing, Sổ lỗi vào "Hôm nay" (P3, M, ✅)

- **Hiện trạng:** `buildTodayTasks` không có Viết, Shadowing hay ôn Sổ lỗi. Người học chỉ gặp các phần này nếu tự mở tab.
- **Hướng làm:**
  - Thêm loại việc `mistakes` khi Sổ lỗi có câu đến hạn.
  - Thêm `writing` và `shadowing` làm việc "thêm", xoay vòng theo ngày giống `dailyQuests` (ưu tiên kỹ năng đang bị bỏ quên).
- **Nếu làm #38:** không cần mục này. Viết và Shadowing thành các bước của bài học giao tiếp, còn Sổ lỗi vào phiên "Ôn" chung (#41).

### 27. Lưu tiến độ Shadowing theo từng bài (P3, M, 🔍)

- **Hiện trạng (từ rà soát):** Shadowing chỉ cộng `creditPractice("shadowing")`, không lưu bài nào đã làm, câu nào sai hay điểm chính tả.
- **Hướng làm:** lưu `{lessonId: {lastAt, segmentsDone, dictationScore}}`, thêm khóa này vào danh sách đồng bộ kv, rồi hiện dấu "đã học" và gợi ý bài tiếp theo.

### 28. Quyết định số phận tính năng AI đang tắt (P3, M, ✅)

- **Hiện trạng:**
  - `AI_VOCAB_ENABLED = false` và `AI_GRAMMAR_ENABLED = false` ([features.ts:10-11](../../src/services/features.ts)).
  - Vì thế `CaptureTab`, `pipeline.ts`, `autoReplenish.ts` và lệnh Rust `generate_grammar_exercises_ai` / `enrich_word_with_gemini` không chạy, nhưng vẫn được build và bảo trì.
- **Hướng làm:** chọn một trong hai:
  1. Bật lại, sau khi kiểm tra lại với bộ Oxford, ví dụ chỉ để làm giàu nghĩa và ví dụ cho từ ngoài Oxford (liên quan #1).
  2. Xoá hẳn để giảm kích thước bundle và bớt code phải bảo trì.

### 29. Dùng hoặc xoá 3 thẻ không được gắn vào màn hình nào (P3, S, ✅)

- **Hiện trạng:** không file nào import `TodayRoadmapCard`, `FocusStartCard` hay `WeeklySummaryCard`. Các mốc "Nhớ lâu" 100/250/500/1000 (`milestoneToCelebrate`) và thẻ tổng kết tuần vì thế không bao giờ hiện, dù đã có code và test.
- **Hướng làm:** mốc "Nhớ lâu" và tổng kết tuần là động lực tốt, nên gắn vào thẻ tổng kết ngày (`DayCloseCard`). Phần nào không dùng thì xoá, gồm cả `focusPitch.ts` và các helper trong `todayPlan.ts:286-347`.

---

## P3: Chất lượng code, test, CI

### 30. Dọn code chết và chú thích sai (P3, S, ✅)

- **Code chết:**
  - `generateGrammarExercisesWithGemini`, `parseGrammarExercises` (`ai.ts`)
  - `getTodaySuggestedLesson` (`grammarPath.ts`), `CATEGORY_LESSON` (`mistakes.ts`)
  - `buildPlacementQuestions`, `placementLevel` (chỉ test dùng)
  - Bước ngữ pháp rỗng trong `autoReplenish.ts`, `syncProficiencyWithReminderSettings` (hàm rỗng)
  - `openReviewIfFromReminder` (chỉ ghi dấu, không mở gì)
- **Chú thích sai:**
  - Đầu `grammarBook.ts` nói sách "không có trong bundle", nhưng sách được nạp từ `grammarCatalog.json` đóng gói sẵn.
  - `features.aiCli` nhắc đến "Claude CLI", nhưng Rust chỉ tìm `agy` và `gemini`.
- **Khóa ngày:** vài chỗ (đồng bộ nguồn nội dung, `STANDUP_PER_DAY`) tạo khóa ngày `Y-M-D` không có số 0 đứng trước. Nên dùng `getLocalDateString` ở mọi nơi.
- **Tên gây nhầm:** `FocusReviewModal` thực ra là popup ôn nhanh, không phải phiên tập trung. Nên đổi tên thành `ReviewPopup`.
- **Tài liệu cũ:** `docs/roadmap-platforms.md` vẫn ghi bản web không lưu được dữ liệu.

### 31. Test giao diện và test end-to-end (P3, L, ✅)

- **Hiện trạng:** khoảng 1.000 test Vitest chạy trong môi trường node, rất tốt cho service và đồng bộ. Nhưng chưa có test component (không có jsdom), không có test end-to-end, không có test Kotlin. Các lỗi #1, #11, #14 lẽ ra đã được test giao diện bắt được.
- **Hướng làm:**
  - Thêm `@testing-library/react` + jsdom cho các component chính: `FlashcardReview`, `TodayTab`, `VocabSetupScreen`, `OnboardingFlow`.
  - Thêm Playwright cho bản web với 3 luồng: onboarding → phiên ôn đầu tiên; thêm từ từ Từ điển → mở lại app (chặn lỗi #1 quay lại); đăng nhập → đồng bộ.

### 32. CI: thêm lint, build Android và desktop (P3, M, ✅)

- **Hiện trạng:** `.github/workflows/ci.yml` chỉ chạy `tsc`, vitest, `vite build` và `cargo test`. Không có lint. Build Android và desktop chỉ chạy bằng tay trên máy cá nhân.
- **Hướng làm:**
  - Thêm ESLint (`react-hooks/exhaustive-deps`, `no-unused-vars`) và `cargo clippy`.
  - Thêm job build APK debug và job `tauri build` (không ký) để bắt lỗi build sớm.
  - Về sau, chuyển dần `release.mjs` sang GitHub Actions.

---

## Thứ tự đề xuất

1. **#1** trước tiên: đây là lỗi duy nhất làm người dùng mất dữ liệu, và sửa nhanh (cờ một lần + nút "Để sau" + 1 test). Cột `origin` thêm vào khi sửa #1 dùng lại được cho #35.
2. **#2** ngay sau: kiểm tra release "latest" trên GitHub. Nếu đang thiếu `latest.json` thì mọi máy desktop đang bị kẹt ở bản cũ.
3. **#33–#37** (giai đoạn 1 của phần đồng nhất việc học): sửa ngay cảm giác "ôn mà gặp từ chưa học", và đưa IPA vào việc học hằng ngày. Nên làm cùng một đợt và phát hành chung. #33 và #34 làm trước, vì đó là điều người học thấy rõ nhất.
4. **#3 + #4** cùng một đợt: cả hai đều về công bằng bảng xếp hạng. Một migration Supabase và một helper giới hạn XP.
5. **#6, #8, #9**: mỗi mục vài dòng, giảm rủi ro bảo mật rõ rệt.
6. **#11–#17**: sửa logic học, nên làm cùng một đợt rồi phát hành chung với ghi chú "học hiệu quả hơn". **#10** để lại làm cùng #38.
7. Nội dung (**#20–#23**) có thể làm song song, vì chủ yếu là chạy script và nhập dữ liệu.
8. **#38–#42** (giai đoạn 2): viết tài liệu thiết kế riêng sau khi giai đoạn 1 đã chạy ổn và có phản hồi của người học. Thứ tự gợi ý: #38 → #39 → #41 → #40 → #42.
9. Nâng cấp lớn (**#24, #25**) và hạ tầng test (**#31, #32**) nên lập kế hoạch riêng.
