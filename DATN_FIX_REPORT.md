# DATN — Báo cáo kiểm thử hồi quy

## 1. Tổng quan

Đối chiếu workspace bằng `git diff 2902585`, `git status` và danh sách tệp chưa được theo dõi. So sánh vòng đời Web Speech với [do-an tại c1b4459](https://github.com/cuongnnpixelz/do-an/blob/c1b4459/src/services/speech.ts) và lấy [DATN tại 2902585](https://github.com/cuongnnpixelz/DATN/tree/2902585) làm mốc tích hợp. So sánh mã nguồn xác nhận Web Speech dùng locale trực tiếp, `continuous = false` và `interimResults = true`. Chưa có phép đo nhận dạng đối chứng bằng âm thanh thật.

Trước lúc sửa, kiểu nghe mặc định Auto và bộ phát hiện im lặng bổ sung làm thay đổi luồng Web Speech cố định. Web từng chờ lượt ESP32 để mở micro hoặc phát avatar, còn firmware dùng một phase cho cả nhận diện, thu, phát loa và TFT. Đợt hồi quy này tìm thêm lỗi lưu lịch sử có thể chặn phát một bản dịch đã tạo thành công.

## 2. Kiến trúc trước và sau

| Thành phần | Trước | Hiện tại |
| --- | --- | --- |
| STT | Auto mặc định, thêm VAD web và có thể hoàn tất sớm | Cấu hình mới dùng `vi-VN`. Locale cố định dùng Web Speech trực tiếp, Auto là lựa chọn riêng, Android dùng plugin native |
| Điều phối web | Micro và avatar phụ thuộc `turn` của ESP32 | Một phiên STT dùng chung, transcript và avatar có vòng đời cục bộ, TFT đồng bộ qua adapter |
| ESP32-S3 | Phase hội thoại điều khiển inference, loa, thu và TFT | Inference chạy riêng. FIFO TTS bảo vệ quyền thu, INMP441 có ID, TFT ưu tiên animation, giao thức v2 công bố trạng thái từng tài nguyên |

## 3. Tệp thay đổi so với DATN 2902585

Đường dẫn web trong bảng tính từ `vietasl-web/vietasl-web/`.

| Nhóm | Tệp |
| --- | --- |
| STT và cài đặt | `src/services/speech.ts`, `src/services/bilingualSpeech.ts`, `src/stores/settingsStore.ts`, `src/components/player/SpeechLanguageSelect.tsx` |
| Điều phối và giao diện | `src/services/conversation.ts`, `src/components/player/HomeInputBar.tsx`, `src/components/player/DialogReply.tsx`, `src/pages/Translator.tsx`, `src/three/CanvasStreamer.ts` |
| Sửa hồi quy lưu lịch sử | `src/stores/translationStore.ts` |
| Test web | `tests/speech.test.ts`, `tests/conversation.test.ts`, `tests/canvasStreamer.test.ts`, `tests/translationStore.test.ts` |
| Firmware | `vietasl_glove_s3/dialog.h`, `glove.cpp`, `speech.cpp`, `vietasl.cpp`, `README.md`, `tests/dialog_test.cpp` |
| Báo cáo | `DATN_FIX_REPORT.md` |

Model 16 từ + NONE, weights, feature extraction, GPIO/I²S, thuật toán ghép câu, dữ liệu huấn luyện, tài nguyên avatar và bộ dịch ASL/VSL giữ nguyên so với mốc. Danh sách thay đổi hiện tại thuộc phạm vi bốn nhiệm vụ.

## 4. Kết quả Nhiệm vụ 01–03

| Yêu cầu | Kết quả kiểm tra |
| --- | --- |
| 01 · Tiếng Việt và English | Test xác minh `vi-VN`/`en-US`, constructor chuẩn và tiền tố WebKit. Mặc định mới là `vi-VN`, giữ lựa chọn đã lưu |
| 01 · Auto và lỗi dịch vụ | Test transcript Việt/Anh hỗn hợp, thiếu cấu hình, API thiếu route, lỗi mạng, timeout và kết quả muộn. Kiểm thử sử dụng endpoint giả lập |
| 01 · Vòng đời STT | Test interim, nhiều final theo thứ tự, phát final một lần, stop, abort, bấm liên tục và lỗi quyền. Web Speech cố định không mở thêm luồng đo âm lượng hoặc timer VAD |
| 01 · Android | Test bridge giả lập xác minh locale và stop. APK mới và micro trên Android chưa được kiểm tra |
| 01 · Câu dài/ngắn và khoảng nghỉ | Test logic giữ phiên khi khoảng lặng kéo dài và tích lũy kết quả. Khả năng thu âm và chất lượng câu thật chưa được đo |
| 02 · Phiên cục bộ | Test một chủ micro, phiên thu sống qua đổi `turn` và mất socket, avatar chạy cục bộ |
| 02 · Đồng bộ | Test ACK đến muộn, trùng callback và turn ID dùng lại trên socket mới. TFT không phát lại avatar cục bộ do ACK đến |
| 03 · Nhận dạng găng và loa | Test host cho inference được phép gia nhập khi INMP441 thu hoặc avatar chạy, hàng đợi FIFO, quyền âm thanh và cooldown. Flex, MPU6050, hiệu chuẩn và loa thật còn chờ |
| 03 · INMP441 và timeout | Test host cho nhận dạng theo ID, từ chối kết quả hết hạn, timeout chờ giọng/thu/API và giữ avatar khi còn frame. PCM, Groq thật và chất lượng VAD còn chờ |
| 03 · Tương thích | Test tích hợp giả lập client v1/v2, boot ID, snapshot cũ, giữ loa, hết hạn và mất kết nối. Cần test bo v1/v2 thật |

## 5. Build và test đã chạy

| Kiểm tra | Trạng thái | Kết quả |
| --- | --- | --- |
| `npm.cmd exec -- tsc --noEmit` | Đã chạy, đạt | TypeScript |
| `npm.cmd test` | Đã chạy, đạt | 93/93 trên 12 tệp, gồm 19 test STT, 15 test hội thoại, 11 test transport và test lỗi lưu lịch sử |
| `npm.cmd run build` | Đã chạy, đạt | Vite production. Có cảnh báo bundle chính vượt 500 kB |
| `nap.ps1 -CompileOnly` | Đã chạy, đạt | ESP32-S3 và Arduino ESP32 core 2.0.14. Flash 2.104.641 B (66%), RAM tĩnh 139.912 B (42%) |
| `tests/dialog_test.cpp` | Đã chạy, đạt | Zig C++11 trên Windows, 5 kịch bản host |
| Android `assembleDebug` | Chưa chạy | Có JBR 21.0.6. Chưa tìm thấy Android SDK Platform 36 và workspace chưa có cấu hình SDK. APK có sẵn là artifact trước đợt kiểm thử |
| Kiểm thử phần cứng và âm thanh | Cần thiết bị thật | Chưa xác minh bo, loa, TFT, phiên bản firmware đang chạy, Android thực tế hay phép đo âm thanh |

## 6. Ma trận giao tiếp A–L

| Mã | Kịch bản | Bằng chứng tự động | Còn cần xác minh |
| --- | --- | --- | --- |
| A | Găng nhận ký hiệu và phát loa độc lập | Test host giữ quyền inference/TTS khi mất kết nối, compile firmware đạt | Pin ngoài, Wi-Fi tắt, Flex/MPU, calibration, Ngọc Huyền/MAX98357A |
| B | Browser → avatar khi không có ESP32 | Test STT, lưu transcript và lệnh phát cục bộ | Thu thật tiếng Việt và Anh |
| C | INMP441 → web | Host và socket giả lập kiểm tra ACK, ID, boot và chống trùng | PCM, VAD và Groq thật |
| D | Găng nhận dạng khi avatar chạy | Host cho nhận dạng trong lượt avatar | Inference, FPS và thứ tự hiển thị trên TFT |
| E | Găng tạo câu trong lúc micro thu | Host giữ TTS trong FIFO, nhả quyền sau thu | Vọng, trễ phát và thứ tự đọc |
| F | Người nói yêu cầu micro khi loa đang phát | Test chặn phiên mới khi loa phát, cooldown hoặc mất trạng thái | Loa thật, mức âm lượng và tiếng vọng |
| G | Mất WS giữa phiên STT browser | Test phiên tiếp tục, giữ transcript và phát | Rút mạng trong phiên thật |
| H | Reconnect hoặc ACK muộn | Test socket cũ, boot/turn cũ, một lệnh phát | Rớt mạng và nối lại với bo thật |
| I | Avatar câu dài | Host mô phỏng 90 s có frame, timeout riêng khi ngưng frame | Animation >20 s tại 0.5x, FPS thật |
| J | API STT lỗi hoặc timeout | Test browser Auto lỗi mạng, timeout và phản hồi muộn, host kiểm tra hạn phiên STT board | Groq/TLS thật và phục hồi sau lỗi |
| K | FIFO đầy hoặc nhiều kết quả | Host kiểm tra FIFO 3 phần tử và đếm bỏ câu, web loại trùng | Tải liên tục trên bo |
| L | Hủy phiên hoặc chuyển trang | Test hủy và bỏ callback cũ. Coordinator không phụ thuộc vòng đời màn hình | Chuyển Trang chủ ↔ Trình dịch khi mở micro, nghe, xử lý hoặc phát |

## 7. Lỗi đã sửa trong đợt hồi quy

- Khi IndexedDB lỗi ghi lịch sử, `translateText` từng từ chối promise sau khi đã có kết quả hợp lệ. Coordinator vì thế báo lỗi dịch và bỏ qua phát avatar. Giờ ứng dụng ghi cảnh báo lưu lịch sử rồi trả kết quả hợp lệ. Test riêng giả lập lỗi quota.
- Bổ sung test Auto nhận thành công, lỗi mạng và timeout có phản hồi muộn. Các ca này kiểm tra giải phóng phiên, tránh dịch trùng và cho phép lần thu mới.

## 8. Các vấn đề còn tồn tại

- Chưa đo WER, cắt câu, latency, FPS hay mức nhớ đỉnh trên thiết bị. Chưa chạy soak test để xác nhận độ ổn định hay loại trừ deadlock trên bo thật.
- Không có APK mới được kiểm tra. Workflow Android hiện nằm trong thư mục ứng dụng lồng nhau, nên không tự chạy khi đẩy repository DATN gốc. Hướng dẫn Android dưới đây dùng Java 21 và Platform 36 theo cấu hình nguồn.
- Firmware cố ý từ chối phát câu mới khi FIFO đầy, để các câu đã nhận giữ thứ tự. Khi INMP441 mất socket, phiên tương ứng hết hiệu lực và kết quả cũ không phát lại sau reconnect.
- Nếu chỉ triển khai thư mục `dist` trên máy chủ tĩnh, Auto Web cần thêm route `/api/hybrid/speech`. Vite dev và preview dùng middleware hiện có.

## 9. Giới hạn tương thích firmware

V1 dùng phase và một lượt từ xa. V2 có trạng thái riêng, boot ID và giữ loa có thời hạn nhưng vẫn duy trì một slot lượt tương thích để đồng bộ với TFT. Web v2 với firmware v1 dùng adapter cũ. Browser vẫn giữ phiên nếu ACK giữ loa bị từ chối hoặc mất. Loa có thể vọng vào đầu câu nếu bắt đầu phát trước khi ESP32 cấp lease. Firmware cũ không công bố trạng thái loa độc lập. Cơ chế luân phiên thu/phát và cooldown 400 ms chưa được xác thực âm học.

## 10. Chạy web, Android và ESP32

Trong `vietasl-web/vietasl-web/`, dùng các lệnh có sẵn.

```powershell
npm.cmd run dev
npm.cmd run build
npm.cmd run preview
```

Mở URL do Vite in ra. Dùng localhost hoặc HTTPS để kiểm tra quyền micro. Cấu hình dịch vụ Auto tại máy chạy app hoặc trong cài đặt theo môi trường.

Để build Android, cấu hình `JAVA_HOME` trỏ tới JDK 21 và Android SDK có Platform 36 qua `ANDROID_HOME` hoặc SDK Location của Android Studio. Từ thư mục ứng dụng, chạy theo thứ tự.

```powershell
npm.cmd run build
npm.cmd exec -- cap sync android
Set-Location android
.\gradlew.bat assembleDebug
```

APK debug nằm ở `android/app/build/outputs/apk/debug/app-debug.apk` tính từ thư mục ứng dụng. Kiểm tra cấp quyền micro và thử hai locale trên thiết bị cài APK mới.

Từ thư mục gốc DATN, xác nhận ESP32-S3 N16R8 và chọn đúng cổng trước khi tự nạp. Thay `COMx` bằng cổng thực tế. Dùng `-NativeUsb` nếu nạp qua cổng USB native.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\vietasl_glove_s3\nap.ps1 -CompileOnly
powershell -NoProfile -ExecutionPolicy Bypass -File .\vietasl_glove_s3\nap.ps1 -Port COMx
```

Mở Serial 115200 baud để kiểm tra dấu hiệu `protocol=2` và log boot. [Hướng dẫn firmware](vietasl_glove_s3/README.md)

## 11. Checklist thủ công và cách đo

- [ ] Chạy A–L với firmware và APK mới. Ghi phiên bản board, trình duyệt, Android, kết nối và trạng thái cấp quyền.
- [ ] Đọc cùng bộ câu Việt, Anh và hỗn hợp trên DATN và do-an. Gồm câu ngắn, câu 8–12 giây và khoảng nghỉ giữa ý. Giữ cùng audio, thiết bị, khoảng cách và môi trường. So các locale cố định trên cả hai bản, ghi riêng kết quả Auto nếu hai bản cung cấp chế độ khác nhau.
- [ ] Ghi `performance.now()` hoặc trace tại nút micro, callback `onStart`, lúc nói xong (đánh dấu bằng audio hoặc `speechend` nếu có), callback final và frame đầu của avatar. Báo median/p95 và số mẫu cho từng đoạn. Với INMP441 dùng mốc VAD kết thúc và log Groq, đối chiếu mốc web theo ID.
- [ ] Lưu transcript trước dịch. Chuẩn hóa giống nhau cho cả hai bản, giữ dấu tiếng Việt, rồi tính WER bằng tổng số thay thế, xóa và chèn chia tổng số từ tham chiếu. Ghi tỷ lệ câu bị cắt, số lượt thiếu kết quả và số lượt có hơn một kết quả chia số lượt thử.
- [ ] Đo FPS TFT theo frame được vẽ trong log `[3D Stream]` hoặc chỉ số `displayedFps` của ACK. Đo với câu dài, 0.5x và lúc Wi-Fi yếu.
- [ ] Ghi `heap_free`, `heap_min`, `PSRAM_free`, stack watermark, clipping và DMA overrun khi chỉ chạy từng tác vụ và khi chạy đồng thời. Lặp trong phiên sử dụng liên tục, ghi số lần reset, rớt kết nối, mất/trùng kết quả và thời gian khôi phục.

## 12. Git và kết luận

Kiểm tra `git diff --check` với CRLF của repository và xác nhận `device.local.h`, `.env.local` cùng firmware `.build` được ignore. Kiểm tra tên tệp theo dõi và quét các mẫu credential phổ biến trong các tệp thay đổi, không in giá trị cấu hình. Các tệp mới `conversation.ts`, `conversation.test.ts`, `translationStore.test.ts`, `dialog_test.cpp` và báo cáo đang có trong workspace và chưa được Git theo dõi. Đợt này không stage, xóa file, commit hoặc push.

**Kết luận sử dụng thực tế** — đủ điều kiện chuyển sang kiểm thử thiết bị có kiểm soát. Chưa đủ bằng chứng để nghiệm thu đưa vào sử dụng thực tế. Cần APK Android mới, xác nhận kết nối và quyền thu/phát trên bo thật, phép đo âm thanh đối chứng với do-an và số liệu ổn định dưới tải.
