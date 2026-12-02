# Kế hoạch: MyEnglish đưa người mất gốc đến giao tiếp được, nhanh nhất có thể

Tài liệu giao việc cho AI lập trình (Claude Code, Codex…). Viết ngày 2026-12-02. Thay cho bản kế hoạch giao diện trước đó; các việc giao diện của bản cũ đã làm xong và được commit.

Căn cứ để viết:
- Chạy app trên iOS Simulator (iPhone 17 Pro Max), tài khoản mới.
- Đọc code trong `src/`. Các con số về thời gian bên dưới tính bằng đúng công thức `estimateDays` trong code.
- Nguyên tắc UI/UX lấy từ skill **ui-ux-pro-max** (`~/.agents/skills/ui-ux-pro-max`).

Số dòng ghi "~" là vị trí lúc viết, có thể đã lệch. Luôn tìm theo chuỗi hoặc tên được trích.

---

## 0. Mục tiêu sản phẩm

**Người dùng:** người Việt mất gốc (A0–A1), phần lớn là người đi làm, học bằng điện thoại.

**"Giao tiếp được" nghĩa là gì (để đo được):**
- Sau **12 tuần**, học khoảng **30 phút mỗi ngày**, người học **tự nói bằng giọng** trọn vẹn được **24 hội thoại sinh tồn của cấp A1**: chào hỏi, giới thiệu bản thân, gia đình, gọi món, mua sắm, hỏi đường, giờ giấc, công việc, nhờ giúp, khi không hiểu thì hỏi lại…
- Nghe hiểu được câu hỏi ở tốc độ chậm đến vừa.
- Phát âm đủ để người nghe hiểu.
- Tương đương kỹ năng nói A1+ trong các tình huống quen thuộc. **Không hứa "lưu loát".**

**Thực tế về thời gian:**
- Theo ước tính phổ biến của Cambridge, đạt A2 toàn diện cần khoảng 180–200 giờ học có hướng dẫn.
- Học 10 phút mỗi ngày thì phải mất nhiều năm.
- Vì vậy "nhanh nhất" phải đạt bằng hai cách: **thu hẹp phạm vi** vào giao tiếp sinh tồn, và **dành phần lớn thời gian cho nghe và nói thật**. Không thể đạt bằng cách dạy dàn trải mọi thứ.

**Chỉ số theo dõi (lưu trên máy, xem mục 3 giai đoạn D):**
1. Số ngày từ lúc cài app đến hội thoại đầu tiên nói bằng giọng. Mục tiêu: ngay ngày 1.
2. Số tình huống đã nói trọn vẹn. Mục tiêu: 24 sau 12 tuần.
3. Số phút thực sự nói mỗi ngày.
4. Tỉ lệ quay lại sau 1 ngày, 7 ngày, 30 ngày.

## 1. Đánh giá hiện trạng theo mục tiêu

### Những phần đã có, cần giữ và dựa vào
- **Lộ trình nói theo mẫu câu.** Cấp A1 có 24 chủ đề sinh tồn, 90 mẫu câu (`src/data/patterns/a1.json`). Chủ đề nào cũng có hội thoại đi kèm (`STAGE_CONVERSATION` trong `src/services/roadmap/stages.ts`). Chặng "Chào hỏi" luôn đứng đầu. **Đây chính là lõi giao tiếp.**
  - Mỗi mẫu câu đã có sẵn: `frame_en`/`frame_vi`, các chỗ trống kèm IPA, `note_vi` (ghi chú ngữ pháp ngắn), và `asks` (những câu hỏi khiến người ta dùng mẫu này để trả lời).
- **250 hội thoại tình huống** (`src/components/talk/`). Có các cách trả lời Chọn câu / Ghép từ / Gõ / Nói, có giọng đối phương đọc chậm (`talk.slowPartner`), có chế độ rảnh tay, và tự ôn lại những câu nói hỏng (`talkReview`).
- **Lịch ôn FSRS**, phần **phát âm** nhắm vào lỗi của người Việt (âm cuối, trọng âm, nối âm), thẻ **"Tôi có thể…"** (`src/components/CanSpeakCard.tsx`).
- **Đoán nghĩa trước, không phạt khi sai.** Cách này hợp với người mất gốc, vốn hay sợ sai.

### Những điểm đang chặn mục tiêu (xếp theo mức ảnh hưởng)

