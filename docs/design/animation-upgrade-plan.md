# Kế hoạch: nâng cấp animation cho các thao tác trong MyEnglish

> Phạm vi: chuyển động phản hồi thao tác (bấm, chọn, đúng/sai), chuyển cảnh, tiến độ và phần thưởng.
> Không đổi luồng học, dữ liệu hay thuật toán. Ưu tiên luồng **nói** (lộ trình cấp tốc), vì đây là nơi người học dành ≥75% thời gian nhưng gần như chưa có chuyển động.

---

## 0. Mục tiêu

Mỗi animation phải làm được ít nhất một trong ba việc, nếu không thì không thêm:

1. **Xác nhận thao tác**: người học biết app đã nhận cú chạm, câu trả lời đúng hay sai.
2. **Dẫn mắt**: cái gì vừa xuất hiện, vừa di chuyển tới đâu (ô từ vào ô đáp án, tin nhắn mới).
3. **Thưởng đúng lúc**: xong chặng, xong ngày, mở rương. Hiếm và rõ ràng, không rải khắp nơi.

App phải **cảm thấy nhanh hơn**, không chậm hơn. Không có animation nào được bắt người học chờ.

---

## 1. Hiện trạng (đo trong code ngày 2026-12-02)

### Đã có, giữ và dùng lại
- `tailwindcss-animate` (`animate-in`, `fade-in`, `slide-in-from-*`, `zoom-in-*`, `animate-out`…): khoảng 70 chỗ dùng.
- Keyframes riêng trong `src/index.css`:
  - Phản hồi: `animate-shake` (sai), `animate-feedback-ok` (đúng), `animate-xp-float` (+XP).
  - Vào cảnh: `nudge-enter`, `popup-backdrop-enter`, `popup-card-enter`, `tab-enter` (chỉ opacity, 0.12s), `sheet-enter`, `bar-enter`, `flip-reveal`.
- Nhấn nút toàn cục: `scale(0.98)` khi `:active` (cuối `src/index.css`).
- `ProgressBar` (`src/components/ui/kit.tsx`) chuyển `width` mượt; `Collapse` (`src/components/ui/Collapse.tsx`) mở/đóng mượt.
- Confetti canvas không phụ thuộc thư viện (`src/utils/confetti.ts`), 5 chỗ gọi, đã tắt khi Reduce Motion.
- Âm thanh: `correct`, `wrong`, `combo`, `complete`, `tick`, `tierUp`, `timeOut` (`src/services/sound.ts`).
- Reduce Motion đã được chặn cho hầu hết class trên.

### Còn thiếu (xếp theo mức ảnh hưởng)
1. **Luồng nói không có phản hồi chuyển động.** `src/components/talk/`, `patterns/`, `roadmap/` dùng `animate-in` / `animate-shake` / `animate-feedback-ok` **0 lần**. Hội thoại, Ôn câu, các bước Mẫu câu, Hỏi – đáp, Nói nhanh chỉ đổi màu khi đúng/sai. Trong khi đó các bài ôn từ (`exercises/`) đã có 16 chỗ.
2. **Ô từ "nhảy" tức thì** giữa ngân hàng và ô đáp án (`WordTileBoard`, bài Sắp xếp câu, Ngữ pháp, Xếp hội thoại). Bố cục đã đứng yên, nhưng mắt không theo được từ vừa đi đâu.
3. **Tin nhắn hội thoại hiện ra đột ngột.** Đã có `TypingDots`, nhưng bong bóng thay vào không có chuyển tiếp.
4. **Không có animation thoát.** Toast, modal, bottom sheet, banner có hiệu ứng vào nhưng biến mất tức thì.
5. **Chuyển bước trong phiên học** (thẻ ôn, bước mẫu câu, câu trong trò chơi, màn của `DaySession`) thay nội dung ngay, không có cảm giác "sang câu mới".
6. **Số không chạy:** XP, streak, "x/y việc", "Tuần x/12 · y/24 tình huống" đổi ngay.
7. **Checklist Hôm nay** chuyển sang "xong" mà không có khoảnh khắc ghi nhận.
8. **Mic đang nghe** chỉ có `animate-pulse`. `useMic` không đo âm lượng, nên người học không thấy app "đang nghe mình".
9. **Thời lượng và easing rải rác:** `duration-150/200/300` và `cubic-bezier(0.22, 1, 0.36, 1)` lặp tay ở nhiều chỗ, không có token chung.
10. **Đang tải** dùng `animate-spin` khoảng 60 chỗ. Danh sách chính chưa có khung chờ (skeleton).

