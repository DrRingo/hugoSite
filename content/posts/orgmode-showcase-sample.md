---
title: "Kiến trúc Tri thức trong Org-mode: Từ Phép biến phân đến Hệ thống Tương tác"
author: ["Ringo Stark"]
publishDate: 2026-12-06T10:30:00+07:00
tags: ["orgmode", "clojure", "math", "interactive", "showcase"]
categories: ["shell"]
draft: false
enableLaTeX: true
featured_image: "/assets/images/posts/lisp-dsl.png"
---

<span class="newthought">Trong truyền thống lập trình văn học</span>, văn bản không chỉ là bề mặt tĩnh để đọc xuôi dòng mà là một cấu trúc biểu diễn tri thức thống nhất.


<p class="lead">
Bài viết mẫu này tổng hợp đầy đủ các đối tượng học thuật của Org-mode (từ điển thuật ngữ, chỉ mục, trích dẫn, ghi chú lề, công thức KaTeX, sơ đồ TikZ dạng inline lẫn display, khuông nhạc dạng inline kèm trình phát âm thanh lẫn display) cùng toàn bộ thành phần tương tác mở rộng gồm `keypoint`, `tabs`, `recall`, `triage`, `checklist`, `quiz` và biểu mẫu `bb-form` ở cả hai chế độ `:run local` và `:run server`.
</p>

{{< keypoint title="Ba trụ cột của một văn bản học thuật sống" tone="calm" badge="Cốt lõi" >}}
-   **Tính đơn nguồn:** Toàn bộ văn bản, công thức và mã tương tác cùng xuất phát từ {{< abbr id="ssot" short="SSOT" long="Nguồn sự thật duy nhất (Single Source of Truth)" mode="auto" >}}, biên dịch tự động ra HTML và LaTeX ({{< cite key="knuth1984literate" label="Knuth, 1984" full="Knuth, Donald E. (1984). Literate Programming. The Computer Journal, 27(2):97–111" url="https://doi.org/10.1093/comjnl/27.2.97" >}}).
-   **Ngữ nghĩa khai báo:** Thay vì chèn mã giao diện rời rạc, tác giả diễn đạt bằng {{< abbr id="dsl" short="DSL" long="Ngôn ngữ chuyên biệt theo miền (Domain-Specific Language)" mode="auto" >}} ngay trong Org-mode với {{< gls id="literate_prog" term="Tư duy bất khả quy" desc="Phương pháp lập trình văn học (Literate Programming) của Donald Knuth: viết mã nguồn đan xen chặt chẽ với văn xuôi giải thích, định nghĩa và chứng minh dành cho người đọc trước khi biên dịch cho máy chạy." >}}.
-   **Đối thoại với người đọc:** Độc giả vừa tra cứu {{< gls id="rete" term="Thuật toán Rete" desc="Thuật toán đối khớp mẫu hiệu năng cao do Charles Forgy đề xuất cho các hệ suy diễn luật (Production Systems), giúp đánh giá nhanh các điều kiện rẽ nhánh mà không phải quét lại toàn bộ tri thức mỗi bước." >}} qua tooltip tại chỗ, vừa tự kiểm chứng nhận thức qua trắc nghiệm và biểu mẫu {{< abbr id="edn" short="EDN" long="Ký hiệu dữ liệu mở rộng (Extensible Data Notation)" mode="auto" >}}.
{{< /keypoint >}}


## 1. Nguyên lý tối giản từ Toán học đến Cấu trúc Dữ liệu {#1-dot-nguyên-lý-tối-giản-từ-toán-học-đến-cấu-trúc-dữ-liệu}

Khi Leonhard Euler đặt nền móng cho phép tính biến phân ({{< cite key="euler1744variational" label="Euler, 1744" full="Euler, Leonhard (1744). Methodus inveniendi lineas curvas maximi minimive proprietate gaudentes. Lausanne & Geneva: Marcum-Michaelem Bousquet" url="" >}}), ông chỉ ra rằng thế giới tự nhiên vận hành theo {{< gls id="least_action" term="Nguyên lý tác dụng cực tiểu" desc="Nguyên lý nền tảng của giải tích biến phân do Euler và Lagrange phát biểu: quỹ đạo tự nhiên của một hệ vật lý là đường đi làm cho phiếm hàm tác dụng đạt giá trị dừng." >}}{{< idx key="Toán biến phân" sub="Nguyên lý tác dụng cực tiểu" slug="toan-bien-phan-nguyen-ly-tac-dung-cuc-tieu" text="" >}}. Với một hệ có hàm Lagrange \\(L(q, \dot{q}, t)\\), điểm cực trị hình học {{< tikz src="/assets/tikz/tikz-9f43831b5a186cf9c9347d9728ee11151b8aba86.svg" mode="inline" baseline="-0.3ex" >}} trên đường đi thực sự thỏa mãn phương trình Euler–Lagrange{{< sidenote type="sn" title="" mark="" >}}Phương trình vi phân bậc hai này đảm bảo biến phân bậc nhất của tích phân tác dụng $S = \int L dt$ triệt tiêu dọc theo đường đi cực trị.{{< /sidenote >}}:

\\[ \frac{\partial L}{\partial q} - \frac{d}{dt}\left(\frac{\partial L}{\partial \dot{q}}\right) = 0 \\]

Điều tương tự xảy ra trong kỹ nghệ phần mềm: nếu tri thức được giữ tại một nguồn gốc gọn nhẹ theo tư tưởng {{< abbr id="ssot" short="SSOT" long="Nguồn sự thật duy nhất (Single Source of Truth)" mode="auto" >}}{{< idx key="Kiến trúc tri thức" sub="Single Source of Truth" slug="kien-truc-tri-thuc-single-source-of-truth" text="" >}}, ta giảm thiểu tối đa entropy của việc bảo trì tài liệu{{< sidenote type="def" title="Entropy tài liệu" mark="" >}}Mức độ sai lệch tích tụ khi cùng một sự thật chuyên môn bị sao chép thủ công sang nhiều định dạng khác nhau.{{< /sidenote >}}.

> "Hãy tập trung mô tả chương trình cho con người hiểu thay vì chỉ ra lệnh cho máy tính thực thi." — Donald E. Knuth ({{< cite key="knuth1984literate" label="Knuth, 1984" full="Knuth, Donald E. (1984). Literate Programming. The Computer Journal, 27(2):97–111" url="https://doi.org/10.1093/comjnl/27.2.97" >}})


## 2. Sơ đồ kiến trúc biên dịch &amp; Tham chiếu chéo {#2-dot-sơ-đồ-kiến-trúc-biên-dịch-and-tham-chiếu-chéo}

Quan sát {{< crossref target="fig:ssot-flow" label="hình 1" title="Đường ống biên dịch từ Org-mode SSOT sang HTML tĩnh và widget tương tác" kind="ref" >}} ({{< crossref target="fig:ssot-flow" label="Đường ống biên dịch từ Org-mode SSOT sang HTML tĩnh và widget tương tác" title="" kind="nameref" >}}) để hình dung đường đi của một khối dữ liệu từ văn bản Org thuần sang các thành phần web tương tác:

{{< tikz src="/assets/tikz/tikz-29d77d1401eb1c29300e2eff260e64da40927bca.svg" id="fig:ssot-flow" caption="Đường ống biên dịch từ Org-mode SSOT sang HTML tĩnh và widget tương tác" ord="1" mode="figure" >}}

Trong ngôn ngữ Clojure ({{< cite key="hickey2008clojure" label="Hickey, 2008" full="Hickey, Rich (2008). The Clojure Programming Language. In Proceedings of the 2008 Symposium on Dynamic Languages" url="https://doi.org/10.1145/1408681.1408682" >}}), cấu trúc dữ liệu bất biến đóng vai trò tương tự một phương trình bảo toàn{{< idx key="Lập trình hàm" sub="Cấu trúc bất biến" slug="lap-trinh-ham-cau-truc-bat-bien" text="" >}}. Dưới đây là đoạn {{< abbr id="edn" short="EDN" long="Ký hiệu dữ liệu mở rộng (Extensible Data Notation)" mode="auto" >}} kết hợp cùng hàm Clojure đơn giản minh họa cách khai báo luật kiểm tra:

```clojure
(defn describe-flow
  "Tổng hợp trạng thái kiểm chứng của tài liệu học thuật."
  [{:keys [glossary? citations? widgets?]}]
  {:valid? (and glossary? citations?)
   :mode   (if widgets? :interactive :static)})
```

Bảng đối chiếu ngắn các khối mở rộng chuẩn thường dùng{{< sidenote type="sinfo" title="Thông tin" mark="" >}}Mọi widget đều tự tải Alpine.js theo nhu cầu qua Hugo Page Store; những bài viết thuần chữ không gánh thêm JS.{{< /sidenote >}}:

| Khối Org-mode  | Vai trò hiển thị              | Trạng thái trên trang            |
|----------------|-------------------------------|----------------------------------|
| `#+BEGIN_tikz` | Sơ đồ vector SVG kèm phóng to | Tự động biên dịch SVG            |
| `#+BEGIN_tabs` | Chuyển đổi góc nhìn so sánh   | Tương tác tại chỗ                |
| `#+BEGIN_quiz` | Tự kiểm tra có giải thích     | Phản hồi đúng/sai ngay           |
| `#+BEGIN_form` | Biểu mẫu dữ liệu EDN / luật   | Hỗ trợ toàn trang hoặc từng bước |


## 3. Hòa âm số học &amp; Tỷ lệ Pythagoras (Inline &amp; Display Music) {#3-dot-hòa-âm-số-học-and-tỷ-lệ-pythagoras--inline-and-display-music}