**N1. Nhịp lộ trình bị khóa cứng, học nhiều cũng không nhanh hơn**
- `PATTERNS_A_DAY = 2` (`src/services/roadmap/plan.ts` ~32): mỗi ngày chỉ được học 2 mẫu câu, mỗi mẫu tối thiểu 3 ngày.
- Test `roadmap.test.ts` ("works on two patterns a day…") khẳng định: dù còn 25 phút, đã học 2 mẫu trong ngày thì lộ trình không giao thêm việc gì.
- Hệ quả, với **A1 có khoảng 16.7 giờ nội dung luyện nói**:

  | Gói mỗi ngày | Phút nói mỗi ngày (50%) | Thời gian xong A1 |
  |---|---|---|
  | 5 phút | 2 phút | ~501 ngày (16.7 tháng) |
  | 10 phút | 5 phút | ~201 ngày (6.7 tháng) |
  | 15 phút | 8 phút | ~165 ngày (5.5 tháng) |
  | 30 phút | 21 phút | **vẫn ~165 ngày**, vì bị nhịp khóa |

**N2. Thời gian mỗi ngày quá ít và bị chia nhỏ**
- `DAILY_PLANS` (`src/services/onboarding.ts` ~28) chỉ có các gói 5 / 10 / 15 phút.
- `allocateDailyBudget` (`src/components/dashboard/todayPlan.ts` ~106) chỉ dành 50% cho nói.
- Phần còn lại chia cho từ đơn theo danh sách Oxford, ngữ pháp (394 bài), phát âm và luyện phản xạ.

**N3. Có thể đi hết phần "nói" mà không cần nói**
- Hội thoại mặc định trả lời bằng Ghép từ (`useState<Method>("tiles")` trong `Conversation.tsx` ~229). "Nói" chỉ là 1 trong 4 lựa chọn.
- iOS không có micro.
- Android chỉ nhận dạng giọng theo danh sách câu cho sẵn (`AsrBridge.kt`).

**N4. Từ vựng tách rời giao tiếp**
- Việc "Học từ mới" lấy từ đơn theo thứ tự danh sách Oxford (hello, name, good…).
- Từ thuộc chặng nói hiện tại chỉ được nhắc khéo ("Có 4 từ bạn đang học trong bài này"), không được học trước.

**N5. Thứ tự phát âm chưa ưu tiên "người nghe hiểu được"**
- Người mất gốc gặp âm /θ/ ngay ngày đầu (`pickDailyBeginnerSound` trong `src/services/pronunciation.ts` ~193).
- Theo Lingua Franca Core (Jenkins), /θ/ và /ð/ không thuộc nhóm cốt lõi quyết định người nghe có hiểu hay không. Với người Việt, âm cuối, cụm phụ âm, độ dài nguyên âm và trọng âm quan trọng hơn.
- App đã có bài "Bật âm cuối" nhưng không được ưu tiên.

**N6. Luyện nghe hiểu còn ít**
- Người mất gốc giao tiếp hỏng thường vì không hiểu người kia nói gì.
- Trong hội thoại, câu của đối phương hiện chữ và bản dịch ngay từ đầu, nên người học đọc thay vì nghe.
- Chưa có vòng "nghe trước, chưa xem chữ".

**N7. Chưa có hội thoại tự do**
- AI (Gemini, người dùng phải tự nhập key, xem `src-tauri/src/ai_api.rs`) chỉ dùng để chấm câu tự viết, gợi ý mẹo nhớ và đánh giá trình độ.
- Chưa có chế độ nhập vai mở.

**N8. Người mới gần như không gặp trò chơi**
- 11 dạng bài từ vựng, nhưng `selectExerciseType` (`src/services/smartReview.ts` ~1556) chỉ đưa cho từ mới: thẻ lật, trắc nghiệm và xếp chữ.
- Trò phản xạ bị khóa cho đến khi học đủ 30 từ (`MIN_REFLEX_STUDIED_WORDS`), vậy mà màn Hôm nay vẫn mời người mới vào chơi.
- Thanh combo bị ẩn ở chế độ đơn giản.

**N9. Ngày đầu chưa có "chiến thắng"**
- Với nhịp hiện tại, phải khoảng 7 ngày người học mới tới được hội thoại của chặng đầu tiên.

---

## 2. Hướng giải: "Lộ trình Giao tiếp cấp tốc" (12 tuần)

