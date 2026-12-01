"""
Module trích xuất văn bản và phân vùng mục từ tệp CV (PDF/DOCX).
Hỗ trợ chuẩn hóa Unicode NFC, ẩn thông tin định danh (PII) và phân đoạn sơ bộ.
"""

import re
import unicodedata
from typing import Dict, Optional
import pdfplumber
import docx


def normalize_text(text: str) -> str:
    """Chuẩn hóa Unicode NFC, loại bỏ ký tự lạ và chuẩn hóa khoảng trắng."""
    if not text:
        return ""
    text = unicodedata.normalize("NFC", text)
    # Thay thế các khoảng trắng đặc biệt, tab thành dấu cách đơn
    text = re.sub(r"[ \t]+", " ", text)
    # Loại bỏ các dòng trống liên tiếp
    text = re.sub(r"\n\s*\n+", "\n\n", text)
    return text.strip()


def mask_pii(text: str) -> str:
    """
    Ẩn các thông tin định danh trực tiếp (Blind Screening):
    Email, Số điện thoại, Địa chỉ URL cá nhân.
    """
    # Ẩn Email
    masked = re.sub(r"[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+", "[EMAIL_AN_DANH]", text)
    # Ẩn Số điện thoại Việt Nam chuẩn (đầu 03, 05, 07, 08, 09, 02x hoặc +84), không bắt nhầm năm 2024, phiên bản 8.0, 80%, GPA 4.0
    masked = re.sub(r"(?<!\d)(?:\+?84|0)(?:[35789]\d|2\d)(?:[\s.\-]?\d){7,8}(?!\d)", "[SDT_AN_DANH]", masked)
    # Ẩn URL / Link mạng xã hội cá nhân (có hoặc không có http/https)
    masked = re.sub(r"(?:https?://)?(?:www\.)?(?:linkedin|github|facebook)\.com/[^\s,|]+", "[LINK_CA_NHAN]", masked, flags=re.IGNORECASE)
    return masked


def extract_text_from_pdf(pdf_path: str) -> str:
    """Trích xuất văn bản từ tệp PDF có text layer bằng pdfplumber."""
    pages_text = []
    try:
        with pdfplumber.open(pdf_path) as pdf:
            for page in pdf.pages:
                text = page.extract_text(layout=True) or page.extract_text() or ""
                if text.strip():
                    pages_text.append(text)
    except Exception as e:
        raise RuntimeError(f"Lỗi khi đọc file PDF '{pdf_path}': {e}")
    return "\n\n".join(pages_text)


def extract_text_from_docx(docx_path: str) -> str:
    """Trích xuất văn bản từ tệp Word (.docx) giữ đúng thứ tự các đoạn văn và bảng."""
    try:
        doc = docx.Document(docx_path)
        from docx.text.paragraph import Paragraph
        from docx.table import Table
        blocks = []
        for child in doc.element.body.iterchildren():
            tag = child.tag.split("}")[-1]
            if tag == "p":
                p = Paragraph(child, doc)
                if p.text.strip():
                    blocks.append(p.text.strip())
            elif tag == "tbl":
                t = Table(child, doc)
                for row in t.rows:
                    seen_cells = set()
                    for cell in row.cells:
                        cid = id(cell._tc)
                        if cid not in seen_cells and cell.text.strip():
                            seen_cells.add(cid)
                            blocks.append(cell.text.strip())
        return "\n".join(blocks)
    except Exception as e:
        raise RuntimeError(f"Lỗi khi đọc file DOCX '{docx_path}': {e}")


def extract_document_text(file_path: str) -> str:
    """Hàm wrapper tự động nhận diện đuôi file để trích xuất văn bản."""
    lower_path = file_path.lower()
    if lower_path.endswith(".pdf"):
        raw = extract_text_from_pdf(file_path)
        if len(re.sub(r"\s+", "", raw or "")) < 15:
            raise ValueError("File PDF này là ảnh scan hoặc không có lớp văn bản (text layer). Vui lòng nộp file PDF có chữ hoặc tệp .docx.")
    elif lower_path.endswith(".docx"):
        raw = extract_text_from_docx(file_path)
    else:
        raise ValueError(f"Định dạng tệp không được hỗ trợ (chỉ nhận .pdf, .docx): {file_path}")
    
    return normalize_text(raw)


def segment_cv_sections(cv_text: str) -> Dict[str, str]:
    """
    Phân vùng nội dung CV thành các phần chính:
    - skills: Kỹ năng
    - projects: Dự án
    - experience: Kinh nghiệm làm việc
    - education: Học vấn
    - other: Các nội dung còn lại
    """
    section_patterns = {
        "skills": r"(kỹ\s*năng|skills?|skill\s*highlights?|chuyên\s*môn|technical\s*skills?|năng\s*lực)",
        "projects": r"(dự\s*án|projects?|công\s*trình|personal\s*projects?|sản\s*phẩm)",
        "experience": r"(kinh\s*nghiệm|work\s*experience|experience|quá\s*trình\s*làm\s*việc|employment|hoạt\s*động|activities)",
        "education": r"(học\s*vấn|education|trình\s*độ|bằng\s*cấp|đào\s*tạo)",
        "certifications": r"(chứng\s*chỉ|certifications?|certificates?|giải\s*thưởng|awards?)"
    }

    # Tìm các vị trí tiêu đề mục
    lines = cv_text.split("\n")
    current_section = "other"
    sections: Dict[str, list] = {
        "skills": [],
        "projects": [],
        "experience": [],
        "education": [],
        "certifications": [],
        "other": []
    }

    for line in lines:
        cleaned_line = line.strip().lower()
        matched_section = None
        
        # Tiêu đề mục: dòng ngắn dưới 85 ký tự, không quá 12 từ
        # Bỏ qua dòng tên dự án con (ví dụ "Dự án 1: ...") để không reset phân vùng
        if re.match(r"^dự\s*án\s*\d+", cleaned_line):
            matched_section = None
        elif 0 < len(cleaned_line) < 85 and len(cleaned_line.split()) <= 12:
            # Nếu là tóm tắt chuyên môn / mục tiêu nghề nghiệp -> other
            if re.search(r"^(tóm\s*tắt|mục\s*tiêu|giới\s*thiệu|about\s*me|summary)", cleaned_line):
                matched_section = "other"
            else:
                # Xử lý trường hợp kết hợp: 'kinh nghiệm và dự án' hoặc 'dự án & kinh nghiệm'
                has_exp = bool(re.search(r"(kinh\s*nghiệm|experience)", cleaned_line))
                has_proj = bool(re.search(r"(dự\s*án|projects?)", cleaned_line))
                if has_exp and has_proj:
                    matched_section = "projects"
                else:
                    for sec_name, pattern in section_patterns.items():
                        if re.search(r"\b" + pattern + r"\b", cleaned_line):
                            matched_section = sec_name
                            break

        if matched_section:
            current_section = matched_section
        else:
            sections[current_section].append(line)

    return {k: "\n".join(v).strip() for k, v in sections.items()}