Từ thời Pythagoras, tỷ lệ quãng âm hoàn hảo \\(2:1\\) (quãng tám) và \\(3:2\\) (quãng năm) là cầu nối đẹp đẽ nhất giữa số học và mỹ học{{< sidenote type="swarn" title="Cảnh báo" mark="" >}}Tỷ lệ tần số hợp âm trưởng 4 : 5 : 6 là ví dụ kinh điển của sự hài hòa số học trong âm thanh.{{< /sidenote >}}. Ngay trong một câu văn xuôi, tác giả có thể chèn mô-típ mở đầu có nút nghe trực tiếp {{< music svg="/assets/music/motif_34681769.svg" audio="/assets/music/motif_34681769.mp3" id="motif_34681769" mode="inline" >}} đi cùng quãng trầm khóa Fa {{< music svg="/assets/music/motif_8fc40004.svg" audio="" id="motif_8fc40004" mode="inline" >}}, trước khi trình bày bản nhạc đầy đủ bên dưới:

{{< music svg="/assets/music/c-major-triad.svg" audio="/assets/music/c-major-triad.mp3" caption="Hợp âm rải Đô trưởng minh họa tỷ lệ quãng hài hòa" id="score:c-major-triad" mode="figure" >}}


## 4. Khối so sánh &amp; Ghi nhớ chủ động {#4-dot-khối-so-sánh-and-ghi-nhớ-chủ-động}

Dưới đây là bảng đối chiếu ba hướng tiếp cận lưu trữ tri thức{{< idx key="Org-mode" sub="Từ điển & Chỉ mục" slug="org-mode-tu-dien-chi-muc" text="" >}} và thẻ ôn tập nhanh:

{{< tabs id="tb-1876b434" title="So sánh ba mô hình biểu diễn tri thức" badge="" >}}
<script type="application/json" x-ref="data">{"id":"tb-1876b434","tabs":[{"label":"Org-mode SSOT","html":"<p>\nLưu trữ văn bản, công thức, mã nguồn và biểu mẫu trong một tệp nguồn duy nhất; kiểm soát chặt cú pháp khi export sang nhiều định dạng khác nhau.<\/p>"},{"label":"Markdown thuần túy","html":"<p>\nNhẹ và phổ biến, nhưng thiếu cơ chế tích hợp sẵn cho từ điển thuật ngữ, chỉ mục đa cấp và xác thực schema lúc biên dịch.<\/p>"},{"label":"Biểu mẫu JSON rời","html":"<p>\nDễ tích hợp với frontend truyền thống nhưng tách rời khỏi lập luận chuyên môn bằng chữ, dễ phát sinh độ vênh phiên bản theo thời gian.<\/p>"}]}</script>
<noscript><section><h4>Org-mode SSOT</h4><div><p>
Lưu trữ văn bản, công thức, mã nguồn và biểu mẫu trong một tệp nguồn duy nhất; kiểm soát chặt cú pháp khi export sang nhiều định dạng khác nhau.</p></div></section>
<section><h4>Markdown thuần túy</h4><div><p>
Nhẹ và phổ biến, nhưng thiếu cơ chế tích hợp sẵn cho từ điển thuật ngữ, chỉ mục đa cấp và xác thực schema lúc biên dịch.</p></div></section>
<section><h4>Biểu mẫu JSON rời</h4><div><p>
Dễ tích hợp với frontend truyền thống nhưng tách rời khỏi lập luận chuyên môn bằng chữ, dễ phát sinh độ vênh phiên bản theo thời gian.</p></div></section></noscript>
{{< /tabs >}}

{{< recall id="rc-5ad81767" title="Ôn tập nhanh: Khái niệm nền tảng" badge="Tự kiểm tra" >}}
<script type="application/json" x-ref="data">{"id":"rc-5ad81767","items":[{"q":"Vì sao trong biểu diễn tri thức kiểu Clojure lại ưu tiên EDN hơn JSON cho biểu mẫu học thuật?","aHtml":"<p>\nVì định dạng EDN hỗ trợ trực tiếp keyword, symbol và vector biểu thức điều kiện mà không cần chuỗi lồng phức tạp.<\/p>"},{"q":"Lợi thế lớn nhất của thuật toán Rete khi chạy các bộ câu hỏi rẽ nhánh phức tạp là gì?","aHtml":"<p>\nĐồ thị đối khớp chỉ cập nhật những nút phụ thuộc vào dữ kiện vừa thay đổi thay vì duyệt lại toàn bộ tập luật ở mỗi bước hỏi.<\/p>"}]}</script>
<details class="org-recall-details">
<summary>Vì sao trong biểu diễn tri thức kiểu Clojure lại ưu tiên EDN hơn JSON cho biểu mẫu học thuật?</summary>
<div class="org-recall-answer"><p>
Vì định dạng EDN hỗ trợ trực tiếp keyword, symbol và vector biểu thức điều kiện mà không cần chuỗi lồng phức tạp.</p></div>
</details>
<details class="org-recall-details">
<summary>Lợi thế lớn nhất của thuật toán Rete khi chạy các bộ câu hỏi rẽ nhánh phức tạp là gì?</summary>
<div class="org-recall-answer"><p>
Đồ thị đối khớp chỉ cập nhật những nút phụ thuộc vào dữ kiện vừa thay đổi thay vì duyệt lại toàn bộ tập luật ở mỗi bước hỏi.</p></div>
</details>
{{< /recall >}}