Đây là **một lộ trình (track) mới**, chạy song song với lộ trình đầy đủ hiện có:
- Mặc định cho người mới có trình độ A0/A1 khi họ chọn mục tiêu "giao tiếp".
- Người dùng hiện tại vẫn giữ nguyên lộ trình đầy đủ (gọi là "Học toàn diện") và chỉ được mời chuyển sang, không bị đổi tự động.

**Nhịp học:**
- 2 chặng mỗi tuần, 24 chặng A1 trong 12 tuần.
- Cuối mỗi tuần có một bài kiểm tra mốc: nói trọn 2 hội thoại của tuần, không xem gợi ý.
- 12 tuần × 30 phút mỗi ngày ≈ 42 giờ.

**Một buổi học khoảng 30 phút (gói 20 phút thì rút gọn theo tỉ lệ):**

| Bước | Thời gian | Nội dung |
|---|---|---|
| 1. Nghe trước | 2′ | Nghe hội thoại của chặng, chưa hiện chữ. Trả lời 1 câu hỏi về ý chính |
| 2. Học mẫu câu | 6′ | 2–4 mẫu câu: nghe, nhắc lại thành tiếng, thay từ vào chỗ trống |
| 3. Hỏi – đáp phản xạ | 5′ | Nghe câu hỏi (dùng dữ liệu `asks`), trả lời bằng giọng |
| 4. Nhập vai | 6′ | Hội thoại của chặng, mặc định trả lời bằng giọng |
| 5. Ôn câu | 6′ | Ôn theo lịch các **câu / cụm** của những chặng trước, không chỉ từ đơn |
| 6. Một điểm phát âm | 3′ | Theo thứ tự ưu tiên người nghe hiểu được (việc A7) |

**Phần nào vào màn Hôm nay:**
- Ngữ pháp: chỉ dùng `note_vi` của mẫu câu và mục "Ngữ pháp cho nói" của chặng.
- Thư viện 394 bài ngữ pháp và bộ từ Oxford vẫn nằm trong tab của chúng, nhưng **không** đưa vào màn Hôm nay ở lộ trình cấp tốc.

---

## 3. Các việc cần làm

Làm theo thứ tự A → B → C → D. **Việc nào ghi "cần duyệt" thì phải hỏi người dùng trước khi làm.**

Sau mỗi việc:
- Chạy `npm run check` và `npm test`.
- Cập nhật hoặc thêm test cho phần logic vừa đổi.

### Giai đoạn A: mở khóa tốc độ (ít công, tác động lớn)

#### A1. Thêm lộ trình "cấp tốc"
- Thêm `learningTrack: "fast" | "full"` vào hồ sơ người học (`src/services/learnerProfile.ts`), kèm hàm đọc / ghi và sự kiện báo thay đổi, theo mẫu `isSimpleMode` / `setSimpleMode`.
- Trong onboarding (`src/components/OnboardingFlow.tsx`), ở bước "Bạn học tiếng Anh để làm gì?", thêm lựa chọn: **"Giao tiếp được nhanh nhất (12 tuần)"** hoặc **"Học toàn diện"**.
  - Mặc định chọn `fast` khi trình độ là A0/A1.
- Thêm công tắc trong Cài đặt.
- Người dùng cũ: mặc định `full`. Hiện một thẻ mời chuyển sang (có thể tắt), không tự đổi.

**Đạt khi:** người mới chọn A0/A1 thì tự vào lộ trình `fast`, và dữ liệu của người dùng cũ không thay đổi.

#### A2. Nhịp lộ trình nói theo số phút học
**File:** `src/services/roadmap/plan.ts` (`PATTERNS_A_DAY`, `buildDayPlan`), `src/services/roadmap/stages.ts` (`estimateDays`).

**Cần làm:**
- Đổi số mẫu câu học mỗi ngày từ hằng số thành hàm theo phút nói trong ngày:

  | Phút nói mỗi ngày | Số mẫu câu mỗi ngày |
  |---|---|
  | dưới 10 phút | 2 |
  | 10–19 phút | 3 |
  | từ 20 phút | 4 |

- **Giữ nguyên** khoảng cách lặp lại của từng mẫu câu (mỗi bước sang ngày hôm sau). Chỉ tăng số mẫu chạy song song.
- `estimateDays` dùng cùng hàm này.
- Sửa các test đang khẳng định "two patterns a day" để phản ánh quy tắc mới, và giữ lại một test cho trường hợp dưới 10 phút.

