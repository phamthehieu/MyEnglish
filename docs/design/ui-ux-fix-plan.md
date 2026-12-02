# Kế hoạch sửa giao diện MyEnglish: thân thiện hơn với người học

Tài liệu giao việc cho AI lập trình (Claude Code, Codex…). Viết ngày 2026-12-02, dựa trên:
- Chạy app trên iOS Simulator (iPhone 17 Pro Max, tài khoản mới) và chụp cả 5 tab.
- Tra bộ dữ liệu của skill **ui-ux-pro-max** (`~/.agents/skills/ui-ux-pro-max`).
- Đọc code trong `src/`.

Số dòng ghi "~" là vị trí lúc viết, có thể đã lệch. Luôn tìm theo chuỗi được trích.

---

## 0. Trước khi sửa

1. Đọc `~/.agents/skills/ui-ux-pro-max/SKILL.md`. Script tra cứu (chỉ cần Python 3, không dùng mạng):
   ```bash
   python3 ~/.agents/skills/ui-ux-pro-max/scripts/search.py "<truy vấn>" --domain <ux|style|color|icons|web> -n 3
   ```
2. Đọc `docs/design/redesign-brief.md` (danh sách đầy đủ tính năng) để không xóa nhầm tính năng.
3. Stack: React 18 + TypeScript + Tailwind 3 (`darkMode: ["class"]`) + `tailwindcss-animate` + `lucide-react`, chạy trong Tauri 2 (Android, iOS, desktop) và bản web. Cùng một mã nguồn cho điện thoại và máy tính, nên mọi thay đổi phải giữ nguyên bố cục desktop (Sidebar).
4. Chạy `npm run check` và `npm test` để ghi lại trạng thái ban đầu.

## 1. Bối cảnh và chẩn đoán

**Người dùng:** người Việt mới bắt đầu hoặc người đi làm muốn lấy lại gốc (A1–B2). Học khoảng 10 phút mỗi ngày, chủ yếu trên điện thoại.

**Vì sao app trông "đơn giản":**
- Chỉ có một màu chủ đạo: class `teal-*` xuất hiện khoảng 3.000 lần trong `src/`, màu đứng thứ hai là `amber-*` với khoảng 500 lần.
- Mọi thẻ cùng một kiểu xám đậm, bo góc, có viền. Mọi icon đều màu teal trên nền tròn teal đậm.
- Không có hình minh họa nào: `public/` chỉ chứa icon app.
- Ba tab Từ vựng, Nói, Ngữ pháp trông giống nhau.

**Vì sao app "không thân thiện":**
- Màn nào cũng mở đầu bằng 1–2 đoạn giải thích.
- Màn Hôm nay có khoảng 8 chỗ để bắt đầu học, nút chính lại nằm dưới, phải cuộn mới thấy.
- Người mới gặp toàn số 0, kèm các mốc "Dự kiến hoàn thành sau ~15 tháng", "còn khoảng 22 tháng".
- Nhiều thuật ngữ khó hiểu, có nhãn tiếng Anh ("exclamation", "noun") lẫn trong giao diện tiếng Việt.
- iOS không chấm được giọng nói, và thông báo về việc này lại nói "trên máy tính" dù người dùng đang cầm iPhone.

## 2. Hướng thiết kế (từ ui-ux-pro-max, có điều chỉnh)

Skill trả về cho "Language Learning App" (domain `product`):
- Phong cách chính: Claymorphism + Vibrant & Block-based. Phong cách phụ: Micro-interactions, Flat Design.
- Màu: "Playful colors + Progress indicators". Bảng màu gợi ý: indigo cho học tập `#4F46E5`, xanh lá cho tiến độ `#16A34A`.
- Lỗi cần tránh: "Boring design", "No motivation".

Bảng dưới ghi phần nào lấy, phần nào không lấy và lý do:

| Lấy | Không lấy (lý do) |
|---|---|
| Bo góc lớn 16–24px; nút "dày" có bóng đáy; hiệu ứng nhấn mềm 150–200ms | Font Baloo 2 / Comic Neue: dành cho trẻ em. Giữ Google Sans Flex vì có đủ dấu tiếng Việt và ký hiệu IPA |
| Mỗi kỹ năng một màu; thanh tiến độ rõ ràng | Màu neon của Vibrant (`#39FF14`, `#BF00FF`…) |
| Micro-interaction khi trả lời đúng, sai, hoặc hoàn thành | Pattern "Hero + Testimonials + CTA": đó là bố cục landing page, đây là app |
| Indigo cho Ngữ pháp, xanh lá cho đúng / hoàn thành | Đổi màu thương hiệu teal: đã dùng ở khoảng 3.000 chỗ, giữ teal làm màu chính |
| | GSAP: dự án đã dùng CSS + `tailwindcss-animate`, không thêm thư viện |
| | Phosphor icons: skill mặc định dùng Phosphor, nhưng skill cũng yêu cầu một bộ icon thống nhất. Dự án đang dùng `lucide-react` nên giữ lucide |

**Quy tắc của skill phải tuân theo:**
- Chữ thường có độ tương phản ≥4.5:1. Icon và viền mang ý nghĩa ≥3:1. Áp dụng cho cả giao diện sáng và tối.
- Không dùng emoji làm icon trong nút, tab hay chip ("No Emoji as Structural Icons").
- Không truyền thông tin chỉ bằng màu. Luôn có màu + icon + chữ ("Color Only", mức High).
- Nhãn trong chip/pill không được xuống dòng ("Compact Label Overflow", mức High).
- Màn trống phải có lời nhắn và một hành động ("Empty States").
- Hành động thành công phải được xác nhận rõ ("Success Feedback").
- Mỗi màn tối đa 1–2 phần tử chuyển động ("Excessive Motion", mức High). Phải tôn trọng `prefers-reduced-motion` ("Reduced Motion", mức High).
- Hiệu ứng nhấn không được làm xê dịch bố cục: dùng `transform` hoặc `box-shadow`, không đổi border hay chiều cao.
- Vùng chạm ≥44pt (iOS) / 48dp (Android).
- Dùng token màu có ngữ nghĩa, không viết mã hex cứng trong component.

## 3. Token màu theo kỹ năng

Độ tương phản WCAG đã được đo trên nền thẻ tối `#18181b` và nền trắng `#ffffff`:

| Token | Dùng cho | Giao diện tối | Tương phản | Giao diện sáng | Tương phản |
|---|---|---|---|---|---|
| `skill-vocab` | Từ vựng, Ôn tập | teal-300 `#5eead4` | 11.98 | teal-700 `#0f766e` | 5.47 |
| `skill-speak` | Nói, Hội thoại, Mẫu câu | orange-300 `#fdba74` | 10.51 | orange-700 `#c2410c` | 5.18 |
| `skill-grammar` | Ngữ pháp & Viết | indigo-300 `#a5b4fc` | 8.89 | indigo-600 `#4f46e5` | 6.29 |
| `skill-sound` | Phát âm, Shadowing | sky-300 `#7dd3fc` | 10.63 | sky-700 `#0369a1` | 5.93 |
| `streak` | Chuỗi ngày, XP | amber-300 `#fcd34d` | 12.29 | amber-700 `#b45309` | 5.02 |
| `success` | Trả lời đúng, hoàn thành | green-400 `#4ade80` | 10.17 | green-700 `#15803d` | 5.02 |

**Lỗi tương phản đang có, sửa cùng lúc với việc thêm token:**
- Nút nền `dark:bg-teal-600` với chữ trắng chỉ đạt **3.74:1** (`dark:bg-teal-600` xuất hiện 205 lần, phần lớn đi kèm `text-white`). Mức này chưa đạt 4.5:1 cho chữ thường.
  - Đổi nút chính sang `dark:bg-teal-700` (5.47:1).
  - Nếu có class hoặc component nút dùng chung thì sửa ở đó. Nếu không, chỉ thay những chỗ `dark:bg-teal-600` đi cùng `text-white`, rồi chụp lại màn hình để kiểm tra.
- `dark:text-zinc-500` trên thẻ tối chỉ đạt **3.67:1** (36 chỗ). Đổi thành `dark:text-zinc-400` (6.91:1).
- `green-600 #16a34a` trên nền trắng chỉ đạt 3.30:1, nên không dùng làm màu chữ ở giao diện sáng. Nếu dùng làm nền nút thì chữ trên nút phải màu tối (skill ghi "On Accent: #000000").
- Nền nhạt cho icon hoặc thẻ: dùng chính màu kỹ năng với độ mờ 10–15% (ví dụ `bg-orange-400/10`), viền dùng độ mờ `/20`.