## 5. Cây quyết định, Danh mục kiểm tra &amp; Trắc nghiệm (Quiz) {#5-dot-cây-quyết-định-danh-mục-kiểm-tra-and-trắc-nghiệm--quiz}

{{< triage id="tr-cfaa6c98" title="Chọn chế độ thực thi cho biểu mẫu bb-form" badge="Sàng lọc" >}}
<script type="application/json" x-ref="data">{"id":"tr-cfaa6c98","start":"q1","nodes":{"q1":{"id":"q1","question":"Biểu mẫu của bạn có chứa tập luật chuyên gia nhạy cảm hoặc suy diễn đa tầng bằng Rete mà không muốn lộ mã nguồn ra trình duyệt không?","options":[{"label":"Có, cần bảo mật logic suy diễn ở máy chủ","kind":"result","target":"server_mode"},{"label":"Không, chỉ cần thu thập và rẽ nhánh nhẹ trên trang","kind":"node","target":"q2"}]},"q2":{"id":"q2","question":"Người dùng cần trả lời liền một mạch trên một bảng hay dẫn dắt từng câu một có thanh tiến độ?","options":[{"label":"Dẫn dắt từng bước gọn gàng","kind":"result","target":"local_step"},{"label":"Xem toàn bộ câu hỏi và phản hồi tức thì","kind":"result","target":"local_all"}]}},"results":{"server_mode":{"id":"server_mode","level":"danger","text":"Khai báo =:schema \"...\" :run server :view step= và lưu schema mã hóa phía máy chủ thay vì nhúng luật vào file Markdown.","html":"<p>\nKhai báo <code>:schema \"...\" :run server :view step<\/code> và lưu schema mã hóa phía máy chủ thay vì nhúng luật vào file Markdown.<\/p>"},"local_step":{"id":"local_step","level":"info","text":"Dùng =:run local :view step= để hiển thị thanh tiến độ, nút quay lại bước trước và trạng thái hoàn tất ngay tại trình duyệt.","html":"<p>\nDùng <code>:run local :view step<\/code> để hiển thị thanh tiến độ, nút quay lại bước trước và trạng thái hoàn tất ngay tại trình duyệt.<\/p>"},"local_all":{"id":"local_all","level":"tip","text":"Dùng =:run local :view all= để người dùng xem toàn bộ trường nhập và nhận nhắc nhở tức thì qua thuộc tính =:show-if=.","html":"<p>\nDùng <code>:run local :view all<\/code> để người dùng xem toàn bộ trường nhập và nhận nhắc nhở tức thì qua thuộc tính <code>:show-if<\/code>.<\/p>"}}}</script>
<noscript><ul><li><strong>Biểu mẫu của bạn có chứa tập luật chuyên gia nhạy cảm hoặc suy diễn đa tầng bằng Rete mà không muốn lộ mã nguồn ra trình duyệt không?</strong> (Có, cần bảo mật logic suy diễn ở máy chủ; Không, chỉ cần thu thập và rẽ nhánh nhẹ trên trang)</li><li><strong>Người dùng cần trả lời liền một mạch trên một bảng hay dẫn dắt từng câu một có thanh tiến độ?</strong> (Dẫn dắt từng bước gọn gàng; Xem toàn bộ câu hỏi và phản hồi tức thì)</li></ul><ul><li><em>[danger]</em> Khai báo =:schema &quot;...&quot; :run server :view step= và lưu schema mã hóa phía máy chủ thay vì nhúng luật vào file Markdown.</li><li><em>[info]</em> Dùng =:run local :view step= để hiển thị thanh tiến độ, nút quay lại bước trước và trạng thái hoàn tất ngay tại trình duyệt.</li><li><em>[tip]</em> Dùng =:run local :view all= để người dùng xem toàn bộ trường nhập và nhận nhắc nhở tức thì qua thuộc tính =:show-if=.</li></ul></noscript>
{{< /triage >}}

