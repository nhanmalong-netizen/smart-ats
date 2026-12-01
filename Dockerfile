# ==============================================================================
# GIAI ĐOẠN 1: Biên dịch Frontend React + Vite
# ==============================================================================
FROM node:20-slim AS frontend-builder
WORKDIR /build-frontend
COPY frontend/package*.json ./
RUN npm install
COPY frontend/ ./
RUN npm run build

# ==============================================================================
# GIAI ĐOẠN 2: Máy chủ FastAPI Backend & Phục vụ Toàn Bộ Ứng Dụng (Unified All-in-One)
# ==============================================================================
FROM python:3.10-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=7860

WORKDIR /app

# Cài đặt thư viện hệ thống
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    curl \
    && rm -rf /var/lib/apt/lists/*

# Cài đặt PyTorch CPU-only trước (nhẹ ~180MB)
RUN pip install --no-cache-dir --upgrade pip && \
    pip install --no-cache-dir torch --index-url https://download.pytorch.org/whl/cpu

# Cài đặt requirements
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Sao chép toàn bộ mã nguồn
COPY . .

# Sao chép bản build frontend từ giai đoạn 1 vào ứng dụng
COPY --from=frontend-builder /build-frontend/dist /app/frontend/dist

# Cổng mặc định
EXPOSE 7860

# Khởi động máy chủ uvicorn
CMD ["sh", "-c", "uvicorn backend.api:app --host 0.0.0.0 --port ${PORT:-7860}"]
