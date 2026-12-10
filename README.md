# Printopus AR demo

Tải lên 1 ảnh + 1 video, nhận về thẻ in nhỏ có khung và mã QR. Quét QR bằng điện thoại, hướng camera vào tấm ảnh in là video chạy chồng lên ảnh. Không cần cài app (WebAR, MindAR + Three.js).

## Chạy trên Windows

1. Cài Node.js bản LTS (https://nodejs.org) nếu máy chưa có.
2. Bấm đúp `CHAY-DEMO.bat`. Lần đầu sẽ cài thư viện và tải `cloudflared` (1–3 phút).
3. Cửa sổ đen hiện "Địa chỉ công khai: https://....trycloudflare.com" và trình duyệt tự mở trang đó.
4. Chọn video, chọn ảnh (hoặc dùng khung hình đầu của video), bấm "Tạo thẻ in có QR".
5. Mở thẻ in, tải PNG hoặc in ở tỉ lệ 100%.
6. Dùng iPhone (Camera/Safari) hoặc Android (Chrome) quét QR, bấm "Bắt đầu", cho phép camera, hướng vào tấm ảnh.

Giữ cửa sổ đen mở trong lúc demo. Mỗi lần chạy lại, địa chỉ công khai đổi, nên QR in từ lần trước sẽ không mở được: tạo lại thẻ để có QR mới. Muốn địa chỉ cố định thì cần host lên một tên miền thật (đặt biến môi trường `PUBLIC_URL`).

## Cấu trúc

- `server.js`: Express, lưu ảnh/video/target trong `data/<id>/`, nén video sang H.264 720p tối đa 30 giây (ffmpeg-static), sinh QR.
- `start.js`: chạy server + Cloudflare quick tunnel (HTTPS công khai, không cần tài khoản).
- `public/index.html`: trang tải lên, tạo target AR ngay trên trình duyệt (MindAR Compiler).
- `public/view.html`: trang xem AR mở từ QR.
- `public/card.html`: thẻ in 76 mm ngang, ảnh 66 mm, QR 18 mm, xuất PNG 300 dpi.
- `public/lib/mindar/`: MindAR 1.2.5 (MIT).

Chỉ chạy máy chủ local (không có đường hầm): `npm run local`, mở http://localhost:3000. Camera trên điện thoại cần HTTPS nên chế độ này chỉ để thử trên máy tính.
