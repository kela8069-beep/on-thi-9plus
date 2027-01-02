# Ôn thi 9+

Web app ôn thi tốt nghiệp THPT bốn môn Toán, Lý, Hóa, Sinh. HTML, CSS và JavaScript thuần, không cần build. Dữ liệu nằm trong IndexedDB của trình duyệt, không gửi đi đâu.

- `js/exam-format.js`: cấu trúc đề, thang điểm, danh sách chuyên đề
- `js/scoring.js`, `schedule.js`, `stats.js`: chấm điểm, lịch ôn, thống kê
- `js/suggest.js`, `js/views/next-exams.js`: mục Đề nên làm ở trang Hôm nay. Môn ít làm đề trong hai tuần lên trước, kèm một chuyên đề cần luyện. Sức làm bài tính từ điểm và độ khó của ba đề gần nhất (7,75 ở đề 9+ hơn 7,75 ở đề 7+), đề sau khó hơn sức đó một chút và không vượt đề khó nhất vừa làm quá một bậc nhỏ
- `js/effort.js`: điểm hiệu quả của từng câu và của một ngày, thang 1000, một nửa cho số lượng, một nửa cho chất lượng. Câu khó (8+, 9+, có sao), dạng hay sai và dạng mới được nhiều điểm như nhau, dạng đã đúng nhiều lần liền thì ít dần, làm sai được nửa phần chất lượng. Các số nằm ở `POINTS`. Điểm tính lại từ bài đã lưu, không lưu riêng, không liên quan điểm thi. `js/effort-view.js`: đồng xu điểm và hiệu ứng, `js/views/effort-panel.js`: khung ở trang Hôm nay. Khi đang làm bài tính giờ thì không hiện, xong mới hiện ở trang kết quả
- `js/day-plan.js`, `js/views/plan-panel.js`: lịch học của một ngày, tính từ bài làm của các ngày trước nên lịch xem buổi tối cũng là lịch sáng hôm sau. Điểm hiệu quả của ngày học gần nhất quyết định cần gì: ít câu thì thêm một đề, nhiều câu quen thì luyện dạng hay sai, học rất nhiều thì nhẹ lại. Dạng và đề lấy từ `js/suggest.js`
- `js/level.js`: mức độ khó, thời gian dự kiến, cách xếp hạng đề: số điểm trên thang 10 mà người ở mức 8 thường mất ở đề đó. `js/level-guess.js`: đoán mức của câu từ nội dung câu hỏi, Toán và Sinh có quy tắc riêng ở `js/level-maths.js`, `js/level-biology.js`. Số thứ tự câu chỉ dùng khi câu là ảnh không đọc được chữ, và không bao giờ dùng để xếp các ý Đúng/Sai
- `js/rank.js`: độ khó của từng câu với riêng người dùng, từ 0 đến 1, tính từ chuyên đề, dạng câu và mức hay sai, các lần làm câu đó, thời gian làm và dấu sao. Dùng cho danh sách câu khó, thứ tự ôn lại và cách chọn câu luyện
- `js/star.js`, `js/off.js`: dấu sao cho câu khó, và câu người dùng bỏ qua, không tính điểm. Mỗi dấu là một dòng cài đặt `star/<mã câu>` hoặc `off/<mã câu>` (`js/flags.js`) nên đồng bộ và sao lưu được. Bài làm đã lưu giữ nguyên, các trang đọc qua `countedWork`, `countedCards`, `countedPacks` nên lúc nào cũng bấm tính điểm lại được
- `js/views/`: mỗi màn hình một tệp. Sổ lỗi sai (`mistakes.js`, `#/loi-sai`) chia theo dạng câu (`dang`), trong mỗi dạng chia câu chưa ghi và đã ghi lý do (`xem`). Nút "Xóa nhiều câu" xóa theo từng đợt đã thêm: cùng ngày, cùng môn, cùng đề hoặc file (`lotsOf` trong `js/card.js`)
- `js/note-field.js`: lý do sai, ghi chú và ảnh của một câu, tự lưu khi gõ. Ghi ngay ở trang kết quả hoặc sau khi ôn lại, hiện trên đầu câu khi làm lại (thi thử thì không). `js/views/notes.js`: mọi ghi chú theo môn và chuyên đề ở `#/ghi-chu`
- `js/gone.js`: xóa câu khỏi sổ lỗi sai, ở trang kết quả, trong sổ, hoặc ngay sau khi ôn xong một câu (`js/views/review.js`). Các lần đã ôn của câu đó được giữ ở dòng cài đặt `gone/<mã câu>`, nên số câu đã ôn trong ngày, chuỗi ngày học và cách xếp câu khó vẫn đúng. Hai máy xóa khác câu thì đồng bộ cộng lại
- "Báo lỗi câu này": `js/fix-question.js` hỏi câu bị lỗi gì. Ảnh sai thì `js/question-again.js` tìm lại câu trong file gốc và cắt lại, `js/pictures.js` thay ảnh ở đề, sổ lỗi sai và bài đang làm. Đáp án sai thì sửa ở `#/nhap-de?id=&cau=`, `gradeAgain` trong `js/runs.js` chấm lại các bài đã làm. File gốc của đề tự nhập và file đáp án nằm trên máy đó (`js/originals.js`, `js/own-db.js`), các đề tách từ một file dùng chung, không vào sao lưu và đồng bộ. Đề trong kho không kèm file gốc
- `js/file-pages.js`, `js/views/original.js`: xem file gốc của đề ở `#/file-goc?id=`, mở bằng nút File gốc ở Luyện đề và trang kết quả. Máy chưa có file thì chọn file một lần, app giữ lại trên máy đó
- `de-tu-soan/`: đề do Claude soạn, tự thêm vào app một lần (`js/built-in.js`). Mỗi đề có tệp `tests/*.check.js` tính lại đáp án
- `de-chung/`: đề chủ app chia sẻ công khai, ai mở app cũng tự có. Chép tệp từ nút Chia sẻ vào đây (đổi đuôi thành .json), thêm dòng `{ "id", "path" }` vào `danh-sach.json` rồi đẩy lên
- `kho-de/`: kho đề công khai ở `#/kho-de`, chỉ tải khi người dùng bấm Thêm (`js/store.js`). Tệp đặt tên `<id>.json`, mỗi đề một dòng trong `danh-sach.json`. Đáp án do Claude giải, riêng `hoa-tinh-hoa-01` lấy từ bản viết tay của thầy. Trong `danh-sach.json`, `rev` tăng một mỗi lần sửa ảnh của đề (tệp đề ghi cùng số), `levels` là mức của từng câu (câu Đúng/Sai bốn số), `rating` là mức của đề. Máy đã thêm đề tự nhận ảnh và mức mới (`js/repair.js`)
- `js/paper-source.js`: đọc nơi ra đề từ tên đề, tô đậm nơi nằm trong danh sách `closePlaces` (người dùng sửa được), gộp các trang cùng đăng một đề
- `js/subject-guess.js`, `js/move-exam.js`: nhận môn của đề từ nội dung câu hỏi; chuyển đề đã lưu sang môn khác, kèm bài làm và câu sai của đề đó
- `js/run-clock.js`: đồng hồ làm bài, chỉ chạy khi bài đang mở trước mặt
- `js/open-runs.js`: các bài đang làm dở, mỗi bài một dòng cài đặt `open/<mã bài>`, chỉ ghi mã câu chứ không chép nội dung câu. Hai máy cùng làm một bài thì từng câu lấy câu trả lời sau cùng. `js/open-box.js`: khung "Làm tiếp" đầu trang Hôm nay và danh sách ở Luyện đề, Lịch sử. `js/begin-exam.js`: hỏi làm tiếp hay làm lại khi đề đó đang làm dở
- `js/news.js`: đề mới trên mạng ở `#/de-moi`. App tự đọc danh sách bài của toanmath.com, tailieuonthi.edu.vn, mathvn.com, de.math.vn, dethi247.com, huongnghiep.hocmai.vn (môn nào năm nay còn ít đề thì hiện thêm đề năm học trước), tối đa ba giờ một lần, chỉ lưu tên và link
- Đề thiếu đáp án: câu có `unsolved: true`, chưa thi thử được nhưng luyện theo chuyên đề hoặc chọn câu vẫn có. Bài làm nằm ở `waiting` của bài đó, ngoài mọi điểm và thống kê; `gradeWaiting` trong `js/runs.js` chấm khi đề có đáp án. Nút "Điền đáp án" mở lại đề ở `#/nhap-de?id=` để điền. Câu sai người dùng tự thêm mà chưa có đáp án thì lọc ở Sổ lỗi sai (`tt=thieu`) rồi bấm Sửa
- `js/exam-kind.js`: đoán loại đề (giữa kì, cuối kì, khảo sát) từ tên đề, dùng cho ô lọc ở trang Luyện đề
- `js/views/pick.js`: chọn từng câu trong một đề để luyện, ở `#/chon-cau?id=`
- `js/history.js`, `js/views/history.js`: lịch sử làm đề ở `#/lich-su`, lọc theo môn, loại bài, tên đề hoặc một đề (`?de=`)
- `js/schedule.js`: ôn sau 1, 3, 7, 21 ngày, tự rút ngắn khi gần thi, 21 ngày cuối đưa cả câu đã thuộc trở lại một lần. `js/review-queue.js`: chọn câu ưu tiên, mặc định 15 câu mỗi ngày
- `js/reminder.js`: lịch nhắc mỗi ngày qua ứng dụng Lịch, app không có máy chủ nên không tự gửi thông báo khi đang đóng
- `js/progress.js`: tổng điểm theo ngày của các môn đang chọn, mỗi môn là trung bình 5 đề đầy đủ gần nhất; trang `#/tien-bo`
- `js/insights.js`: số liệu cho các biểu đồ. `js/views/home-charts.js` ở trang Hôm nay: điểm 8 đề gần nhất của từng môn, số câu mỗi môn trong 30 ngày, chuyên đề mất nhiều điểm nhất trong 60 ngày. `js/views/progress-charts.js` ở trang Tiến bộ: tỉ lệ điểm đạt theo mức khó, thời gian mỗi câu so với dự kiến, số câu sai đã sửa được
- `js/chosen.js`: các môn người dùng chọn ở Cài đặt, mặc định Toán, Hóa, Sinh. Môn không chọn bị ẩn, dữ liệu vẫn giữ
- `js/exam-time.js`: hỏi có tính giờ hay không khi làm cả đề, và đặt số phút. Không tính giờ thì đó là bài luyện với cả đề (`untimed`): xem được đáp án từng câu, không vào điểm trung bình. Tính giờ mà quá giờ chuẩn vẫn chấm nhưng cũng không tính vào tổng điểm
- `js/views/grade.js`, `js/paper-work.js`: chấm bài làm trên giấy ở `#/cham-bai`. App chỉ đọc chữ viết tay trong file đáp án khi nhập đề (xem `js/hand-marks.js`): ở đây người dùng gõ đáp án, hoặc gửi ảnh cho Claude rồi dán câu trả lời. Đề có trong app thì câu sai vào sổ lỗi sai như thi thử; đề ngoài app thì mỗi câu giữ `place`, `right`, thêm vào sổ bằng ảnh qua `#/them-loi?bai=&cau=`
- `js/exam-format.js`: các môn. Môn có `isSchool` (Sử, Địa, KTPL, Tin, Công nghệ) chỉ để ôn giữa kì, cuối kì: không vào tổng điểm, không có đề mới trên mạng
- `js/publish.js`: chủ app đưa đề lên `de-chung/` hoặc `kho-de/` ngay từ nút Chia sẻ, và gỡ xuống ở `#/dua-de`. Cần mã truy cập ghi được kho này, mã chỉ nằm trên máy đó
- `js/share.js`: gửi một đề cho người khác bằng tệp, không kèm điểm. Điện thoại dùng đuôi .txt vì bảng chia sẻ không nhận .json. Nhập tệp không ghi đè đề đã có
- `js/effects.js`: khoanh đỏ, dấu tick, pháo giấy; `js/day-grid.js`: mỗi ô một ngày đến kỳ thi, tô mực ngày có học. Máy bật giảm chuyển động thì tắt hết hiệu ứng
- Đề mới: `foundAt` là lúc app tìm thấy, `newsSeen` là lần xem gần nhất của từng môn
- `cau-kho/`: câu khó tự soạn, `id` là ngày viết, `js/daily.js` đưa vào app để luyện theo chuyên đề. Từ 28/12/2026 không thêm câu mới. Kiểm tra bằng `perl tests/check-daily.pl`
- `style.css`: toàn bộ giao diện, màu là biến ở đầu tệp, có bản sáng và bản tối. `js/icons.js`: các hình nhỏ, `js/small-charts.js`: các biểu đồ nhỏ (vòng điểm, đường điểm, vòng phân bổ, cột điểm) và chú thích khi chạm vào
- `mau/`: đề mẫu, cũng là ví dụ về định dạng đề
- `tests/`: mở `/tests/` trong trình duyệt để kiểm tra phần lõi
- `sw.js`: lưu cả app trên máy và mở từ đó, nên vẫn vào được khi mất mạng hoặc khi có sóng mà mạng không trả lời. Mỗi lần mở chỉ hỏi máy chủ số trong `CACHE`, chờ nhiều nhất 1,5 giây. Vì vậy mỗi lần sửa app phải tăng số đó, không thì các máy giữ bản cũ. Khi thêm tệp mới, thêm tên vào `OWN`. Các danh sách `.json` thì lần nào cũng lấy bản mới. Ở `localhost` và `127.0.0.1` app luôn lấy file từ máy chủ, muốn thử phần này thì mở bằng tên khác, ví dụ `on-thi.localhost`
- `js/start-check.js`: chạy trước app. GitHub Pages cho trình duyệt giữ file 10 phút, nên sau khi cập nhật có thể lẫn file cũ và mới làm app trống. Tệp này tải lại mọi file một lần, vẫn không được thì hiện nút Tải lại
- `js/sync.js`: đồng bộ các máy của một người qua kho GitHub riêng tư của họ (`#/dong-bo`), so ba bên bằng giờ sửa cuối (`js/sync-plan.js`). `js/git-hub.js` ghi mọi thay đổi trong một commit, máy kia ghi trước thì đọc lại rồi gộp. Bài đang làm dở nằm ở tệp riêng `dang-lam.json`, nên khi chỉ có câu trả lời mới thì mỗi lượt gửi rất ít, tối đa 45 giây một lượt. Mã truy cập chỉ nằm trong IndexedDB của máy, không vào tệp sao lưu và không vào kho này
- `js/clean-text.js`: sửa chữ dán từ nơi khác (dấu rời, font TCVN3, VNI, Symbol, chữ kiểu toán học, `\( \)`)
- `js/backup.js`: khôi phục là gộp, mục nào sửa sau thì giữ (`updatedAt`, `at`). Bài đang làm dở cũng đi theo tệp
- `js/paper-parts.js`: chia câu vào ba phần theo số in trên đề, tìm câu bị sót