**Đạt khi:** với lộ trình `fast`, gói 30 phút, `estimateDays` của 24 chặng A1 cho ra **≤ 90 ngày**. Viết test cho điều này.

#### A3. Gói thời gian và tỉ lệ cho phần nói
- Thêm gói 20 và 30 phút vào `DAILY_PLANS`. Kiểu `DailyMinutes` và màn onboarding chọn số phút phải hiện được các gói mới.
- Trong `allocateDailyBudget`, khi lộ trình là `fast` thì phần nói (bao gồm nghe, nói, ôn câu) chiếm ≥75%.
- Gói mặc định của `fast` là 20 phút. Trên màn chọn, ghi rõ: "30 phút/ngày → xong 24 tình huống trong ~12 tuần".

#### A4. Màn Hôm nay khi ở lộ trình cấp tốc
**File:** `src/components/dashboard/todayPlan.ts` (`buildTodayTasks`), `src/components/dashboard/TodayTab.tsx`, `src/components/dashboard/TodayChecklist.tsx`.

**Cần làm:**
- Thứ tự việc: Lộ trình nói (theo các bước ở mục 2) → Ôn câu → Phát âm.
- "Học từ mới" lấy từ `wordContexts` của chặng hiện tại và chặng kế tiếp (`Stage.wordContexts` trong `stages.ts`). Từ này phải đi kèm câu mẫu, không lấy theo thứ tự danh sách Oxford.
- Ẩn khỏi màn Hôm nay: bài ngữ pháp mới, luyện phản xạ khi chưa đủ điều kiện, các mốc thời gian tính bằng tháng.
- Thay dòng thời gian dự kiến bằng: **"Tuần 3/12 · 6/24 tình huống"**.

**Đạt khi:** tài khoản `fast` mới mở màn Hôm nay chỉ thấy các việc phục vụ nghe và nói.

#### A5. Thắng ngay trong ngày đầu tiên
- Buổi học đầu tiên của lộ trình `fast`, gói gọn trong ≤15 phút:
  - Học 3 mẫu câu của chặng "greetings-introductions" ("My name is ___", quê quán, nghề nghiệp).
  - Rồi làm **ngay** một bản rút gọn của hội thoại `introduce-yourself`.
- Khi xong: hiện màn chúc mừng "Bạn vừa tự giới thiệu bằng tiếng Anh!", dùng minh họa có sẵn trong `src/components/ui/illustrations/`, gọi `triggerConfetti` một lần, và ghi mục "Tôi có thể giới thiệu bản thân" vào `CanSpeakCard`.

**Đạt khi:** một người dùng mới, từ lúc mở app lần đầu đến khi nói xong phần tự giới thiệu, mất ≤15 phút.

#### A6. Mặc định trả lời bằng giọng
**File:** `src/components/talk/Conversation.tsx` (~229 `method`, ~521 `methods`), `src/components/patterns/PatternRunner.tsx`.

**Cần làm:**
- Khi `canSpeak` đúng: chọn `"say"` làm mặc định. Ghép từ và Chọn câu chuyển thành phương án "Cần gợi ý".
- Khi không có micro (iOS, desktop): thêm cách trả lời **"Tự nói"**:
  1. Ẩn đáp án.
  2. Người học nói thành tiếng.
  3. Bấm "Đã nói".
  4. App hiện đáp án và đọc mẫu.
  5. Người học tự chấm: Đúng / Gần đúng / Chưa.

  Ghi kết quả vào lịch ôn như các cách trả lời khác.
- Vẫn giữ nút "Không nói to được lúc này" (đã có) cho người đang ở nơi công cộng.

#### A7. Thứ tự phát âm ưu tiên "người nghe hiểu được"
**File:** `pickDailyBeginnerSound` (`src/services/pronunciation.ts` ~193) và dữ liệu thứ tự bài trong phần phát âm.

**Cần làm (khi lộ trình là `fast`), theo thứ tự ưu tiên:**
1. Âm cuối (/t/, /d/, /k/, /s/, /z/)
2. Trọng âm từ
3. Cụm phụ âm đầu từ
4. Nguyên âm dài / ngắn
5. Nối âm
6. Các cặp dễ nhầm (/l/–/r/…)
7. /θ/, /ð/ để cuối

Mỗi ngày dạy 1 điểm và gắn với từ của chặng đang học.

### Giai đoạn B: nghe thật, nói thật