{{< checklist id="chk-eda11091" title="Danh mục rà soát trước khi lưu hành một bài mẫu học thuật" badge="Checklist" >}}
<script type="application/json" x-ref="data">{"id":"chk-eda11091","items":[{"label":"Đã khai báo tệp từ điển glossary.org và tài liệu tham khảo refs.bib ở đầu nguồn Org-mode","checked":true},{"label":"Đã kiểm tra mọi thuật ngữ, chỉ mục và trích dẫn hiển thị popover bình thường","checked":false},{"label":"Đã chạy thử cả phần trắc nghiệm quiz lẫn các trường có điều kiện của bb-form","checked":false},{"label":"Đã bật KaTeX (:enableLaTeX true) cho các công thức toán học trong bài","checked":false}]}</script>
<noscript><ul class="org-checklist-items">
<li class="org-checklist-item is-done"><span>☑</span> <span>Đã khai báo tệp từ điển glossary.org và tài liệu tham khảo refs.bib ở đầu nguồn Org-mode</span></li>
<li class="org-checklist-item"><span>☐</span> <span>Đã kiểm tra mọi thuật ngữ, chỉ mục và trích dẫn hiển thị popover bình thường</span></li>
<li class="org-checklist-item"><span>☐</span> <span>Đã chạy thử cả phần trắc nghiệm quiz lẫn các trường có điều kiện của bb-form</span></li>
<li class="org-checklist-item"><span>☐</span> <span>Đã bật KaTeX (:enableLaTeX true) cho các công thức toán học trong bài</span></li>
</ul></noscript>
{{< /checklist >}}

Trong kiến trúc mạng đối khớp được đề xuất bởi Forgy ({{< cite key="forgy1982rete" label="Forgy, 1982" full="Forgy, Charles L. (1982). Rete: A Fast Algorithm for the Many Pattern/Many Object Pattern Match Problem. Artificial Intelligence, 19(1):17–37" url="https://doi.org/10.1016/0004-3702(82)90020-0" >}}), việc tách bạch dữ liệu khai báo khỏi bộ thực thi giúp kiểm định an toàn trước khi xuất bản:

{{< quiz id="qz-showcase-1" badge="Tự lượng giá" >}}
<script type="application/json" x-ref="data">{"id":"qz-showcase-1","question":"Thành phần nào chịu trách nhiệm biên dịch từ Org-mode sang shortcode Hugo trong hệ thống này?","multi":false,"options":[{"text":"Gói pandoc mặc định không qua kiểm định","correct":false},{"text":"Bộ ox-hugo kết hợp với các hợp đồng Elisp PCM v2 (fp-pkg-*.el)","correct":true},{"text":"Trình duyệt tự động đọc trực tiếp tệp .org lúc mở trang","correct":false}],"explanation":"Ở bước export hàng loạt bằng Emacs batch, các module Elisp chuyên trách xác thực cấu trúc và sinh chính xác mã shortcode Hugo sạch trước khi Hugo dựng HTML tĩnh.","explanationHtml":"<p>\nỞ bước export hàng loạt bằng Emacs batch, các module Elisp chuyên trách xác thực cấu trúc và sinh chính xác mã shortcode Hugo sạch trước khi Hugo dựng HTML tĩnh.<\/p>"}</script>
<noscript><p><strong>Thành phần nào chịu trách nhiệm biên dịch từ Org-mode sang shortcode Hugo trong hệ thống này?</strong></p><ul><li>Gói pandoc mặc định không qua kiểm định</li><li>Bộ ox-hugo kết hợp với các hợp đồng Elisp PCM v2 (fp-pkg-*.el) <strong>(Đáp án đúng)</strong></li><li>Trình duyệt tự động đọc trực tiếp tệp .org lúc mở trang</li></ul><p><em>Giải thích:</em> Ở bước export hàng loạt bằng Emacs batch, các module Elisp chuyên trách xác thực cấu trúc và sinh chính xác mã shortcode Hugo sạch trước khi Hugo dựng HTML tĩnh.</p></noscript>
{{< /quiz >}}

{{< quiz id="qz-showcase-2" badge="Tự lượng giá" >}}
<script type="application/json" x-ref="data">{"id":"qz-showcase-2","question":"Trong chế độ chạy cục bộ (:run local), câu lệnh kiểm chứng EDN của biểu mẫu bb-form cho phép điều gì?","multi":false,"options":[{"text":"Nhúng tự do các luật suy diễn nhạy cảm ra HTML công khai","correct":false},{"text":"Khai báo các trường nhập liệu chuẩn EDN cùng biểu thức điều kiện (:show-if) chạy trực tiếp tại trình duyệt","correct":true},{"text":"Tự động ghi thẳng vào tệp Maximilian.org từ phía người đọc","correct":false}],"explanation":"Chế độ cục bộ cho phép chạy độc lập tại client với dữ liệu EDN đã được kiểm chứng và chuẩn hóa, đồng thời chủ động chặn các tập luật suy diễn nhạy cảm để giữ an toàn kiến trúc.","explanationHtml":"<p>\nChế độ cục bộ cho phép chạy độc lập tại client với dữ liệu EDN đã được kiểm chứng và chuẩn hóa, đồng thời chủ động chặn các tập luật suy diễn nhạy cảm để giữ an toàn kiến trúc.<\/p>"}</script>
<noscript><p><strong>Trong chế độ chạy cục bộ (:run local), câu lệnh kiểm chứng EDN của biểu mẫu bb-form cho phép điều gì?</strong></p><ul><li>Nhúng tự do các luật suy diễn nhạy cảm ra HTML công khai</li><li>Khai báo các trường nhập liệu chuẩn EDN cùng biểu thức điều kiện (:show-if) chạy trực tiếp tại trình duyệt <strong>(Đáp án đúng)</strong></li><li>Tự động ghi thẳng vào tệp Maximilian.org từ phía người đọc</li></ul><p><em>Giải thích:</em> Chế độ cục bộ cho phép chạy độc lập tại client với dữ liệu EDN đã được kiểm chứng và chuẩn hóa, đồng thời chủ động chặn các tập luật suy diễn nhạy cảm để giữ an toàn kiến trúc.</p></noscript>
{{< /quiz >}}