## Định dạng đề

File đáp án khoanh tay: `js/pen-marks.js` tìm vòng khoanh quanh A, B, C, D; `js/hand-marks.js` tìm chữ Đ, S cạnh a) b) c) d) và số sau "Đáp số", `js/margin-marks.js` tìm số ghi ở lề cạnh "Câu 25", `js/hand-ink.js` tách nét của một số khỏi vòng khoanh và dòng tính, `js/hand-numbers.js` ghép các nét thành số có dấu trừ, dấu phẩy, `js/hand-letters.js` nhận từng chữ bằng mạng nhỏ. Trọng số ở `js/hand-weights.js`: Đ, S học từ nét vẽ bằng máy, chữ số học thêm từ khoảng 1.500 chữ số thầy cô viết trên file đáp án (chỉ giữ trọng số, không giữ ảnh). Số nào không rõ thì để trống và hiện ảnh đáp án của câu đó.

Đáp án viết ngay trên đề: `js/same-paper.js` dò từng dòng chữ của đề trên file đáp án để biết mỗi câu nằm ở đâu, kể cả khi bút che mất "Câu 25" hay các câu bị giãn ra. Nút "Quét lại file đáp án" (`lookAtKey` trong `js/views/import.js`) soi kỹ các trang đáp án rồi ghép lại với đề theo chỗ tách hiện tại; câu người dùng tự điền và đáp án in sẵn trong file thì giữ nguyên.