#### B1. Vòng "nghe trước" trong mỗi chặng và hội thoại
- Trước tiên, kiểm tra trong "Tùy chọn" của hội thoại xem đã có chế độ ẩn chữ / ẩn bản dịch chưa. Nếu có thì dùng lại, không làm thêm.
- Lộ trình `fast`, lần đầu vào một hội thoại:
  1. Câu của đối phương chỉ phát âm thanh.
  2. Chữ tiếng Anh hiện sau khi người học trả lời hoặc bấm "Xem chữ".
  3. Bản dịch tiếng Việt hiện sau đó nữa.
- Mỗi câu có nút nghe chậm (dùng lại `PARTNER_SLOW`).

#### B2. Ôn câu theo lịch (sentence SRS)
- Cho câu mẫu đã điền đủ và các câu của hội thoại cùng chạy trong một lịch ôn chung, dạng: **nghe tiếng Anh → nói lại**, hoặc **thấy tiếng Việt → nói tiếng Anh**.
- Trước khi làm, đọc `src/services/patterns/` và `talkReview` để tận dụng trạng thái ôn đã có. Không tạo lịch thứ hai cho cùng một câu.
- Trong lộ trình `fast`, việc "Ôn câu" thay cho "Ôn từ" ở màn Hôm nay. Từ đơn vẫn được ôn nhưng chỉ là phần phụ.

#### B3. Thu âm rồi nghe lại để tự so sánh (cần duyệt)
- Trước tiên, kiểm tra khả thi: `getUserMedia` + `MediaRecorder` trong WKWebView của Tauri iOS. Cần khai báo `NSMicrophoneUsageDescription` và xử lý quyền.
- Nếu khả thi: sau khi người học nói, cho nghe lại giọng mình rồi nghe giọng mẫu.
- Android đã có `playRecording()`.

#### B4. Chấm giọng trên iOS (cần duyệt, có code native)
- Viết cầu nối Swift dùng `SFSpeechRecognizer`, có cùng giao diện với `AsrBridge` trong `src/services/pronunciationCheck.ts`, rồi đăng ký trong hàm `bridge()`.

#### B5. Nhập vai tự do với AI (cần duyệt, tốn chi phí API)
- Chỉ bật khi người dùng đã có key Gemini.
- Phạm vi nhập vai giới hạn trong chủ đề của chặng. AI nói câu ngắn ở trình độ A1, sửa lỗi nhẹ nhàng sau mỗi lượt.
- Không bật mặc định. Không gửi dữ liệu cá nhân trong prompt.

### Giai đoạn C: trò chơi phục vụ nghe và nói

#### C1. Trộn dạng bài từ sớm
- Trong `selectExerciseType`: với từ còn non (vừa học), xoay vòng giữa trắc nghiệm Anh → Việt, `listening` (Nghe và chọn nghĩa) và `letter_tiles` (Xếp chữ). Đây đều là mức nhận biết, nên vẫn đúng nguyên tắc sư phạm.
- Mỗi nhóm 5 từ mới kết thúc bằng một lượt `meaning_match` (nối 5 từ với 5 nghĩa).
- Không đưa dạng gõ hoặc điền từ lên sớm hơn hiện tại.
- Cập nhật test của `selectExerciseType`.

#### C2. Trò phản xạ
- Hạ `MIN_REFLEX_STUDIED_WORDS` từ 30 xuống 10, hoặc làm bản mini 5 câu dùng các từ / câu vừa học hôm nay.
- Khi chưa đủ điều kiện:
  - Không mời chơi ở màn Hôm nay.
  - Hiện thành mục tiêu: "Còn 6 từ nữa để mở Thử thách phản xạ".

#### C3. Combo nhẹ
- Bật lại thanh combo ở chế độ đơn giản, chỉ khen (ví dụ "5 câu đúng liền!"), không phạt khi sai.
- File: `src/components/review/ReviewTopBar.tsx`.

#### C4. Trò mới dùng dữ liệu câu đã có
- **Hỏi – đáp:** nghe một câu trong `asks`, chọn hoặc nói câu trả lời đúng theo mẫu câu.
- **Xếp hội thoại:** nghe rồi sắp lại thứ tự các câu của một hội thoại ngắn.
- **Nói nhanh:** có đồng hồ đếm ngược, nói câu theo gợi ý tiếng Việt. Không có micro thì dùng cách "Tự nói" ở việc A6.

