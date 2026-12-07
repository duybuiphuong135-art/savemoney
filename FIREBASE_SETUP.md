# Hướng dẫn bật Đồng bộ Đa thiết bị với Firebase (Miễn phí — 2 phút)

Ứng dụng **SaveSmart** đã tích hợp sẵn **Firebase Authentication** (Đăng ký / Đăng nhập Email & Google) và **Cloud Firestore** (tự động sao lưu & đồng bộ giữa điện thoại và máy tính).

Bạn chỉ cần làm 4 bước sau để kích hoạt trên đường link GitHub Pages của bạn:

## Bước 1: Tạo dự án Firebase miễn phí
1. Vào https://console.firebase.google.com và đăng nhập bằng tài khoản Google.
2. Bấm **Create a project** → đặt tên (ví dụ: `savemoney`) → tiếp tục bấm **Create project** (có thể tắt Google Analytics cho nhanh).

## Bước 2: Bật Đăng ký / Đăng nhập (Authentication)
1. Ở menu bên trái, vào **Build → Authentication → Get started**.
2. Bật **Email/Password** → bật nút *Enable* → bấm **Save**.
3. (Khuyến nghị) Bật thêm **Google** → chọn email hỗ trợ → bấm **Save**.
4. Chuyển sang tab **Settings → Authorized domains → Add domain**, thêm tên miền GitHub Pages của bạn:
   ```text
   duybuiphuong135-art.github.io
   ```

## Bước 3: Bật Cơ sở dữ liệu Đám mây (Firestore) & Quy tắc bảo mật
1. Ở menu bên trái, vào **Build → Firestore Database → Create database**.
2. Chọn khu vực gần Việt Nam nhất (ví dụ: `asia-southeast1 (Singapore)`), chọn **Start in production mode** → bấm **Create**.
3. Vào tab **Rules** của Firestore và dán đoạn quy tắc bảo mật sau rồi bấm **Publish** (đảm bảo **mỗi người dùng chỉ đọc/ghi được dữ liệu của riêng tài khoản họ**):

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{userId}/{document=**} {
      allow read, write: if request.auth != null && request.auth.uid == userId;
    }
  }
}
```

## Bước 4: Lấy `firebaseConfig` và dán vào dự án
1. Vào biểu tượng bánh răng **Project settings** (góc trên bên trái) → kéo xuống mục **Your apps** → bấm biểu tượng **Web (`</>`)**.
2. Đặt tên app (`SaveSmart Web`) → bấm **Register app**.
3. Copy 6 dòng trong `firebaseConfig` dán vào tệp `js/firebase-config.js` (hoặc gửi cho trợ lý dán và đẩy lên GitHub giúp bạn!).