Người dùng tự nhập đề từ PDF, Word (.docx) hoặc ảnh ở `#/nhap-de`: `js/paper-pages.js` đọc trang và cắt câu, `js/word-file.js` vẽ file Word thành trang (`js/word-math.js` cho công thức, `js/metafile.js` cho hình WMF và EMF cũ), `js/answer-reader.js` tìm đáp án trong file (`js/key-signs.js` đọc từng dòng, `js/key-tables.js`, `js/key-rows.js`, `js/key-columns.js` đọc bảng, `js/key-solutions.js` đọc lời giải, `js/key-grid.js` dò ô trong bảng chụp ảnh, `js/number-reader.js` đọc số in thành hình), `js/key-proof.js` cắt ảnh đúng chỗ ghi đáp án, `js/marked-options.js` nhận phương án in màu, gạch chân hoặc được khoanh bút màu (`js/pen-marks.js`) rồi xóa dấu, `js/paper-files.js` xếp các file chọn cùng lúc (đề nào đi với đáp án nào, một file nhiều đề), `js/photo-text.js` đọc chữ in trong ảnh ngay trên máy (Tesseract, khoảng 5 MB, tải lần đầu), `js/crop.js` là khung cắt ảnh, `js/answer-pad.js` là phiếu bấm đáp án, `js/answer-key.js` đọc dãy đáp án gõ tay, `js/topic-guess.js` và `js/level-guess.js` đoán chuyên đề và mức khó. Người dùng sửa được tất cả. Nút "Quét lại file" (`lookCloser` trong `js/paper-pages.js`, `js/closer-look.js`) đọc từng trang thêm một lần như đọc ảnh, ghép với chữ có sẵn trong file rồi tách lại. PDF.js chỉ tải khi cần. Android gửi file thẳng vào app qua `share_target` trong `manifest.webmanifest`, `sw.js` nhận file rồi mở `#/nhap-de?nhan=1`. Lời giải: file gõ máy thì cắt phần dưới "Lời giải", "Hướng dẫn giải"; bài viết tay thì cắt cả câu nếu có ghi chú ngoài vòng khoanh (`cutSolutions`), lưu ở `explainImage`.

