# SMART ATS — WEBSITE HỖ TRỢ SÀNG LỌC HỒ SƠ ỨNG VIÊN THÔNG MINH

> **ĐỒ ÁN CHUYÊN NGÀNH CÔNG NGHỆ THÔNG TIN — ĐẠI HỌC CÔNG NGHỆ TP.HCM (HUTECH)**  
> **Đề tài:** Website hỗ trợ sàng lọc hồ sơ ứng viên thông minh - Smart ATS  
> **Giảng viên hướng dẫn:** ThS. Trịnh Đồng Thạch Trúc  
> **Sinh viên thực hiện:** Lê Thành Bảo Long — **MSSV:** 2380607342 — **Lớp:** 23DTHJA1  

---

## 1. Giới thiệu đề tài

Các hệ thống sàng lọc hồ sơ (ATS) truyền thống chủ yếu dựa vào việc đếm từ khóa rời rạc, dễ bị qua mặt bởi hành vi nhồi từ khóa (*Keyword Stuffing*), hiểu nhầm các câu phủ định và không giải thích được lý do chấm điểm cho nhà tuyển dụng.

**Smart ATS** được xây dựng để giải quyết bài toán sàng lọc hồ sơ vị trí lập trình viên Backend dựa trên bằng chứng văn bản thực tế:
- **Xác minh kỹ năng & Phân tích ngữ cảnh nguyên câu:** Kiểm tra theo từ điển **43 kỹ năng chuẩn hóa** qua thuật toán **Aho-Corasick** kết hợp phân tích toàn bộ câu văn (cả tiếng Việt có dấu, không dấu và tiếng Anh) để phân biệt: *Thực chiến dự án (`1.0`)*, *Liệt kê / Mới tìm hiểu (`0.5`)* và *Phủ định / Không sử dụng (`0.0`)*.
- **Đối sánh ngữ nghĩa dự án (Semantic Matching):** Phân đoạn mô tả dự án trong CV để so khớp với từng yêu cầu của tin tuyển dụng (JD) qua mô hình đa ngôn ngữ và trích xuất câu văn làm bằng chứng (ngưỡng lọc nhiễu `0.40`).
- **Tính điểm tổng hợp Active Set:** `S = 100 * (0.5*s1 + 0.2*s2 + 0.3*s3)` (tự động tái chuẩn hóa `0.625*s1 + 0.375*s3` khi JD không có kỹ năng ưu tiên).
- **Học máy thích ứng & Luật Cứng bảo vệ:** Tự động học ngầm từ quyết định **Chọn PV / Từ Chối** của HR qua `SGDClassifier (partial_fit)`, đồng thời khóa trần điểm đối với hồ sơ trái ngành hoặc nhồi nhét từ khóa.
- **Giải trình minh bạch (XAI) & Ẩn danh PII:** Tự động che Email, SĐT, link cá nhân và cho phép HR bấm vào từng tiêu chí/cảnh báo để **khoanh vùng tô màu đúng vị trí trong CV**.

---

## 2. Công nghệ sử dụng

- **Frontend:** React 19, TypeScript, Vite 8, `lucide-react` (hỗ trợ giao diện **Sáng / Tối**).
- **Backend:** Python 3.10+, FastAPI, Uvicorn.
- **Xử lý tài liệu & NLP/ML:**
  - `pdfplumber`, `python-docx`: Trích xuất văn bản từ CV định dạng PDF/DOCX và ẩn danh thông tin cá nhân (PII).
  - `pyahocorasick`: Thuật toán Aho-Corasick kết hợp kiểm tra ranh giới từ (Word Boundary) và phân tích ngữ cảnh nguyên câu.
  - `sentence-transformers` (`paraphrase-multilingual-MiniLM-L12-v2`) & `scikit-learn` (TF-IDF fallback): Tính tương đồng ngữ nghĩa Cosine Similarity.
  - `scikit-learn` (`SGDClassifier`): Hiệu chỉnh điểm tự động theo phản hồi HR (Online Learning).
  - `rank-bm25`: Mô hình đối chứng Baseline BM25Plus (`NDCG@5`).