## 6. Biểu mẫu tương tác bb-form (Local &amp; Server) {#6-dot-biểu-mẫu-tương-tác-bb-form--local-and-server}

Dưới đây là ba ví dụ {{< abbr id="edn" short="EDN" long="Ký hiệu dữ liệu mở rộng (Extensible Data Notation)" mode="auto" >}}{{< idx key="Lập trình hàm" sub="Biểu mẫu tương tác bb-form" slug="lap-trinh-ham-bieu-mau-tuong-tac-bb-form" text="" >}} minh họa đủ mọi chế độ chạy của hệ thống: hai biểu mẫu đầu chạy hoàn toàn tại trình duyệt (`:run local :save off` với chế độ toàn trang và từng bước), còn biểu mẫu thứ ba kết nối trực tiếp tới máy chủ qua giao thức bảo mật (`:run server :view step`).

{{< bb-form id="fm-showcase-all" title="Phiếu cấu hình &amp; Đánh giá độ sâu bài viết mẫu" badge="Chế độ toàn trang" run="local" view="all" save="off" tools="none" >}}
<script type="application/edn" x-ref="schema">
{:id :maximilian_showcase_all,
 :title "Phiếu cấu hình & Đánh giá độ sâu bài viết mẫu",
 :fields
 [{:id :reader_role,
   :type :select,
   :label "Góc nhìn chính của bạn khi đọc bài mẫu này là gì?",
   :options
   [{:value :engineer, :label "Kỹ sư hệ thống / Lisp & Clojure"}
    {:value :mathematician, :label "Toán học & Khoa học tính toán"}
    {:value :author, :label "Tác giả xuất bản bằng Org-mode"}],
   :required true}
  {:id :math_depth,
   :type :number,
   :label "Mức độ chi tiết toán học bạn muốn xem thêm (thang 1–10)",
   :min 1,
   :max 10,
   :required true}
  {:id :deep_math_note,
   :type :info,
   :show-if [:>= :math_depth 8],
   :label
   "Gợi ý chuyên sâu: Bạn có thể đối chiếu thêm định lý Noether kết hợp với phương trình Euler–Lagrange ở phần 1."}
  {:id :want_dsl,
   :type :boolean,
   :label
   "Bạn có muốn kiểm thử thêm các ví dụ về Clojure EDN DSL không?"}
  {:id :dsl_note,
   :type :info,
   :show-if [:= :want_dsl true],
   :label
   "Hệ thống đã sẵn sàng: ngay bên dưới có biểu mẫu chế độ từng bước (step view) minh họa cơ chế chuyển trạng thái bằng dữ liệu thuần EDN."}
  {:id :quick_comment,
   :type :textarea,
   :placeholder "Nhập ghi chú kiểm thử hiển thị (tùy chọn)...",
   :label "Ghi chú phản hồi nhanh về bố cục widget"}]}
</script>
<noscript><div class="org-bbform-noscript"><strong>Phiếu cấu hình &amp; Đánh giá độ sâu bài viết mẫu</strong><ul><li>Góc nhìn chính của bạn khi đọc bài mẫu này là gì?</li><li>Kỹ sư hệ thống / Lisp &amp; Clojure</li><li>Toán học &amp; Khoa học tính toán</li><li>Tác giả xuất bản bằng Org-mode</li><li>Mức độ chi tiết toán học bạn muốn xem thêm (thang 1–10)</li><li>Gợi ý chuyên sâu: Bạn có thể đối chiếu thêm định lý Noether kết hợp với phương trình Euler–Lagrange ở phần 1.</li><li>Bạn có muốn kiểm thử thêm các ví dụ về Clojure EDN DSL không?</li><li>Hệ thống đã sẵn sàng: ngay bên dưới có biểu mẫu chế độ từng bước (step view) minh họa cơ chế chuyển trạng thái bằng dữ liệu thuần EDN.</li><li>Ghi chú phản hồi nhanh về bố cục widget</li></ul></div></noscript>
{{< /bb-form >}}