Chuyển mục không mất chỗ đang làm: `js/places.js` giữ nguyên màn hình của từng mục. Màn hình có việc dở (nhập đề, thêm câu sai, ôn lại…) phải gọi `leaveTo` khi lưu xong, nút Hủy có `data-cancel`.

Đề không theo cấu trúc 764 (chỉ một dạng câu, hoặc số câu khác): `fitParts` trong `js/paper-parts.js` xem từng câu có A–D, có a–d hay không có lựa chọn, cùng dòng chữ sau "PHẦN I, II, III", rồi chia lại các phần. Đề đúng cấu trúc thì giữ nguyên. Người dùng đổi được bằng nút "Dạng câu của đề". Câu nào không đọc được đáp án hoặc đọc không chắc thì phải kèm ảnh nguyên đáp án của câu đó trong file, lưu vào `explainImage`, xem được khi luyện, trong kết quả và khi điền đáp án.

Thêm câu sai từ file ở `#/them-loi` dùng lại trang nhập đề (`toBook` trong `js/views/import.js`). File gom câu từ nhiều đề thì từng câu được đọc riêng (`areCollected`, `collectedParts`, `findInEach`), người dùng tick câu cần lưu, `cardFrom` trong `js/card.js` biến mỗi câu thành một thẻ có ảnh câu hỏi, đáp án và `answerImage`.

