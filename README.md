# SMART ATS — WEBSITE HỖ TRỢ SÀNG LỌC HỒ SƠ ỨNG VIÊN THÔNG MINH

> **ĐỒ ÁN CHUYÊN NGÀNH CÔNG NGHỆ THÔNG TIN — ĐẠI HỌC CÔNG NGHỆ TP.HCM (HUTECH)**  
> **Đề tài:** Website hỗ trợ sàng lọc hồ sơ ứng viên thông minh - Smart ATS  
> **Giảng viên hướng dẫn:** ThS. Trịnh Đồng Thạch Trúc  
> **Sinh viên thực hiện:** Lê Thành Bảo Long — **MSSV:** 2380607342 — **Lớp:** 23DTHJA1  

---

## 1. Giới thiệu đề tài

Các hệ thống sàng lọc hồ sơ (ATS) truyền thống chủ yếu dựa vào việc đếm từ khóa rời rạc, dễ bị qua mặt bởi hành vi nhồi từ khóa (*Keyword Stuffing*) và không giải thích được lý do chấm điểm cho nhà tuyển dụng.

**Smart ATS** được xây dựng để giải quyết bài toán sàng lọc hồ sơ vị trí lập trình viên Backend dựa trên bằng chứng văn bản thực tế:
- **Xác minh kỹ năng 3 mức độ:** Mức `0.0` (Không tìm thấy), Mức `0.5` (Chỉ liệt kê ở mục Kỹ năng), Mức `1.0` (Xuất hiện trong ngữ cảnh Dự án/Kinh nghiệm làm việc).
- **Đối sánh ngữ nghĩa (Semantic Matching):** Phân đoạn mô tả dự án trong CV để so khớp với từng yêu cầu của tin tuyển dụng (JD) và trích xuất câu văn làm bằng chứng.
- **Tính điểm tổng hợp:** `S = 100 * (0.5*s1 + 0.2*s2 + 0.3*s3)` với cơ chế tự động tái chuẩn hóa trọng số khi JD không có kỹ năng ưu tiên.
- **Giải trình minh bạch & Đối chứng:** Hiển thị bằng chứng chi tiết cho từng tiêu chí và tích hợp đối chứng thứ hạng với mô hình truyền thống **BM25Plus** qua chỉ số **NDCG@5**.

---

## 2. Công nghệ sử dụng

- **Frontend:** React 19, TypeScript, Vite 8, `lucide-react`
- **Backend:** Python 3.10+, FastAPI, Uvicorn
- **Xử lý tài liệu & NLP:**
  - `pdfplumber`, `python-docx`: Trích xuất văn bản từ CV định dạng PDF/DOCX và ẩn danh thông tin cá nhân (PII).
  - `pyahocorasick`: Thuật toán Aho-Corasick kết hợp kiểm tra ranh giới từ (Word Boundary) để tìm kiếm đồng thời các kỹ năng từ từ điển `data/skills.json`.
  - `sentence-transformers` (`paraphrase-multilingual-MiniLM-L12-v2`) & `scikit-learn` (TF-IDF fallback): Tính tương đồng ngữ nghĩa Cosine Similarity.
  - `rank-bm25`: Mô hình đối chứng Baseline BM25Plus.
- **Cơ sở dữ liệu:** MySQL 8.0 (`pymysql`) cho môi trường Local/Laragon và hỗ trợ tự động chuyển đổi sang SQLite (`smart_ats_db.sqlite3`) khi triển khai trên Cloud.

---

## 3. Các chức năng chính

1. **Quản lý tài khoản & Phân quyền 3 vai trò:**
   - **Quản trị viên (`admin`):** Quản lý danh sách người dùng, phân quyền, theo dõi từ điển kỹ năng.
   - **Nhân sự (`hr`):** Tạo và quản lý tin tuyển dụng (JD); duyệt hồ sơ ứng viên chờ xử lý; nạp CV hàng loạt; xem bảng xếp hạng ẩn danh; xem bảng giải trình bằng chứng và gửi thư mời phỏng vấn / từ chối.
   - **Ứng viên (`candidate`):** Đăng ký tài khoản mới, xem tin tuyển dụng, nộp CV trực tuyến (PDF/DOCX), theo dõi lịch sử ứng tuyển và nhận thư mời phỏng vấn tại Hộp thư tuyển dụng.
   - **Cài đặt hồ sơ cá nhân:** Cho phép người dùng cập nhật họ tên, thông tin liên hệ, chuyên môn, kỹ năng quan tâm và đổi mật khẩu.
