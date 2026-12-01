"""
Script khởi động máy chủ FastAPI cho hệ thống Smart ATS.
Chạy tại: http://127.0.0.1:8000
Tài liệu tương tác Swagger UI: http://127.0.0.1:8000/docs
"""

import sys
import os
import uvicorn

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

# Thêm thư mục gốc vào PYTHONPATH
sys.path.insert(0, os.path.dirname(__file__))

if __name__ == "__main__":
    host = os.getenv("HOST", "0.0.0.0" if os.getenv("PORT") else "127.0.0.1")
    port = int(os.getenv("PORT", 8000))
    is_prod = bool(os.getenv("PORT"))
    print("==================================================")
    print("     KHOI DONG HE THONG SMART ATS - FASTAPI")
    print("==================================================")
    print(f" -> Host: {host} | Port: {port}")
    print(f" -> Server URL: http://{host}:{port}")
    print(f" -> Swagger UI: http://{host}:{port}/docs")
    print("==================================================")
    uvicorn.run("backend.api:app", host=host, port=port, reload=not is_prod)