**Cách khai báo:**
- Thêm biến HSL vào `:root` và `.dark` trong `src/index.css`, đặt cạnh `--primary`.
- Khai báo trong `tailwind.config.js`: `colors.skill.{vocab,speak,grammar,sound}`, `colors.streak`, `colors.success`.
- Component chỉ được dùng token, không viết hex.

---

## 4. Các việc cần làm

Làm theo thứ tự Giai đoạn 1 → 2 → 3. **Giai đoạn 4 chỉ làm khi người dùng đồng ý.**

Sau mỗi giai đoạn:
- Chạy `npm run check` và `npm test`.
- Chụp lại 5 tab.

### Giai đoạn 1: bớt chữ, bớt lựa chọn, bớt số 0 (chưa đổi màu)

#### 1.1 Màn Hôm nay chỉ có một nút chính
**File:**
- `src/components/dashboard/TodayChecklist.tsx`: nút chính ở ~dòng 86 ("Bắt đầu hôm nay" / "Tiếp tục hôm nay"), "⚡ Học nhanh 1 phút (Giữ chuỗi)" ở ~209, "🎯 Tập trung" ở ~218.
- `src/components/dashboard/TodayTab.tsx`.

**Hiện trạng:**
- Trên iPhone 17 Pro Max phải cuộn mới thấy "Bắt đầu hôm nay".
- Có khoảng 8 điểm bắt đầu khác nhau: 4 việc, nút chính, Học nhanh, Tập trung, thẻ "Phản xạ nhanh · Chơi", "Xem thêm".

**Cần làm:**
- Đưa nút chính lên ngay dưới tiêu đề "Nhiệm vụ học hôm nay", nằm trên danh sách việc. Cách khác: ghim nút ở đáy màn hình, trên thanh tab. Nếu ghim thì phải chừa safe-area và thêm padding đáy để nội dung không bị che.
- Gộp "Học nhanh 1 phút" và "Tập trung 10 phút" thành một dòng phụ, ví dụ "Ít thời gian? Học nhanh 1 phút · Tập trung 10 phút". Dùng link dạng chữ nhưng vùng chạm vẫn cao ≥44pt.
- Thẻ "Phản xạ nhanh · Chơi" (TodayTab ~507) trùng với việc "Luyện phản xạ" trong mục "Thêm nếu muốn". Bỏ thẻ riêng, chỉ giữ một chỗ.

**Đạt khi:**
- Nút chính hiện mà không cần cuộn, cả trên màn cao 956pt (Pro Max) lẫn 667pt (iPhone SE).
- Màn Hôm nay chỉ có đúng một nút dạng "filled".

#### 1.2 Chỉ một mục tiêu cho mỗi ngày
**File:** `TodayTab.tsx` ~386 (vòng tròn "0/30 câu · Mục tiêu ngày") và thanh "0/3 việc · còn ~10 phút · 0% hoàn thành" trong `TodayChecklist.tsx`.

**Cần làm:**
- Vòng tròn ở đầu màn hiển thị số việc đã xong trong ngày (x/3 việc).
- Chuyển con số "30 câu" sang Cài đặt hoặc màn Thống kê.
- "0/3 việc" và "0% hoàn thành" nói cùng một điều. Chỉ giữ một.

**Đạt khi:** màn Hôm nay chỉ còn một con số mục tiêu.

#### 1.3 Người mới không phải thấy một loạt số 0
**File:**
- `TodayTab.tsx` ~395–420: các ô "từ nhớ lâu", "từ đang học", "~46% hiểu văn bản".
- `src/components/AnalyticsView.tsx`: ~240 "Khả năng ghi nhớ", ~294 "Kỷ lục cao nhất".
- `src/components/BeginnerProgressCard.tsx` ~40: "Nền tảng của bạn".
- `src/components/dashboard/ReviewTab.tsx`: khối "Tuần này".

