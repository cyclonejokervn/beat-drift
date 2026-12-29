# Beat Drift

Game nhảy theo nhịp 4 phím (mũi tên hoặc WASD). Mở file index.html để chơi.

## Chơi online (tối đa 4 người)

1. Một người gõ tên, bấm **Create room**, chọn avatar, rồi bấm **Copy invite link** gửi cho bạn bè.
2. Bạn bè mở link, gõ tên, bấm **Join room**, chọn avatar.
3. Chủ phòng chọn bài, độ khó và bấm **Start**.

Dữ liệu phòng (tên, điểm, avatar) đi qua máy chủ MQTT công cộng `broker.emqx.io` (thư viện `mqtt.min.js`, giấy phép MIT), nên đừng đặt tên là thông tin riêng tư. Chủ phòng phải giữ tab mở.

Bảng điểm cao bản online cũng đồng bộ qua `broker.emqx.io` (tin nhắn lưu lại ở chủ đề công khai): tên và điểm ai cũng đọc được, và người rành kỹ thuật có thể sửa. Máy chủ có xoá thì bảng được đăng lại từ máy người chơi.