- **Cơ sở dữ liệu:** MySQL 8.0 (`pymysql`) cho môi trường Local/Laragon và tự động chuyển đổi sang SQLite (`smart_ats_db.sqlite3`) khi triển khai trên Cloud.

---

## 3. Các chức năng chính

1. **Quản lý tài khoản & Phân quyền 3 vai trò:**
   - **Quản trị viên (`admin`):** Quản trị tài khoản người dùng, phân quyền và quản lý toàn bộ quy trình tuyển dụng.
   - **Nhân sự (`hr`):**
     - **Trang Chủ Tổng Quan:** Theo dõi 4 chỉ số KPI, biểu đồ tròn phân bổ chất lượng, biểu đồ cột tiến trình xử lý, biểu đồ kỹ năng thực chiến, Top 5 ứng viên và tin tuyển dụng đang mở.
     - **Quy trình 4 bước khép kín:** *Bước 1 (Quản Lý Tin Tuyển)* $\rightarrow$ *Bước 2 (Tiếp Nhận & Nộp CV)* $\rightarrow$ *Bước 3 (Bảng Xếp Hạng, Giải Trình XAI & Chọn PV / Từ Chối)* $\rightarrow$ *Bước 4 (Gửi Thư Mời Phỏng Vấn / Thư Từ Chối lịch sự)*.
   - **Ứng viên (`candidate`):** Đăng ký tài khoản mới, xem tin tuyển dụng, nộp CV trực tuyến (PDF/DOCX), theo dõi trạng thái hồ sơ và nhận thư tuyển dụng thời gian thực.
2. **Sàng lọc CV, Giải trình bằng chứng (XAI) & Khoanh vùng trong CV:**
   - Trích dẫn nguyên câu chứng minh trong CV kèm phân tích ngữ cảnh câu; bấm **Định vị trong CV** để khoanh vùng tô màu theo 3 mức (Xanh: Thực chiến, Vàng: Liệt kê/Tìm hiểu, Đỏ: Phủ định/Cảnh báo).
   - Tự động cảnh báo hồ sơ **Trái ngành**, **Nhồi nhét từ khóa**, **Phủ định kỹ năng**, **Thiếu mục dự án**, và **Thiếu kỹ năng bắt buộc**.
3. **Thông báo & Hộp thư tuyển dụng thời gian thực:**
   - Tự động đồng bộ **Ngày Nhận / Chấm / Trả KQ**, gửi thông báo khi có ứng viên mới nộp hồ sơ hoặc khi HR ra quyết định gửi thư mời phỏng vấn / từ chối.

---

## 4. Sản phẩm chạy Online & Tài khoản thử nghiệm