{{< bb-form id="fm-showcase-step" title="Trình hướng dẫn chọn cấu trúc cho bài viết tiếp theo" badge="Hỏi đáp từng bước" run="local" view="step" save="off" tools="none" >}}
<script type="application/edn" x-ref="schema">
{:id :maximilian_showcase_step,
 :title "Trình hướng dẫn chọn cấu trúc cho bài viết tiếp theo",
 :fields
 [{:id :topic_track,
   :type :select,
   :label "Chủ đề chính của bài viết sắp tới là gì?",
   :options
   [{:value :math, :label "Toán biến phân & Triết học"}
    {:value :shell, :label "Lập trình Lisp / Clojure & Công cụ"}
    {:value :essay, :label "Tiểu luận văn hóa & Chiêm nghiệm"}],
   :required true}
  {:id :need_diagram,
   :type :boolean,
   :label
   "Bài viết có cần nhúng sơ đồ vector TikZ hoặc công thức KaTeX không?"}
  {:id :diagram_tip,
   :type :info,
   :show-if [:= :need_diagram true],
   :label
   "Nhắc kỹ thuật: Khai báo :enableLaTeX true trong front-matter cho KaTeX và đặt #+NAME: fig:... trước #+BEGIN_tikz để dùng tham chiếu chéo."}
  {:id :include_quiz,
   :type :boolean,
   :label
   "Bạn có thêm phần tự kiểm tra bằng quiz hoặc recall ở cuối bài không?"}]}
</script>
<noscript><div class="org-bbform-noscript"><strong>Trình hướng dẫn chọn cấu trúc cho bài viết tiếp theo</strong><ul><li>Chủ đề chính của bài viết sắp tới là gì?</li><li>Toán biến phân &amp; Triết học</li><li>Lập trình Lisp / Clojure &amp; Công cụ</li><li>Tiểu luận văn hóa &amp; Chiêm nghiệm</li><li>Bài viết có cần nhúng sơ đồ vector TikZ hoặc công thức KaTeX không?</li><li>Nhắc kỹ thuật: Khai báo :enableLaTeX true trong front-matter cho KaTeX và đặt #+NAME: fig:... trước #+BEGIN_tikz để dùng tham chiếu chéo.</li><li>Bạn có thêm phần tự kiểm tra bằng quiz hoặc recall ở cuối bài không?</li></ul></div></noscript>
{{< /bb-form >}}

{{< bb-form id="fm-showcase-server" title="Hệ thống Xét Duyệt Hồ Sơ Đa Vòng (Chạy trên Máy chủ)" badge="Thực thi máy chủ" run="server" view="step" save="off" tools="none" schema="stage_demo" >}}
<noscript><div class="org-bbform-noscript"><strong>Hệ thống Xét Duyệt Hồ Sơ Đa Vòng (Chạy trên Máy chủ)</strong><p>Biểu mẫu hỏi đáp từng bước thực thi phía máy chủ: trạng thái phiên, biến trung gian và nhánh câu hỏi được đánh giá từ xa rồi phản hồi dần về trình duyệt qua giao thức chuẩn.</p></div></noscript>
{{< /bb-form >}}


## Từ điển, Chỉ mục &amp; Tài liệu tham khảo {#từ-điển-chỉ-mục-and-tài-liệu-tham-khảo}