**Cần làm:**
- Khi chưa có dữ liệu (chưa gặp từ nào, chưa có lượt ôn nào), thay cả khối số liệu bằng **một** thẻ màn trống gồm:
  - một hình minh họa nhỏ (làm ở Giai đoạn 2),
  - một câu khích lệ,
  - một nút hành động.

  Ví dụ: "Học 5 từ đầu tiên để bắt đầu theo dõi trí nhớ của bạn" kèm nút "Học 5 từ".
- Ô nào đã có dữ liệu thật thì hiện ô đó.
- Chip lửa trên thanh đầu trang: khi chuỗi = 0, dùng màu trung tính (xám) thay cho màu cam. Chỉ dùng màu `streak` khi chuỗi từ 1 ngày trở lên.

**Đạt khi:** với tài khoản mới, tab Tôi > Tiến độ không còn ô nào chỉ hiện "0" hoặc "—".

#### 1.4 Không hiện mốc thời gian dài cho người mới
**File:**
- `src/components/dashboard/VocabTab.tsx` ~1134: "Dự kiến hoàn thành sau {formatEta(etaDays)}".
- `src/components/patterns/PatternsTab.tsx` ~324 và `src/components/roadmap/RoadmapTodayCard.tsx` ~72: "còn {etaText} nếu học {minutes} phút mỗi ngày".

**Cần làm:**
- Chỉ hiện thời gian dự kiến khi đã có tiến độ thật, ví dụ đã xong ≥3 chặng hoặc ≥50 từ.
- Trước mốc đó, thay bằng một mục tiêu gần, ví dụ "Chặng tiếp theo: ~4 phút" hoặc "Hôm nay: 5 từ mới".

#### 1.5 Rút gọn các đoạn giới thiệu
**Những chỗ cần sửa (tìm theo chuỗi):**
- `PatternsTab.tsx`: tiêu đề "Lộ trình nói", đoạn "Mỗi chặng một chủ đề…" và đoạn nói về micro.
- `src/components/talk/TalkTab.tsx`: "Trò chuyện tình huống" và 2 đoạn bên dưới.
- `src/components/grammar/GrammarHub.tsx`: "Mỗi ngày học một bài mới…".
- `VocabTab.tsx`, phần đầu tab: dòng "5.004 từ vựng chuẩn Oxford…", đoạn mô tả bộ từ và 4 nhãn.
- `src/components/dashboard/PronunciationTab.tsx`: "Phát âm & Giao tiếp chuẩn" và đoạn mô tả.
- `AnalyticsView.tsx`: "Các con số chính, tuần này và lịch học mỗi ngày".

**Cần làm:**
- Mỗi màn chỉ còn tối đa một dòng phụ đề, khoảng 60 ký tự.
- Phần giải thích dài chuyển vào nút (i) mở bottom sheet, hoặc vào `<details>`, hoặc chỉ hiện ở lần đầu (lưu cờ "đã xem" trong localStorage).
- Lưu ý: tooltip dùng `title=` không hiện trên màn cảm ứng. Ví dụ ô "hiểu văn bản" trong TodayTab đang để lời giải thích trong `title`. Lời giải thích nào cần thiết thì phải chạm vào mới xem được.
- Việc "Phát âm nền tảng": `TodayTab.tsx` ~179 ghép `` `Âm hôm nay: ${title} — ${tagline}` `` nên tạo ra câu lặp: Âm /θ/ như trong "think" — Nghe, đọc và phân biệt âm /θ/ trong "think". Chỉ dùng `title`, hoặc một tagline ngắn không lặp ý.

**Đạt khi:** không màn nào có quá 2 dòng chữ phụ đứng trước nội dung chính.

#### 1.6 Thay thuật ngữ khó bằng từ dễ hiểu
Khi vẫn cần giữ thuật ngữ cho người dùng nâng cao, dùng component có sẵn `src/components/Jargon.tsx`. Component nhận `term` / `plain` / `hint` và tự đổi theo chế độ đơn giản.

| Hiện tại | Đề xuất |
|---|---|
| "~46% hiểu văn bản" | "Đọc hiểu ~46%" + (i): "Phần trăm từ bạn nhận ra trong văn bản giao tiếp & công việc thực tế" (câu này đang nằm trong `title` của ô) |
| "Gói ôn mỗi hiệp:" | "Mỗi lượt ôn:" |
| "Hết (5) / Toàn bộ" | "Tất cả (5)" |
| "Nhớ lâu (từ 21 ngày)" | "Đã nhớ chắc" + (i) |
| "tự gõ ra từ lần đầu" | "Gõ đúng ngay lần đầu" |
| "Đang học cấp A1 (Chạm để đổi)" | "Đang học A1 · Đổi" |