---

## 2. Nguyên tắc (bắt buộc cho mọi việc bên dưới)

- **Chỉ animate `transform` và `opacity`.** Không animate `width`, `height`, `top`, `margin`, `box-shadow`, `filter`. Ngoại lệ là `ProgressBar` và `Collapse` đã có.
- **Không gây nhảy bố cục.** Giữ nguyên các quy tắc của `WordTileBoard`: ô trống giữ chỗ, ô đáp án cao bằng ngân hàng từ. Phần tử đang thoát không được đẩy phần tử khác.
- **Không chặn thao tác:**
  - Nút "Tiếp" / "Gửi" bấm được ngay khi animation còn chạy.
  - Chạm tiếp thì huỷ animation cũ, không xếp hàng.
  - Phản hồi đúng/sai ≤400ms. Không nối thêm thời gian vào việc chấm hay chuyển câu.
- **Một màn tối đa 1–2 chuyển động cùng lúc**, như quy tắc mục 4 của `ui-ux-fix-plan.md`. Không `animate-bounce` / `animate-pulse` vô hạn trên nội dung, trừ trạng thái "đang nghe" và "đang tải".
- **Reduce Motion:** mọi animation mới phải có nhánh `prefers-reduced-motion`.
  - Phần tử thay ngay vị trí; nếu cần thì chỉ đổi màu hoặc opacity.
  - Ý nghĩa vẫn đủ bằng màu, chữ và icon.
  - Confetti tắt (đã có).
- **Chế độ đơn giản** (`useSimpleMode`): giữ phản hồi đúng/sai và chuyển bước. Bỏ phần trang trí: đếm số, phát sáng combo, lắc rương.
- **Máy yếu** (Android WebView): không `backdrop-blur` động, không quá 2 phần tử animate cùng lúc trong danh sách dài, confetti ≤1.5s.
- **Không thêm thư viện** (framer-motion, GSAP…) hay plugin native khi chưa được duyệt. Làm bằng CSS, `tailwindcss-animate` và vài hook nhỏ.
- Màu trong animation chỉ dùng token (`success`, `streak`, `skill.*`). Không viết hex trong component.

---

## 3. Token chuyển động (làm trước tiên)

Khai báo một lần, mọi chỗ dùng lại. Thêm vào `tailwind.config.js` (`theme.extend`) và một file `src/lib/motion.ts` cho phần cần dùng trong JS.

| Token | Giá trị | Dùng cho |
|---|---|---|
| `instant` | 80ms | nhấn nút, đổi trạng thái nhỏ |
| `fast` | 150ms | phản hồi đúng/sai, chip vào/ra, thoát |
| `base` | 220ms | vào cảnh của thẻ, toast, bong bóng chat, ô từ bay |
| `slow` | 320ms | modal, bottom sheet, chuyển bước lớn |
| `celebrate` | 600–900ms | xong chặng, mở rương (hiếm) |

| Easing | Giá trị | Dùng cho |
|---|---|---|
| `ease-out-soft` | `cubic-bezier(0.22, 1, 0.36, 1)` | mọi thứ **đi vào** (đang có, gom về một tên) |
| `ease-in-soft` | `cubic-bezier(0.4, 0, 1, 1)` | mọi thứ **đi ra** |
| `ease-pop` | `cubic-bezier(0.34, 1.56, 0.64, 1)` | nảy khi đúng hoặc nhận thưởng; dùng ít |
| `linear` | — | thanh chạy đều, skeleton, spinner |

