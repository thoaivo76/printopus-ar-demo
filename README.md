# Printopus AR demo

Tải lên 1 ảnh + 1 video, nhận về thẻ in nhỏ có khung và mã QR. Quét QR bằng điện thoại, hướng camera vào tấm ảnh in là video chạy chồng lên ảnh. Không cần cài app (WebAR: MindAR + Three.js).

Toàn bộ là web tĩnh chạy trên GitHub Pages, không cần server. Ảnh, video và file nhận diện được lưu thẳng vào repo này (thư mục `docs/items/`) qua GitHub API, bằng token người tạo nhập trên trình duyệt.

## Dùng

1. Mở trang: `https://<owner>.github.io/printopus-ar-demo/`
2. Lần đầu: mở "Cài đặt GitHub", dán một fine-grained token:
   - [Tạo token](https://github.com/settings/personal-access-tokens/new)
   - Repository access: Only select repositories → repo này
   - Repository permissions → Contents: Read and write
3. Chọn video (MP4, 5–15 giây, dưới 40 MB). Ảnh in để trống thì lấy khung đầu của video.
4. Bấm "Tạo thẻ in có QR". Thẻ hiện ngay để tải PNG 300 dpi hoặc in (tỉ lệ 100%).
5. Chờ GitHub Pages cập nhật (thường 30–90 giây), rồi quét QR trên thẻ bằng iPhone (Camera/Safari) hoặc Android (Chrome), bấm "Bắt đầu", hướng camera vào ảnh.

## Cấu trúc

- `docs/index.html`: trang tạo. Tạo target AR ngay trên trình duyệt (MindAR Compiler), vẽ thẻ in, đẩy file lên repo trong một commit.
- `docs/view.html?id=...`: trang xem AR mở từ QR.
- `docs/card.html?id=...`: thẻ in 76 mm ngang, ảnh 66 mm, QR 18 mm.
- `docs/app/common.js`: cấu hình, GitHub API, vẽ thẻ + QR.
- `docs/items/<id>/`: `image.jpg`, `video.*`, `target.mind`, `meta.json`; `docs/items/index.json` là danh sách.
- `docs/lib/`: MindAR 1.2.5, Three.js 0.160, qrcode-generator 2.0.4 (đều MIT).

## Giới hạn của bản demo

- Repo public nên mọi ảnh/video tải lên đều công khai. Không dùng cho ảnh khách thật.
- GitHub chặn file trên 100 MB; video không được nén lại. Video .MOV (HEVC) từ iPhone có thể không phát trên Android: nên xuất MP4 H.264.
- Mỗi lần tạo là một commit; GitHub Pages cần khoảng 1 phút để phát file mới.

## Chạy thử trên máy

Mở thư mục `docs/` bằng bất kỳ static server nào có HTTPS (camera điện thoại cần HTTPS), rồi nhập owner/repo và token trong phần Cài đặt.
