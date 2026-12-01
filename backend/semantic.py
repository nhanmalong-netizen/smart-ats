"""
Module tính điểm tương đồng ngữ nghĩa dự án (s3) và trích xuất đoạn bằng chứng (Evidence Citations).
Sử dụng mô hình Sentence-Transformers đa ngôn ngữ và kỹ thuật cắt chunk văn bản.
Tích hợp ngưỡng bằng chứng tối thiểu (0.40) để loại bỏ trích dẫn rác / không liên quan.
"""

import re
import os
from typing import List, Dict, Any, Tuple
import numpy as np


class SemanticMatcher:
    def __init__(self, model_name: str = "paraphrase-multilingual-MiniLM-L12-v2"):
        """Khởi tạo với tên mô hình embedding (hỗ trợ tự động Fallback TF-IDF trên Cloud RAM thấp)."""
        self.model_name = model_name
        self._model = None
        self._use_lightweight = os.getenv("RENDER", "").lower() == "true" or os.getenv("LOW_MEMORY_MODE", "0") == "1"

    @property
    def model(self):
        """Lazy loading mô hình khi được gọi lần đầu tiên."""
        if self._use_lightweight:
            return None
        if self._model is None:
            try:
                from sentence_transformers import SentenceTransformer
                print(f"Đang tải mô hình embedding: {self.model_name}...")
                self._model = SentenceTransformer(self.model_name)
            except Exception as e:
                print(f"⚠️ [Semantic] Không thể tải Transformer ({e}). Chuyển sang chế độ TF-IDF nhẹ!")
                self._use_lightweight = True
                return None
        return self._model

    def chunk_text(self, text: str, min_words: int = 6, max_words: int = 150) -> List[str]:
        """
        Cắt văn bản thành các đoạn (chunk) theo gạch đầu dòng hoặc dấu câu:
        - Bỏ qua các đoạn quá ngắn (< min_words).
        - Giới hạn độ dài mỗi chunk (<= max_words).
        """
        if not text:
            return []

        # Nối các dòng bị ngắt câu giữa chừng (thường gặp khi đọc từ file PDF)
        merged_lines = []
        for raw_line in text.splitlines():
            s_line = raw_line.strip()
            if not s_line:
                continue
            starts_new = bool(re.match(r"^(?:[•\-\*\+]|\d+[.)]|dự\s*án|thời\s*gian|vai\s*trò|công\s*nghệ|mô\s*tả|hoạt\s*động)", s_line, re.IGNORECASE))
            if merged_lines and not starts_new and not re.search(r"[.!?:;]$", merged_lines[-1]):
                merged_lines[-1] = merged_lines[-1] + " " + s_line
            else:
                merged_lines.append(s_line)

        normalized_text = "\n".join(merged_lines)

        raw_chunks = []
        lines = re.split(r"(?:[\n\r]+|[•\-\*]\s+|(?<=[.!?])\s+)", normalized_text)
        for line in lines:
            cleaned = line.strip()
            if not cleaned:
                continue
            words = cleaned.split()
            if len(words) < min_words:
                continue
            if len(words) > max_words:
                sub_sentences = re.split(r"(?<=[.!?])\s+", cleaned)
                for sub in sub_sentences:
                    sub_words = sub.strip().split()
                    if len(sub_words) >= min_words:
                        raw_chunks.append(sub.strip())
            else:
                raw_chunks.append(cleaned)

        return raw_chunks

    def compute_cosine_similarity(self, vec1: np.ndarray, vec2: np.ndarray) -> float:
        """Tính Cosine Similarity giữa 2 vector."""
        dot_product = np.dot(vec1, vec2)
        norm_a = np.linalg.norm(vec1)
        norm_b = np.linalg.norm(vec2)
        if norm_a == 0 or norm_b == 0:
            return 0.0
        return float(dot_product / (norm_a * norm_b))

    def evaluate_semantic_match(
        self,
        jd_requirements: List[str],
        cv_project_experience_text: str,
        tau_low: float = 0.30,
        tau_high: float = 0.80,
        evidence_threshold: float = 0.40
    ) -> Dict[str, Any]:
        """
        Tính điểm s3 giữa các câu yêu cầu JD và các chunk từ CV:
        - raw = trung bình max(cosine(v_j, u_c))
        - s3 = clamp((raw - tau_low) / (tau_high - tau_low), 0, 1)
        - Trích xuất chunk c* có cosine cao nhất cho mỗi dòng JD.
        - Kiểm tra ngưỡng bằng chứng (evidence_threshold = 0.40):
          Nếu similarity < 0.40 -> Đánh dấu rõ ràng là KHÔNG CÓ BẰNG CHỨNG HỢP LỆ.
        """
        if not jd_requirements:
            return {
                "score": 0.0,
                "raw_score": 0.0,
                "citations": [],
                "valid_evidence_count": 0,
                "warning": "JD không có dòng mô tả yêu cầu công việc"
            }

        chunks = self.chunk_text(cv_project_experience_text)
        if not chunks:
            return {
                "score": 0.0,
                "raw_score": 0.0,
                "citations": [],
                "valid_evidence_count": 0,
                "warning": "INSUFFICIENT_EVIDENCE: Không tìm thấy đoạn mô tả Dự án hoặc Kinh nghiệm làm việc để so khớp bằng chứng thực tế"
            }

        # Tạo embeddings hoặc sử dụng TF-IDF Lightweight Mode trên Cloud RAM thấp
        active_model = self.model
        if active_model is not None:
            jd_embeddings = active_model.encode(jd_requirements, convert_to_numpy=True)
            chunk_embeddings = active_model.encode(chunks, convert_to_numpy=True)
            sim_matrix = np.zeros((len(jd_requirements), len(chunks)))
            for i, req_vec in enumerate(jd_embeddings):
                for j, chunk_vec in enumerate(chunk_embeddings):
                    sim_matrix[i, j] = self.compute_cosine_similarity(req_vec, chunk_vec)
        else:
            from sklearn.feature_extraction.text import TfidfVectorizer
            from sklearn.metrics.pairwise import cosine_similarity
            all_texts = jd_requirements + chunks
            vec_word = TfidfVectorizer(ngram_range=(1, 2), lowercase=True)
            vec_char = TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), lowercase=True)
            m_word = vec_word.fit_transform(all_texts)
            m_char = vec_char.fit_transform(all_texts)
            n_jd = len(jd_requirements)
            s_word = cosine_similarity(m_word[:n_jd], m_word[n_jd:])
            s_char = cosine_similarity(m_char[:n_jd], m_char[n_jd:])
            # Kết hợp từ khóa + n-gram và chuẩn hóa về dải [0, 1] tương đương embedding
            sim_matrix = np.clip((0.4 * s_word + 0.6 * s_char) * 2.2, 0.0, 0.95)

        citations = []
        max_cosines = []
        valid_evidence_count = 0

        neg_chunk_pattern = re.compile(
            r"\b(?:không làm|không sử dụng|không dùng|không biết|không có kinh nghiệm|chưa từng|chưa làm|chưa biết|chưa có kinh nghiệm|không thành thạo|never used|no experience|not familiar)\b",
            re.IGNORECASE
        )
        pos_override_pattern = re.compile(r"\b(?:không chỉ|không những|not only)\b", re.IGNORECASE)

        for i, req_text in enumerate(jd_requirements):
            best_chunk = ""
            best_cosine = -1.0
            best_is_negated = False

            for j, chunk_text in enumerate(chunks):
                sim = float(sim_matrix[i, j])
                is_neg = bool(neg_chunk_pattern.search(chunk_text)) and not bool(pos_override_pattern.search(chunk_text))
                if is_neg:
                    sim = sim * 0.25
                if sim > best_cosine:
                    best_cosine = sim
                    best_chunk = chunk_text
                    best_is_negated = is_neg

            max_cosines.append(best_cosine)
            is_valid = (best_cosine >= evidence_threshold) and (not best_is_negated)
            sim_pct = round(best_cosine * 100, 1)

            if is_valid:
                valid_evidence_count += 1
                status_label = "✓ BẰNG CHỨNG HỢP LỆ"
                explanation = f"Trích đoạn dự án đạt độ khớp {sim_pct}%, chứng minh năng lực thực tế phù hợp yêu cầu."
            elif best_is_negated:
                status_label = "⛔ PHÁT HIỆN NGỮ CẢNH PHỦ ĐỊNH"
                explanation = "Đoạn văn chứa cụm từ phủ định ('không làm / chưa có kinh nghiệm'), không được tính là bằng chứng thực tế."
            else:
                status_label = "⚠️ KHÔNG TÌM THẤY BẰNG CHỨNG PHÙ HỢP"
                if best_chunk:
                    explanation = f"Không có đoạn dự án nào chứng minh năng lực này. Đoạn gần nhất chỉ đạt {sim_pct}% (dưới ngưỡng bằng chứng 40%), nội dung không liên quan đến yêu cầu công nghệ."
                else:
                    explanation = "Không tìm thấy đoạn văn nào trong hồ sơ liên quan đến yêu cầu này."

            citations.append({
                "jd_requirement": req_text,
                "best_cv_chunk": best_chunk,
                "similarity": round(best_cosine, 3),
                "is_valid_evidence": is_valid,
                "status_label": status_label,
                "explanation": explanation
            })

        # Điểm s3 tổng hợp
        raw_mean = float(np.mean(max_cosines)) if max_cosines else 0.0

        # Nếu không có bất kỳ trích đoạn nào đạt ngưỡng bằng chứng tối thiểu -> s3 = 0.0
        if valid_evidence_count == 0:
            s3 = 0.0
            warning_msg = "Không tìm thấy bất kỳ bằng chứng dự án hợp lệ nào (tất cả các trích đoạn đều dưới ngưỡng tin cậy 40.0%)."
        else:
            s3 = (raw_mean - tau_low) / (tau_high - tau_low)
            s3 = max(0.0, min(1.0, s3))
            warning_msg = None

        return {
            "score": round(s3, 3),
            "raw_score": round(raw_mean, 3),
            "citations": citations,
            "valid_evidence_count": valid_evidence_count,
            "total_requirements": len(jd_requirements),
            "warning": warning_msg
        }