Việc cụ thể:
- Thêm `transitionDuration` (`duration-fast`, `duration-base`…), `transitionTimingFunction` (`ease-out-soft`…) và các keyframes mới bên dưới vào `tailwind.config.js` thay vì viết tay trong `index.css`.
- Đổi các `cubic-bezier(0.22, 1, 0.36, 1)` đang lặp trong `src/index.css` sang token.
- `src/lib/motion.ts`:
  - `MOTION` (số ms của từng token).
  - `prefersReducedMotion()`.
  - Hook `useReducedMotion()`, có lắng nghe khi người dùng đổi cài đặt lúc app đang mở.

**Đạt khi:** có token, `index.css` không còn easing viết tay lặp lại, và có test cho `prefersReducedMotion()` (giả `matchMedia`).

---

## 4. Các việc cần làm

### Giai đoạn 1: phản hồi ở luồng nói (tác động lớn nhất)

#### M1. Đúng / gần đúng / sai dùng chung một kiểu phản hồi
- Tạo một chỗ dùng chung, ví dụ `feedbackMotion(kind)` trả class, hoặc component `<AnswerFeedback kind>` trong `src/components/ui/`:
  - **Đúng:** khung câu trả lời nảy nhẹ (`scale 1 → 1.03 → 1`, `fast`, `ease-pop`). Icon `Check` vẽ nét (stroke-dashoffset, `base`). Âm `correct` như hiện tại.
  - **Gần đúng** (`shaky`, tự chấm "Gần đúng"): viền chuyển sang màu cảnh báo trong `fast`. Không rung.
  - **Sai:** `animate-shake` chỉ trên ô trả lời (không rung cả màn). Gợi ý hoặc đáp án hiện bằng fade + trượt 4px.
- Áp dụng cho:
  - `src/components/talk/Conversation.tsx` (vùng kết quả và bong bóng của mình)
  - `src/components/talk/LineReview.tsx`
  - `src/components/talk/SentenceGamesView.tsx` (Hỏi – đáp, Xếp hội thoại, Nói nhanh)
  - `src/components/talk/WarmUp.tsx`
  - `src/components/patterns/PatternRunner.tsx` (mọi thẻ bước)
  - `src/components/patterns/TranslateRound.tsx`
- Gom các khối thông báo vàng/đỏ đang lặp (ví dụ `rounded-xl border border-amber-200 …` ở `Conversation.tsx`, `LineReview.tsx`, `PatternRunner.tsx`) về cùng một component có animation vào.

**Đạt khi:** mọi chỗ chấm trong `talk/`, `patterns/`, `roadmap/` dùng chung một cách phản hồi. Bật Reduce Motion thì chỉ còn đổi màu, chữ và icon.

#### M2. Ô từ bay vào ô đáp án (kỹ thuật FLIP)
- Trong `src/components/ui/WordTileBoard.tsx`, khi chọn một từ:
  1. Ghi vị trí ô ở ngân hàng (`getBoundingClientRect`) trước khi đổi state.
  2. Sau khi ô mới xuất hiện trong ô đáp án (`useLayoutEffect`), đặt `transform` ngược về vị trí cũ.
  3. Chuyển về `translate(0,0)` trong `base`, `ease-out-soft`.
- Bỏ chọn thì bay ngược về ô trống của nó. Ô trống trong ngân hàng mờ dần (opacity, `fast`).
- Viết thành hook dùng chung `useFlip()` trong `src/lib/motion.ts`, rồi áp dụng cho:
  - `src/components/exercises/SentenceBuilderExercise.tsx`
  - `src/components/grammar/GrammarPlayer.tsx` (dạng sắp xếp / dịch)
  - Trò Xếp hội thoại (`SentenceGamesView.tsx`, các hàng câu)

**Đạt khi:**
- Chạm nhanh liên tiếp 5 ô không kẹt và không ô nào lệch chỗ; chạm mới thì huỷ chuyến bay cũ.
- Bố cục vẫn đứng yên như hiện tại.
- Reduce Motion: ô xuất hiện ngay, không bay.

#### M3. Tin nhắn hội thoại xuất hiện mượt
- `Conversation.tsx` (khối `steps.map`, khoảng dòng 765):
  - Tin của người đối thoại: fade + trượt lên 8px + `scale 0.98 → 1` (`base`).
  - Tin của mình: vào từ phía phải.
  - `TypingDots` chuyển sang bong bóng bằng crossfade, không nháy.