**Nhãn loại từ:** `src/components/review/RevealedWordContent.tsx` ~152 đang in thẳng `{sense.pos}`, nên hiện "exclamation", "noun". File `src/components/review/CardBadges.tsx` đã có sẵn `POS_MAP` và `formatPartOfSpeech`. Export hàm này ra và dùng lại.

#### 1.7 Gọn thanh đầu trang
**File:** `src/components/dashboard/DashboardHeader.tsx`.

**Cần làm:**
- Số thẻ đến hạn đang hiện 3 lần: nút ⚡ trên thanh đầu trang, tab con "Ôn tập 5" và chấm số trên tab dưới.
  - Giữ chấm số trên tab dưới và tab con.
  - Ẩn nút ⚡ khi đang ở bất kỳ tab con nào của Từ vựng, vì tab "Ôn tập" đã nằm ngay bên dưới.
- Trên điện thoại (`isPhoneApp()` trong `src/lib/platform.ts`, hoặc khi màn hẹp), ẩn nút avatar vì đã có tab "Tôi" làm việc này.

**Đạt khi:** trên điện thoại, phía phải thanh đầu trang có tối đa 3 phần tử.

#### 1.8 Nhãn cấp độ không được xuống dòng
**File:** `src/components/dashboard/StudyLevelBar.tsx` ~45. Nhãn "Cấp đang học: A1 – A2 · Đổi cấp" hiện đang vỡ thành 2 dòng.

**Cần làm:**
- Rút gọn thành "Cấp A1–A2 · Đổi".
- Dùng `whitespace-nowrap`. Phần chữ được phép co lại (`min-w-0`, `truncate`) nhưng người dùng vẫn phải xem được đầy đủ nội dung (quy tắc Compact Label Overflow của skill).

#### 1.9 Thông báo về micro phải đúng nền tảng
**File:** `src/services/pronunciationCheck.ts`, hàm `speechUnavailableText()` (~570). Dùng `platformKind()` trong `src/lib/platform.ts`, hàm này đã có giá trị `"ios"`.

**Cần làm:**
- iOS: "Bản iPhone chưa chấm được giọng nói. Bạn vẫn nghe mẫu và tự đọc theo được."
- Desktop: giữ câu "Trên máy tính…" như hiện tại.
- Không hứa hẹn tính năng chưa có.
- Trên iOS, đưa thông báo này về một chỗ duy nhất (một banner nhỏ có nút tắt), thay vì lặp lại ở đầu mỗi màn Mẫu câu và Hội thoại.

### Giai đoạn 2: màu, icon, minh họa

#### 2.1 Thêm token màu
Làm theo mục 3, sửa `src/index.css` và `tailwind.config.js`.

#### 2.2 Áp màu theo kỹ năng
- Icon của từng việc trong `TodayChecklist.tsx`:
  - Lộ trình nói → `skill-speak`
  - Học từ mới, Ôn tập → `skill-vocab`
  - Phát âm → `skill-sound`
  - Ngữ pháp → `skill-grammar`
  - Luyện phản xạ → `streak`

  Nền của icon là màu tương ứng với độ mờ 10–15%.
- Tab con đang chọn (gạch chân) và tiêu đề trang của mỗi tab chính dùng màu kỹ năng: Từ vựng teal, Nói cam, Ngữ pháp indigo. Trên tab dưới, icon đang chọn cũng dùng màu kỹ năng.
- Phần đầu (hero) của mỗi tab dùng gradient nhạt theo màu kỹ năng. VocabTab hiện có gradient tím viết cứng, cần chuyển sang dùng token.
- Không chỉ dựa vào màu: luôn giữ icon và chữ đi kèm.

#### 2.3 Thay emoji làm icon bằng lucide

