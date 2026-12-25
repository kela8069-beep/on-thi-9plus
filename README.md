# Ôn thi 9+

Web app ôn thi tốt nghiệp THPT ba môn Toán, Hóa, Sinh. HTML, CSS và JavaScript thuần, không cần build. Dữ liệu nằm trong IndexedDB của trình duyệt, không gửi đi đâu.

- `js/exam-format.js`: cấu trúc đề, thang điểm, danh sách chuyên đề
- `js/scoring.js`, `schedule.js`, `stats.js`: chấm điểm, lịch ôn, thống kê và gợi ý hằng ngày
- `js/level.js`: mức độ khó, thời gian dự kiến, cách xếp hạng đề
- `js/views/`: mỗi màn hình một tệp
- `de-tu-soan/`: đề do Claude soạn, tự thêm vào app một lần (`js/built-in.js`). Mỗi đề có tệp `tests/*.check.js` tính lại đáp án
- `js/news.js`: đề mới trên mạng ở `#/de-moi`. App tự đọc danh sách bài của toanmath.com, tailieuonthi.edu.vn, mathvn.com, de.math.vn, tối đa ba giờ một lần, chỉ lưu tên và link
- Đề thiếu đáp án: câu có `unsolved: true`, chưa thi được. Nút "Nhờ Claude giải" tải về `can-giai-<id>.json` (có ảnh từng câu). Claude giải rồi ghi `dap-an/<id>.json` theo `js/solutions.js`, app tự nhận khi mở lại, chỉ điền vào câu còn trống và ghi rõ là Claude giải. Câu sai người dùng tự thêm mà chưa có đáp án cũng vậy: `can-giai-so-loi-sai.json`, trả lời vào `dap-an/so-loi-sai.json`. Giá trị người dùng đã tự đặt không bao giờ bị ghi đè
- `js/views/pick.js`: chọn từng câu trong một đề để luyện, ở `#/chon-cau?id=`
- `cau-kho/`: mỗi môn một câu khó mỗi ngày, `id` là ngày. Lịch `cau-kho-moi-ngay` trong app Claude thêm câu mới, `js/daily.js` đưa vào app. Kiểm tra bằng `perl tests/check-daily.pl`
- `mau/`: đề mẫu, cũng là ví dụ về định dạng đề
- `tests/`: mở `/tests/` trong trình duyệt để kiểm tra phần lõi
- `sw.js`: chạy offline. Khi thêm tệp mới, thêm tên vào `OWN` và tăng số trong `CACHE`

## Định dạng đề

Người dùng tự nhập đề từ PDF hoặc ảnh ở `#/nhap-de`: `js/paper-pages.js` đọc trang và cắt câu, `js/answer-reader.js` tìm đáp án trong file (bảng, danh sách, lời giải, nhiều mã đề), `js/marked-options.js` nhận phương án in màu hoặc gạch chân rồi xóa dấu, `js/answer-key.js` đọc dãy đáp án gõ tay, `js/topic-guess.js` và `js/level-guess.js` đoán chuyên đề và mức khó. Người dùng sửa được tất cả. PDF.js chỉ tải khi cần.

Trong app, mỗi đề là một gói JSON theo định dạng dưới đây. Đề thật để trong `de/`, thư mục này không đưa lên GitHub.

- Đề: `format` (`on-thi-9plus/1`), `id`, `subject` (`toan`, `hoa`, `sinh`), `title`, `source`, `questions`
- Mọi câu: `id`, `part`, `topic` (mã trong `exam-format.js`), `stem`, và nếu có `explain`, `table`, `image` (data URL), `origin` (`goc` hoặc `ai`)
- Độ khó: `level` từ 1 (nhận biết) đến 4 (vận dụng cao), `hard` là một dòng nói khó ở đâu. Câu `truefalse` đặt `level` ở từng ý. Đề chỉ được xếp hạng khi mọi câu đều có mức
- `choice`: `options` gồm 4 phương án, `answer` là `A` đến `D`
- `truefalse`: `statements` gồm 4 ý `{ "text", "answer": true/false, "level" }`
- `short`: `answer` là chuỗi, ví dụ `"0,71"`
- `inImage: true`: cả câu nằm trong `image`, khi đó không cần `stem`, `options` và `text` của từng ý

Công thức viết bằng LaTeX giữa hai dấu `$`, công thức hóa học dùng `\ce{}`.