- Chỉ tin **mới nhất** được animate. Key của các tin cũ phải ổn định để không animate lại cả danh sách khi re-render.
- Giữ `scrollIntoView({ behavior: "smooth" })` đã có. Reduce Motion: cuộn tức thì.

**Đạt khi:** một hội thoại 6 lượt chạy không giật. Đổi chế độ trả lời không làm các tin cũ animate lại.

#### M4. Nút mic có cảm giác "đang nghe"
- `src/components/talk/MicButton.tsx`:
  - Chuyển trạng thái nghỉ → đang nghe → đang xử lý: crossfade icon (`fast`).
  - Khi đang nghe: thay `animate-pulse` bằng 2 vòng lan ra từ nút (scale + opacity, 1.2s, `linear`, lặp).
  - Khi đang xử lý: vòng dừng, hiện chấm chờ.
- `useMic` hiện không đo âm lượng. Không thêm native để đo; nếu sau này có mức âm lượng thì cho vòng lan theo âm lượng.
- Reduce Motion: một vòng tĩnh và chữ "Đang nghe…".

### Giai đoạn 2: chuyển cảnh và tiến độ

#### M5. Chuyển bước trong phiên học
- Component dùng chung `<StepTransition stepKey direction>`:
  - Bước mới vào từ phải: trượt 12px + fade, `base`.
  - Quay lại thì vào từ trái.
  - **Chỉ làm animation vào**, không giữ bước cũ để chạy animation ra. Như vậy không chồng hai khối lên nhau và không nhảy chiều cao.
- Áp dụng cho:
  - `src/components/roadmap/DaySession.tsx` (các màn trong ngày)
  - `PatternRunner.tsx` (từng task)
  - `LineReview.tsx` (từng câu)
  - `SentenceGamesView.tsx` (từng câu hỏi)
  - `src/components/FlashcardReview.tsx` (từng thẻ). Màn này đã có `key` theo thẻ; chỉ thêm class.
- Giữ focus bàn phím: phần tử đầu của bước mới nhận focus như hiện tại.

**Đạt khi:** mỗi lần sang câu có cảm giác "câu mới", không chậm thêm, không nhảy chiều cao.

#### M6. Số và thanh tiến độ chạy
- Hook `useCountUp(value, ms = 600)` dùng `requestAnimationFrame`, easing out.
  - Chỉ chạy khi giá trị **tăng**; giảm thì đổi ngay.
  - Reduce Motion hoặc chế độ đơn giản: đổi ngay.
- Áp dụng cho:
  - Streak ở `src/components/dashboard/DashboardHeader.tsx` và các chỗ hiện tổng XP / cấp độ
  - Số "x/y việc" ở `TodayChecklist.tsx`
  - Nhãn "Tuần x/12 · y/24 tình huống" (chỉ phần số)
  - Thẻ tóm tắt cuối phiên
- `ProgressRing` (`kit.tsx`): chuyển `stroke-dashoffset` mượt (`slow`), giống `ProgressBar`.
- Thanh của `PracticeTop` (`src/components/talk/MicButton.tsx`) và `ReviewTopBar`: giữ chuyển width, thêm một vệt sáng chạy qua đầu thanh khi tăng (opacity, một lần).

**Đạt khi:** có test cho hàm easing và cho việc giá trị giảm thì đổi ngay (thuần, không cần DOM).

#### M7. Tab và chỉ báo đang chọn
- Gạch dưới tab trong `kit.tsx` (dòng ~106) và mục đang chọn trên thanh tab dưới (`src/components/dashboard/Sidebar.tsx`): **trượt** sang tab mới bằng `translateX` (`base`) thay vì bật/tắt.
- Giữ `tab-enter` (fade 0.12s) cho nội dung tab.
- Đi sâu trong một tab (danh sách → bài): nội dung vào từ phải. Quay lại: vào từ trái. Dùng chung `<StepTransition>`.
- Tuỳ chọn: dùng View Transitions API khi `document.startViewTransition` có sẵn. Không bắt buộc, không thêm polyfill.

#### M8. Animation thoát cho toast, modal, sheet
- Hook `usePresence(open, exitMs)`:
  - Giữ phần tử thêm `exitMs` để chạy class thoát (`animate-out fade-out slide-out-to-top-2`, `fast`, `ease-in-soft`), rồi mới gỡ.
  - Reduce Motion: gỡ ngay.