Nhập đề khi app bị ẩn: `js/keep-going.js` cho PDF.js vẽ tiếp lúc app chạy nền và giữ màn hình sáng khi đang đọc. `js/unfinished.js` giữ file đang nhập trong một IndexedDB riêng (không vào sao lưu, đồng bộ) đến khi lưu hoặc hủy, mở lại app thì đọc tiếp; quá hai lần không xong thì bỏ.

Trong app, mỗi đề là một gói JSON theo định dạng dưới đây. Đề thật để trong `de/`, thư mục này không đưa lên GitHub.

- Đề: `format` (`on-thi-9plus/1`), `id`, `subject` (`toan`, `ly`, `hoa`, `sinh`, `su`, `dia`, `ktpl`, `tin`, `cn`), `title`, `source`, `questions`
- Mọi câu: `id`, `part`, `topic` (mã trong `exam-format.js`), `stem`, và nếu có `explain`, `table`, `image` (data URL), `origin` (`goc` hoặc `ai`)
- Độ khó: `level` từ 1 đến 4, app hiện là Cơ bản, 7+, 8+, 9+ (nhận biết, thông hiểu, vận dụng, vận dụng cao), `hard` là một dòng nói khó ở đâu. Câu `truefalse` đặt `level` ở từng ý. `guessed`: mức do app đoán, `byWords`: đoán từ nội dung. Đề chỉ được xếp hạng khi mọi câu đều có mức
- `choice`: `options` gồm 4 phương án, `answer` là `A` đến `D`
- `truefalse`: `statements` gồm 4 ý `{ "text", "answer": true/false, "level" }`
- `short`: `answer` là chuỗi, ví dụ `"0,71"`
- `inImage: true`: cả câu nằm trong `image`, khi đó không cần `stem`, `options` và `text` của từng ý
- `printed`: chỉ có ở đề tổng hợp nhiều phần, ghi câu đó nằm ở phần nào, số câu in trên giấy và mấy chữ đầu, để thêm file đáp án về sau vẫn khớp đúng câu (`js/key-rows.js`)

Công thức viết bằng LaTeX giữa hai dấu `$`, công thức hóa học dùng `\ce{}`.