Mỗi trò là một vòng ngắn (≤2 phút), dùng chung khung phiên học, có phản hồi đúng/sai và tôn trọng chế độ giảm chuyển động.

### Giai đoạn D: đo lường và động lực

#### D1. Mốc "Tôi có thể…"
- Mỗi chặng xong thì thêm một câu "Tôi có thể…" vào `CanSpeakCard` và hiện lên màn Hôm nay trong ngày hôm đó.
- Cuối tuần có hội thoại "trùm": trộn 2 tình huống của tuần.

#### D2. Tiến độ trung thực
- Ở lộ trình `fast`, chỉ hiện dạng "Tuần x/12 · y/24 tình huống". Không hiện mốc tính bằng tháng.

#### D3. Chỉ số học trên máy
- Lưu cục bộ các chỉ số ở mục 0: ngày có hội thoại nói đầu tiên, số phút nói mỗi ngày, số chặng xong mỗi tuần.
- Hiện trong tab Tôi > Tiến độ.
- **Không** gửi lên Supabase hay máy chủ nào khi chưa được duyệt.

---

## 4. Quy tắc giao diện (giữ từ đợt trước, đã có trong code)
- Chỉ dùng token màu: `skill.vocab` / `skill.speak` / `skill.grammar` / `skill.sound`, `streak`, `success`. Không viết hex trong component.
- Icon dùng `lucide-react`. Không dùng emoji làm icon trong nút, tab, chip. Icon trang trí phải có `aria-hidden="true"`.
- Độ tương phản chữ ≥4.5:1 ở cả giao diện sáng và tối. Vùng chạm ≥44pt.
- Mỗi màn chỉ có một nút chính. Màn trống phải có lời nhắn và một hành động. Nhãn trong chip không được xuống dòng.
- Mỗi màn tối đa 1–2 chuyển động. Mọi animation mới phải có nhánh `prefers-reduced-motion`.
- Toàn bộ chữ hiển thị bằng tiếng Việt. Thuật ngữ chuyên môn dùng `src/components/Jargon.tsx`. Chế độ đơn giản (`useSimpleMode`) vẫn phải chạy đúng.
- Khi phân vân, tra skill, mỗi truy vấn một ý:
  ```bash
  S=~/.agents/skills/ui-ux-pro-max/scripts/search.py
  python3 $S "empty state first use" --domain ux -n 3
  python3 $S "success feedback confirmation" --domain ux -n 3
  python3 $S "reduced motion animation" --domain ux -n 2
  ```

## 5. Không được làm
- Không xóa hay làm hỏng lộ trình "Học toàn diện". Không tự đổi lộ trình của người dùng cũ.
- Không đổi thuật toán FSRS hay khoảng cách lặp của từng mẫu câu. Chỉ được đổi số mẫu câu chạy song song.
- Mọi thay đổi dữ liệu chỉ được **thêm** (thêm khóa hoặc trường mới). Không đổi tên, không xóa các khóa localStorage hay bảng đang có.
- Không thêm phụ thuộc native, plugin Tauri mới hay API trả phí khi chưa được duyệt (B3, B4, B5).
- Không gửi dữ liệu mới ra ngoài máy khi chưa được duyệt.
- Không dùng AI để tự sửa nội dung câu mẫu hay hội thoại.
- Câu chữ trong app không hứa "lưu loát" hay "thành thạo". Chỉ nói "giao tiếp được trong tình huống quen thuộc".
- Không làm vỡ giao diện máy tính (Sidebar) và bản web.

## 6. Kiểm tra trước khi bàn giao
1. `npm run check` và `npm test` đều qua. Có test cho: nhịp mới (A2), gói thời gian (A3), danh sách việc ở màn Hôm nay khi lộ trình là `fast` (A4), cách chọn dạng bài (C1).
2. Chạy lại `estimateDays` cho 24 chặng A1 ở các gói 10 / 20 / 30 phút và ghi kết quả vào phần mô tả thay đổi.
3. Trên iOS Simulator, đi trọn ngày đầu của một tài khoản A0 mới. Phải nói xong phần tự giới thiệu trong ≤15 phút. Chụp màn hình từng bước.
4. Mở lại bằng tài khoản cũ (lộ trình `full`): mọi thứ như trước, chỉ có thêm thẻ mời chuyển sang lộ trình cấp tốc.
5. Kiểm tra giao diện sáng và tối, màn 375pt, và bật Reduce Motion.
