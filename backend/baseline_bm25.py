"""
Module thuật toán cơ sở Baseline BM25 (phục vụ Thực nghiệm 1: RQ1 và Thực nghiệm 2: RQ2).
Sử dụng thư viện rank-bm25 đối sánh từ khóa thô giữa JD và nội dung toàn văn CV.
"""

import re
from typing import List, Dict, Any
from rank_bm25 import BM25Plus


def simple_tokenize(text: str) -> List[str]:
    """Tách từ đơn giản (tokenization) dựa trên chữ cái và số, chuyển về chữ thường."""
    if not text:
        return []
    # Giữ lại các ký tự đặc biệt trong từ khóa CNTT như c++, c#, .net
    text_lower = text.lower()
    text_lower = text_lower.replace("c++", "cpp").replace("c#", "csharp").replace(".net", "dotnet")
    tokens = re.findall(r"\b[a-zA-Z0-9_]+\b", text_lower)
    return tokens


class BM25Baseline:
    def __init__(self):
        """Khởi tạo bộ đối sánh BM25."""
        pass

    def rank_candidates(
        self,
        jd_query_text: str,
        candidates_cv_texts: List[Dict[str, str]]
    ) -> List[Dict[str, Any]]:
        """
        Xếp hạng danh sách CV theo điểm BM25 truyền thống (sử dụng BM25Plus để tránh lỗi IDF âm với tập nhỏ):
        - jd_query_text: Toàn văn yêu cầu kỹ năng và mô tả JD
        - candidates_cv_texts: Danh sách [{"id": "UV-01", "text": "nội dung CV"}]
        """
        if not candidates_cv_texts or not jd_query_text:
            return []

        # 1. Chuẩn hóa đầu vào nếu truyền vào danh sách chuỗi văn bản
        normalized_candidates = []
        for i, c in enumerate(candidates_cv_texts):
            if isinstance(c, str):
                normalized_candidates.append({"id": f"UV-{i+1}", "text": c})
            elif isinstance(c, dict):
                normalized_candidates.append(c)
            else:
                normalized_candidates.append({"id": f"UV-{i+1}", "text": str(c)})

        corpus = [simple_tokenize(c.get("text", "")) for c in normalized_candidates]
        # Khởi tạo mô hình BM25Plus (chống hiện tượng IDF = 0 khi tập nhỏ)
        bm25 = BM25Plus(corpus)

        # 2. Tokenize truy vấn từ JD
        query_tokens = simple_tokenize(jd_query_text)

        # 3. Tính điểm số thô
        raw_scores = bm25.get_scores(query_tokens)

        # 4. Chuẩn hóa điểm số Min-Max về thang [0, 100] để dễ so sánh
        max_score = max(raw_scores) if len(raw_scores) > 0 and max(raw_scores) > 0 else 1.0
        min_score = min(raw_scores) if len(raw_scores) > 0 else 0.0

        results = []
        for i, c in enumerate(normalized_candidates):
            score_val = raw_scores[i]
            # Chuẩn hóa nếu có khoảng biến thiên
            if max_score > min_score:
                normalized_score = round(100.0 * (score_val - min_score) / (max_score - min_score), 1)
            else:
                normalized_score = round(min(100.0, score_val * 10), 1)

            results.append({
                "candidate_id": c.get("id", f"UV-{i+1}"),
                "bm25_raw_score": round(float(score_val), 3),
                "bm25_score_100": normalized_score
            })

        # Sắp xếp thứ hạng giảm dần theo điểm
        results.sort(key=lambda x: x["bm25_raw_score"], reverse=True)
        for rank, item in enumerate(results, start=1):
            item["rank"] = rank

        return results