- Áp dụng cho:
  - `GlobalToast` và banner ở `src/components/dashboard/DashboardBanners.tsx`
  - Toast danh hiệu ở `src/components/LevelUpModal.tsx`
  - Thông báo ở `src/components/grammar/GrammarHub.tsx`
  - `src/components/StorageWarning.tsx`
  - Các popup dùng `popup-card-enter` (`MainDashboard.tsx`, `FocusReviewModal.tsx`, `WordSheet.tsx`, `MarkLevelKnownModal.tsx`, `ReviewTrajectoryModal.tsx`…)
  - Các sheet dùng `sheet-enter`, và `src/components/ui/InfoTip.tsx`

**Đạt khi:** có test cho `usePresence` với fake timers (mở → đóng → vẫn còn trong `exitMs` → gỡ). Mở lại khi đang thoát thì không bị gỡ nhầm.

### Giai đoạn 3: thưởng và động lực (dùng tiết chế)

#### M9. Ghi nhận khi xong một việc ở Hôm nay
- `src/components/dashboard/TodayChecklist.tsx`: khi quay về Hôm nay và một việc vừa chuyển sang "xong":
  - Dấu `Check` vẽ nét.
  - Hàng chuyển nền sang `success` (`slow`).
  - Số "x/y việc" đếm lên (M6). Vòng tiến độ chạy tới.
- Chỉ animate **lần đầu** thấy trạng thái mới. Nhớ "đã thấy" trong bộ nhớ của phiên (ref hoặc `sessionStorage`), **không** thêm khóa `localStorage`.

#### M10. Khoảnh khắc lớn: xong chặng, xong ngày, mốc "Tôi có thể…", thử thách cuối tuần
- Màn chúc mừng (`DaySession.tsx`, `src/components/CanSpeakCard.tsx`, thẻ mốc ở `TodayTab.tsx`):
  - Thẻ bật lên (`scale 0.92 → 1`, `slow`, `ease-pop`).
  - Câu "Tôi có thể…" fade vào sau thẻ 120ms.
  - Confetti ngắn (`triggerConfetti(1200)`).
- Confetti **chỉ** dùng cho: xong chặng, xong thử thách tuần, mở rương, lên cấp, xong buổi đầu tiên. Không dùng cho từng câu đúng.
- `src/utils/confetti.ts`: đổi bảng màu hex sang màu lấy từ biến CSS token (`--success`, `--streak`, `--skill-*`) để khớp giao diện sáng/tối.

#### M11. Combo
- Pill combo ở `src/components/review/ReviewTopBar.tsx` (đang `zoom-in-95` mỗi lần đổi key):
  - Số trong pill đếm lên.
  - Mỗi `COMBO_EVERY` (5) câu đúng liền: pill phát sáng một lần (opacity của lớp nền).
- Đưa cùng pill này sang luồng nói (Hội thoại, Ôn câu, trò chơi), chỉ khen, không phạt khi sai (giữ quy tắc C3).

#### M12. Rương nhiệm vụ
- `src/components/dashboard/DailyQuestsCard.tsx` (dòng ~251) đang `animate-bounce` liên tục khi rương sẵn sàng. Đổi thành **lắc nhẹ 2 lần mỗi 4 giây**, vì nảy liên tục gây xao nhãng.
- Khi mở rương:
  - Icon bật lên (scale + xoay nhẹ, `celebrate`).
  - Phần thưởng bay lên bằng `animate-xp-float`.
  - Confetti (M10).

#### M13. +XP nổi lên
- `animate-xp-float` hiện chỉ dùng 1 chỗ (`TodayTab.tsx:466`). Dùng thêm khi được XP trong phiên: sau câu đúng ở luồng nói, sau thẻ ôn, gần thanh tiến độ trên cùng.
- Tối đa một badge +XP trên màn. Câu đúng mới thay badge cũ, không chồng nhiều badge.

### Giai đoạn 4: hoàn thiện