| Vị trí | Hiện tại | Thay bằng |
|---|---|---|
| `TodayChecklist.tsx` ~209 | ⚡ Học nhanh | `Zap` |
| `TodayChecklist.tsx` ~218 | 🎯 Tập trung | `Crosshair` (thanh đầu trang đang dùng icon này cho Tập trung) |
| `MainDashboard.tsx` ~1639 | 🎬 Nhại câu (Shadowing) | `AudioLines` |
| Thanh chọn trong tab Phát âm | 🎙 Luyện âm & Từ | `Mic` |
| `grammar/PathPicker.tsx` ~885 / ~901 / ~917 | 📅 📚 💬 | `CalendarDays` / `BookOpen` / `MessageCircle` |
| `talk/TalkTab.tsx` ~100 | 📚 Có n từ bạn đang học… | `BookMarked` |
| `review/PretestCard.tsx` ~96 | 🎯 Đoán đúng từ ngữ cảnh! | `CircleCheck` (màu `success`) |
| Chip "✨ Từ mới" trên thẻ học | ✨ | `Sparkles` |

- Icon trang trí đứng cạnh chữ phải có `aria-hidden="true"`.
- Giữ cùng độ dày nét (lucide mặc định là 2). Kích thước icon theo bậc 16 / 20 / 24.
- Tìm các emoji còn sót trong nút, tab, chip:
  ```bash
  grep -rnP "[\x{1F300}-\x{1FAFF}\x{2600}-\x{27BF}]" src/components
  ```
  Emoji nằm trong câu chúc mừng thì có thể giữ.

#### 2.4 Hình minh họa
- Tạo một bộ SVG inline nhỏ, phong cách phẳng, đặt trong `src/components/ui/illustrations/`. Màu lấy từ token để tự đổi theo giao diện sáng / tối.
- Cần các hình cho: màn trống chung, chưa có từ nào, hoàn thành ngày, chuỗi ngày, lỗi mạng hoặc lỗi micro.
- Hình và nhân vật phải là thiết kế riêng, không bắt chước mascot của app học ngôn ngữ khác.
- Dùng ở các chỗ sau:
  - các thẻ màn trống ở mục 1.3,
  - `src/components/dashboard/DayCloseCard.tsx`,
  - màn tổng kết cuối phiên học,
  - `src/components/OnboardingFlow.tsx`.
- Chỉ dùng hình vector, không dùng PNG.

#### 2.5 Kiểu "clay nhẹ" cho nút và thẻ
- **Nút chính:**
  - `rounded-2xl`, cao ≥52px.
  - Có bóng đáy đặc, ví dụ `shadow-[0_4px_0_0_<màu đậm hơn một bậc>]`.
  - Khi nhấn: `active:translate-y-[2px]` và bóng ngắn lại. `transform` không đẩy các phần tử xung quanh.
  - Thời gian chuyển 150ms, ease-out.
- **Bớt thẻ lồng trong thẻ:** các mục con bên trong một thẻ dùng nền hơi khác màu, bỏ lớp viền thứ hai. Ví dụ: danh sách việc trong "Nhiệm vụ học hôm nay", các ô số liệu trong phần đầu màn Hôm nay.
- Gom các style lặp lại vào component hoặc hằng dùng chung (ví dụ trong `src/components/ui/`), không chép chuỗi class dài vào từng file.

### Giai đoạn 3: phản hồi và chuyển động

#### 3.1 Phản hồi khi trả lời đúng / sai
**File:** `src/components/review/PretestCard.tsx`, các bài tập trong `src/components/exercises/`, `src/components/review/GradingBar.tsx`.

**Cần làm:**
- Trả lời đúng: lựa chọn chuyển sang màu `success`, hiện icon dấu tích, phóng nhẹ 1 → 1.03 → 1 trong 180ms.
- Trả lời sai: màu destructive, hiện icon X, lắc ngang 200ms. Luôn hiện đáp án đúng.
- Dự án hiện chưa có âm thanh hiệu ứng. Không tự thêm âm thanh bật sẵn. Nếu muốn có âm thanh, thêm một tùy chọn trong `DisplaySettings.tsx`, mặc định tắt, và hỏi người dùng trước.

#### 3.2 Ghi nhận tiến độ
- Khi tích xong một việc ở màn Hôm nay: vòng tiến độ chạy tới giá trị mới trong 300ms, và chữ "+XP" bay lên rồi mờ dần.
- Khi xong cả 3 việc: gọi `triggerConfetti` một lần. Hàm nằm ở `src/utils/confetti.ts` và đã được dùng trong `LevelUpModal`, `DailyQuestsCard`, `useReviewSession`.
- Mỗi màn tối đa 1–2 chuyển động.