- **Website (Frontend - Vercel):** [https://smart-ats-khaki.vercel.app/](https://smart-ats-khaki.vercel.app/)
- **Backend API (Render):** [https://smart-ats-9jvz.onrender.com](https://smart-ats-9jvz.onrender.com) (Tài liệu API: [https://smart-ats-9jvz.onrender.com/docs](https://smart-ats-9jvz.onrender.com/docs))

### Tài khoản thử nghiệm có sẵn trong CSDL
*(Mật khẩu chung cho cả 3 tài khoản: **`123456`**)*

| Vai trò | Tên đăng nhập | Quyền hạn chính |
| :--- | :--- | :--- |
| **Admin** | `admin123` | Quản trị người dùng và hệ thống |
| **HR** | `hr123` | Quản lý JD, nạp/duyệt CV, xem XAI, gửi thư mời phỏng vấn |
| **Ứng viên** | `user` | Xem tin tuyển dụng, nộp CV, xem lịch sử & hộp thư tuyển dụng |

> Người dùng cũng có thể chọn tab **Đăng Ký Ứng Viên** tại màn hình đăng nhập để tạo tài khoản ứng viên mới. Dữ liệu mẫu gồm script CSDL `database/smart_ats_db.sql` và 93 CV mẫu (xen kẽ `.pdf` và `.docx`, không trùng tên) trong `data/sample_cvs/`.

---

## 5. Cấu trúc thư mục mã nguồn

```text
smart-ats/
├── backend/
│   ├── api.py               # RESTful API Endpoints (Auth, Jobs, Applications, XAI, Letters)
│   ├── baseline_bm25.py     # Mô hình đối chứng BM25Plus và tính NDCG@k
│   ├── database.py          # Quản lý kết nối MySQL và SQLite fallback
│   ├── extractor.py         # Đọc file PDF/DOCX, phân vùng nội dung & ẩn danh PII
│   ├── matcher.py           # Thuật toán Aho-Corasick & phân tích ngữ cảnh nguyên câu
│   ├── ml_calibrator.py     # Học máy thích ứng Online Learning (SGDClassifier)
│   ├── scorer.py            # Tính điểm tổng hợp S và cảnh báo kiểm toán
│   └── semantic.py          # So khớp ngữ nghĩa dự án (Transformer & TF-IDF fallback)
├── data/
│   ├── sample_cvs/          # 93 file CV mẫu (PDF/DOCX) phục vụ kiểm thử đa tình huống
│   ├── sample_5_jds.json    # 5 tin tuyển dụng mẫu
│   └── skills.json          # Từ điển 43 kỹ năng chuẩn cho vị trí Backend
├── database/
│   └── smart_ats_db.sql     # Script khởi tạo schema và dữ liệu mẫu MySQL
├── frontend/
│   ├── public/
│   │   └── logo-icon.png    # Logo Smart ATS & Favicon
│   ├── src/
│   │   ├── App.tsx          # Giao diện chính cho 3 vai trò (hỗ trợ Sáng/Tối)
│   │   ├── index.css        # Định kiểu giao diện & Dark Mode
│   │   └── main.tsx         # Điểm khởi chạy React
│   ├── package.json         # Thư viện Frontend
│   ├── vercel.json          # Cấu hình deploy Vercel
│   └── vite.config.ts       # Cấu hình Vite & Proxy API
├── Dockerfile               # Đóng gói triển khai container
├── render.yaml              # Cấu hình deploy Render
├── requirements.txt         # Thư viện Python
├── run_server.py            # Script khởi chạy Backend FastAPI
└── start_all.bat            # Script khởi chạy nhanh toàn bộ hệ thống trên Windows
```

---

## 6. Hướng dẫn cài đặt và chạy chương trình (Local)

### Yêu cầu môi trường
- Python 3.10 trở lên
- Node.js 18 trở lên & `npm`
- MySQL Server (Laragon / XAMPP cổng `3306`) — *nếu không bật MySQL, hệ thống sẽ tự động sử dụng CSDL SQLite cục bộ.*

### Cách 1: Chạy nhanh trên Windows
1. Khởi động MySQL (nếu muốn dùng MySQL) và import tệp `database/smart_ats_db.sql` vào database `smart_ats_db`.
2. Nhấp đúp chuột vào tệp `start_all.bat` ở thư mục gốc để tự động khởi chạy đồng thời Backend và Frontend.

### Cách 2: Cài đặt và chạy thủ công
1. **Khởi tạo CSDL MySQL** *(tùy chọn)*:
   ```sql
   CREATE DATABASE IF NOT EXISTS smart_ats_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   ```
   Import dữ liệu từ `database/smart_ats_db.sql`.

2. **Chạy Backend (FastAPI):**
   ```bash
   python -m venv venv
   venv\Scripts\activate
   pip install -r requirements.txt
   python run_server.py
   ```
   Backend chạy tại: `http://127.0.0.1:8000` (Swagger UI: `http://127.0.0.1:8000/docs`).

3. **Chạy Frontend (React + Vite):**
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
   Truy cập trình duyệt tại: `http://localhost:5173`.