#### M14. Khung chờ (skeleton) thay spinner ở danh sách chính
- Danh sách Hôm nay, Sổ từ, danh sách hội thoại ở tab Nói: hiện khối xám đúng hình nội dung, có vệt sáng chạy (gradient `translateX`, 1.2s, `linear`).
- Giữ spinner cho nút đang xử lý.
- Reduce Motion: khối tĩnh.

#### M15. Hover và focus
- Thẻ bấm được trong danh sách (Hôm nay, tab Nói, Mẫu câu): chỉ trên máy có hover (`@media (hover: hover)`), nhích lên 1px (`translateY`) và đổi viền (`instant`).
- `focus-visible` ring hiện mượt.
- Không đổi gì trên màn cảm ứng.

#### M16. Rung phản hồi (cần duyệt, chưa làm)
- Rung trên iOS và Android qua plugin Tauri là phụ thuộc native: cần duyệt trước.
- `navigator.vibrate` chạy được trên Android WebView, không chạy trên iOS. Nếu được duyệt thì chỉ dùng cho sai/đúng, có công tắc trong cài đặt Âm thanh.

---

## 5. Thứ tự làm và ước lượng

| Bước | Việc | Ước lượng | Ghi chú |
|---|---|---|---|
| 1 | Token chuyển động (mục 3) | 0,5 ngày | làm trước, mọi việc sau dùng lại |
| 2 | M1, M3 | 1,5 ngày | thấy rõ nhất ở lộ trình cấp tốc |
| 3 | M2 | 1 ngày | FLIP; cần thử kỹ khi chạm nhanh |
| 4 | M5, M8 | 1,5 ngày | 2 hook dùng chung: `<StepTransition>`, `usePresence` |
| 5 | M6, M9, M13 | 1 ngày | `useCountUp` |
| 6 | M4, M7, M10, M11, M12 | 1,5 ngày | |
| 7 | M14, M15 | 1 ngày | |

Có thể bàn giao theo từng bước. Mỗi bước phải chạy `npm run check` và `npm test`.

---

## 6. Không được làm

- Không animate thứ làm nhảy bố cục. Không bỏ ô trống giữ chỗ và chiều cao cố định của ô đáp án trong các bài ghép từ.
- Không kéo dài phiên học: không bắt chờ animation để chấm hay sang câu; nút chính luôn bấm được ngay.
- Không `animate-bounce` / `animate-pulse` vô hạn trên nội dung, trừ "đang nghe" và "đang tải".
- Không confetti cho thao tác nhỏ.
- Không thêm thư viện animation, plugin Tauri hay phụ thuộc native khi chưa được duyệt.
- Không thêm hay đổi khóa `localStorage` chỉ để phục vụ animation.
- Không thêm âm thanh mới. Dùng các `SoundKind` có sẵn.
- Không viết màu hex trong component. Không làm vỡ giao diện máy tính (Sidebar) và bản web.

---

## 7. Kiểm tra trước khi bàn giao

1. `npm run check` và `npm test` đều qua. Có test cho:
   - `prefersReducedMotion()`
   - easing và quy tắc của `useCountUp`
   - `usePresence` (fake timers)
   - tính toán vị trí của `useFlip`, nếu tách được thành hàm thuần
2. **Reduce Motion** (iOS: Cài đặt → Trợ năng → Chuyển động; macOS: Trợ năng → Màn hình):
   - Không còn chuyển động nào, trừ spinner.
   - Đúng/sai vẫn hiểu được qua màu, chữ và icon.
3. **Chế độ đơn giản:** phản hồi đúng/sai và chuyển bước vẫn có; không có đếm số, phát sáng combo, lắc rương.
4. **Máy yếu:** Chrome DevTools giảm CPU 4× (hoặc một máy Android tầm thấp). Hội thoại 6 lượt và màn ghép từ không giật khi chạm nhanh.
5. **Không nhảy bố cục:** quay màn hình bài ghép từ, chạm liên tiếp 5 ô rồi bỏ 2 ô. Không ô nào đổi chỗ ngoài ô được chạm.
6. **Không chậm hơn:** đi trọn một buổi `DaySession` trước và sau thay đổi; thời gian không tăng.
7. Giao diện sáng và tối, màn 375pt, cỡ chữ lớn.