{{< gls-list title="Bảng thuật ngữ & Ký hiệu viết tắt" >}}
<script type="application/json" x-ref="data">{"items":[{"id":"ssot","kind":"abbr","term":"SSOT","desc":"Nguồn sự thật duy nhất (Single Source of Truth)"},{"id":"dsl","kind":"abbr","term":"DSL","desc":"Ngôn ngữ chuyên biệt theo miền (Domain-Specific Language)"},{"id":"literate_prog","kind":"glossary","term":"Tư duy bất khả quy","desc":"Phương pháp lập trình văn học (Literate Programming) của Donald Knuth: viết mã nguồn đan xen chặt chẽ với văn xuôi giải thích, định nghĩa và chứng minh dành cho người đọc trước khi biên dịch cho máy chạy."},{"id":"rete","kind":"glossary","term":"Thuật toán Rete","desc":"Thuật toán đối khớp mẫu hiệu năng cao do Charles Forgy đề xuất cho các hệ suy diễn luật (Production Systems), giúp đánh giá nhanh các điều kiện rẽ nhánh mà không phải quét lại toàn bộ tri thức mỗi bước."},{"id":"edn","kind":"abbr","term":"EDN","desc":"Ký hiệu dữ liệu mở rộng (Extensible Data Notation)"},{"id":"least_action","kind":"glossary","term":"Nguyên lý tác dụng cực tiểu","desc":"Nguyên lý nền tảng của giải tích biến phân do Euler và Lagrange phát biểu: quỹ đạo tự nhiên của một hệ vật lý là đường đi làm cho phiếm hàm tác dụng đạt giá trị dừng."}]}</script>
<noscript><dl class="org-gls-noscript"><dt>SSOT</dt><dd>Nguồn sự thật duy nhất (Single Source of Truth)</dd><dt>DSL</dt><dd>Ngôn ngữ chuyên biệt theo miền (Domain-Specific Language)</dd><dt>Tư duy bất khả quy</dt><dd>Phương pháp lập trình văn học (Literate Programming) của Donald Knuth: viết mã nguồn đan xen chặt chẽ với văn xuôi giải thích, định nghĩa và chứng minh dành cho người đọc trước khi biên dịch cho máy chạy.</dd><dt>Thuật toán Rete</dt><dd>Thuật toán đối khớp mẫu hiệu năng cao do Charles Forgy đề xuất cho các hệ suy diễn luật (Production Systems), giúp đánh giá nhanh các điều kiện rẽ nhánh mà không phải quét lại toàn bộ tri thức mỗi bước.</dd><dt>EDN</dt><dd>Ký hiệu dữ liệu mở rộng (Extensible Data Notation)</dd><dt>Nguyên lý tác dụng cực tiểu</dt><dd>Nguyên lý nền tảng của giải tích biến phân do Euler và Lagrange phát biểu: quỹ đạo tự nhiên của một hệ vật lý là đường đi làm cho phiếm hàm tác dụng đạt giá trị dừng.</dd></dl></noscript>
{{< /gls-list >}}

{{< idx-list title="Chỉ mục tra cứu trong bài" >}}
<script type="application/json" x-ref="data">{"items":[{"key":"Toán biến phân","sub":"Nguyên lý tác dụng cực tiểu","slug":"toan-bien-phan-nguyen-ly-tac-dung-cuc-tieu"},{"key":"Kiến trúc tri thức","sub":"Single Source of Truth","slug":"kien-truc-tri-thuc-single-source-of-truth"},{"key":"Lập trình hàm","sub":"Cấu trúc bất biến","slug":"lap-trinh-ham-cau-truc-bat-bien"},{"key":"Org-mode","sub":"Từ điển & Chỉ mục","slug":"org-mode-tu-dien-chi-muc"},{"key":"Lập trình hàm","sub":"Biểu mẫu tương tác bb-form","slug":"lap-trinh-ham-bieu-mau-tuong-tac-bb-form"}]}</script>
<noscript><ul class="org-idx-noscript"><li><a href="#idx-toan-bien-phan-nguyen-ly-tac-dung-cuc-tieu">Toán biến phân — Nguyên lý tác dụng cực tiểu</a></li><li><a href="#idx-kien-truc-tri-thuc-single-source-of-truth">Kiến trúc tri thức — Single Source of Truth</a></li><li><a href="#idx-lap-trinh-ham-cau-truc-bat-bien">Lập trình hàm — Cấu trúc bất biến</a></li><li><a href="#idx-org-mode-tu-dien-chi-muc">Org-mode — Từ điển &amp; Chỉ mục</a></li><li><a href="#idx-lap-trinh-ham-bieu-mau-tuong-tac-bb-form">Lập trình hàm — Biểu mẫu tương tác bb-form</a></li></ul></noscript>
{{< /idx-list >}}

## References

{{< bib-list >}}
<ol class="org-bib-entries">
<li id="bib-euler1744variational" class="org-bib-entry"><strong>Euler, Leonhard</strong> (1744). <em>Methodus inveniendi lineas curvas maximi minimive proprietate gaudentes</em> — Lausanne &amp; Geneva: Marcum-Michaelem Bousquet</li>
<li id="bib-forgy1982rete" class="org-bib-entry"><strong>Forgy, Charles L.</strong> (1982). <em>Rete: A Fast Algorithm for the Many Pattern/Many Object Pattern Match Problem</em> — Artificial Intelligence, 19(1):17–37 <a href="https://doi.org/10.1016/0004-3702(82)90020-0" target="_blank" rel="noopener noreferrer">[Nguồn]</a></li>
<li id="bib-hickey2008clojure" class="org-bib-entry"><strong>Hickey, Rich</strong> (2008). <em>The Clojure Programming Language</em> — In Proceedings of the 2008 Symposium on Dynamic Languages <a href="https://doi.org/10.1145/1408681.1408682" target="_blank" rel="noopener noreferrer">[Nguồn]</a></li>
<li id="bib-knuth1984literate" class="org-bib-entry"><strong>Knuth, Donald E.</strong> (1984). <em>Literate Programming</em> — The Computer Journal, 27(2):97–111 <a href="https://doi.org/10.1093/comjnl/27.2.97" target="_blank" rel="noopener noreferrer">[Nguồn]</a></li>
</ol>
{{< /bib-list >}}