#### 3.3 Tôn trọng chế độ giảm chuyển động
- Mọi keyframe mới đặt trong `src/index.css`. Mỗi keyframe phải có nhánh tương ứng trong các khối `@media (prefers-reduced-motion: reduce)` đã có (~275, ~319, ~381): khi bật chế độ này thì hiện ngay trạng thái cuối, không chạy animation.
- `src/utils/confetti.ts` hiện **chưa** kiểm tra reduced-motion. Thêm đoạn kiểm tra `window.matchMedia("(prefers-reduced-motion: reduce)")` vào đầu `triggerConfetti` và thoát sớm nếu chế độ đang bật.

#### 3.4 Rung khi chạm (tùy chọn, phải hỏi người dùng trước)
Cần thêm `@tauri-apps/plugin-haptics`, plugin này có cả phần Rust. Không tự thêm.

### Giai đoạn 4: việc lớn (chỉ làm khi người dùng duyệt)
- **Thiết kế lại màn Hôm nay thành một "đường học" trực quan:** các chặng nối nhau, chặng hiện tại được phóng to, chặng đã xong có dấu tích.
- **Chấm giọng nói trên iOS:**
  - Android hiện chấm qua `window.AndroidASR` (file `src-tauri/gen/android/.../AsrBridge.kt`, giao diện `AsrBridge` trong `pronunciationCheck.ts`).
  - Trong app Tauri trên iOS, WKWebView không có Web Speech API.
  - Cần viết một cầu nối Swift dùng `SFSpeechRecognizer`, có cùng giao diện với `AsrBridge`, rồi đăng ký nó trong hàm `bridge()` của `pronunciationCheck.ts`.

---

## 5. Không được làm
- Không đổi thuật toán FSRS, lịch ôn, schema cơ sở dữ liệu, dữ liệu từ vựng hay cách tính XP.
- Không xóa tính năng. Chỉ được gom lại, ẩn sau "Xem thêm" hoặc đổi chỗ. Đối chiếu với `docs/design/redesign-brief.md`.
- Không đổi màu thương hiệu teal, không đổi font.
- Không thêm thư viện animation hay thư viện icon mới.
- Không viết hex cứng trong component. Không dùng emoji làm icon.
- Toàn bộ chữ hiển thị giữ bằng tiếng Việt.
- Không làm vỡ giao diện desktop (Sidebar, dạng bảng) và bản web.
- Chế độ đơn giản (`isSimpleMode`, `useSimpleMode`) vẫn phải hoạt động đúng.

## 6. Kiểm tra trước khi bàn giao
1. `npm run check` và `npm test` đều qua.
2. Chạy trên iOS Simulator, và Android nếu có. Chụp trước / sau cho từng tab, ở 2 trạng thái: tài khoản mới, và tài khoản đã học (đã có từ, có chuỗi ngày).
3. Kiểm tra cả giao diện sáng và tối (Cài đặt > Màu giao diện).
4. Kiểm tra trên màn hẹp 375pt (iPhone SE) và trên màn máy tính.
5. Bật Reduce Motion: không còn animation nào chạy, bố cục không vỡ.
6. Đi qua checklist "Pre-Delivery" trong `SKILL.md`: Visual Quality, Interaction, Light/Dark Mode, Layout, Accessibility.
7. Khi phân vân, tra skill, mỗi truy vấn chỉ một ý:
   ```bash
   S=~/.agents/skills/ui-ux-pro-max/scripts/search.py
   python3 $S "empty state first use" --domain ux -n 3
   python3 $S "badge chip label wraps" --domain ux -n 2
   python3 $S "reduced motion animation" --domain ux -n 2
   python3 $S "success feedback confirmation" --domain ux -n 3
   python3 $S "language learning" --domain color -n 1
   ```

Lưu ý: các truy vấn về "cognitive load" và "primary action" không trả về kết quả phù hợp trong bộ dữ liệu của skill. Vì vậy mục 1.1 và 1.2 dựa trên nguyên tắc UX chung, không dựa trên dữ liệu skill.