2. **Sàng lọc CV & Giải trình bằng chứng (XAI):**
   - Chấm điểm tự động theo 3 thành phần (`s1` kỹ năng bắt buộc, `s2` kỹ năng ưu tiên, `s3` ngữ nghĩa dự án).
   - Trích dẫn đoạn văn bản chứng minh trong CV, hỗ trợ bấm vào tiêu chí để định vị và tô sáng vị trí tương ứng trong nội dung CV.
   - Phát hiện và cảnh báo nghi vấn nhồi từ khóa (kỹ năng chỉ xuất hiện ngoài phần dự án/kinh nghiệm).
3. **Thông báo & Hộp thư tuyển dụng:**
   - Cập nhật thông báo khi có ứng viên mới nộp hồ sơ hoặc khi HR gửi thư mời phỏng vấn.
4. **Phòng thí nghiệm đối chứng (Benchmark):**
   - So sánh trực quan thứ hạng giữa Smart ATS và Baseline BM25Plus trên dữ liệu thực tế bằng chỉ số NDCG@5.

---

## 4. Sản phẩm chạy Online & Tài khoản thử nghiệm

- **Backend API (Render):** [https://smart-ats-9jvz.onrender.com](https://smart-ats-9jvz.onrender.com) (Tài liệu API: `/docs`)
- **Frontend Web (Vercel):** Triển khai từ thư mục `frontend` kết nối biến môi trường `VITE_API_BASE` tới Backend Render.

### Tài khoản thử nghiệm có sẵn trong CSDL
*(Mật khẩu chung cho cả 3 tài khoản: **`123456`**)*

| Vai trò | Tên đăng nhập | Quyền hạn chính |
| :--- | :--- | :--- |
| **Admin** | `admin123` | Quản trị người dùng và hệ thống |
| **HR** | `hr123` | Quản lý JD, nạp/duyệt CV, xem XAI, gửi thư mời phỏng vấn |
| **Ứng viên** | `user` | Xem tin tuyển dụng, nộp CV, xem lịch sử & hộp thư tuyển dụng |

> Người dùng cũng có thể chọn tab **Đăng Ký Ứng Viên** tại màn hình đăng nhập để tạo tài khoản ứng viên mới. Dữ liệu mẫu gồm script CSDL `database/smart_ats_db.sql` và 50 CV mẫu trong `data/sample_cvs/`.

---

## 5. Cấu trúc thư mục mã nguồn

```text
smart-ats/
├── backend/
│   ├── api.py               # RESTful API Endpoints (Auth, Jobs, Applications, XAI, Letters)
│   ├── baseline_bm25.py     # Mô hình đối chứng BM25Plus và tính NDCG@k
│   ├── database.py          # Quản lý kết nối MySQL và SQLite fallback
│   ├── extractor.py         # Đọc file PDF/DOCX, phân vùng nội dung & ẩn danh PII
│   ├── matcher.py           # Thuật toán Aho-Corasick & phân loại 3 mức bằng chứng
│   ├── scorer.py            # Tính điểm tổng hợp S và cảnh báo kiểm toán
│   └── semantic.py          # So khớp ngữ nghĩa dự án (Transformer & TF-IDF fallback)
├── data/
│   ├── sample_cvs/          # 50 file CV mẫu (PDF/DOCX) phục vụ kiểm thử
│   ├── sample_5_jds.json    # 5 tin tuyển dụng mẫu
│   └── skills.json          # Từ điển kỹ năng chuẩn cho vị trí Backend
├── database/
│   └── smart_ats_db.sql     # Script khởi tạo schema và dữ liệu mẫu MySQL
├── frontend/
│   ├── src/
│   │   ├── App.tsx          # Giao diện chính cho 3 vai trò
│   │   ├── index.css        # Định kiểu giao diện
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
