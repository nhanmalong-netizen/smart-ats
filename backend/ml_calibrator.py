"""
Module Machine Learning Tự Học & Tự Sửa Lỗi (Adaptive Online Learning Calibrator).
Sử dụng thuật toán SGDClassifier (Logistic Regression tăng cường với partial_fit)
để học tập trực tiếp từ phản hồi điều chỉnh của HR và hiệu chỉnh xác suất phù hợp.
"""

import json
import os
import pickle
from typing import Dict, Any, List
import numpy as np
from sklearn.linear_model import SGDClassifier


MODEL_PATH = os.path.join(os.path.dirname(__file__), "smart_ats_ml_model.pkl")
META_PATH = os.path.join(os.path.dirname(__file__), "smart_ats_ml_meta.json")


class AdaptiveMLCalibrator:
    def __init__(self):
        self.model: SGDClassifier = SGDClassifier(
            loss="log_loss",
            learning_rate="constant",
            eta0=0.05,
            penalty="l2",
            alpha=0.001,
            random_state=42
        )
        self.feedback_count: int = 0
        self.positive_feedbacks: int = 0
        self.negative_feedbacks: int = 0
        self._load_or_init()

    def _load_or_init(self):
        """Nạp mô hình đã học từ đĩa hoặc khởi tạo với bộ mẫu nền chuẩn hóa."""
        if os.path.exists(MODEL_PATH) and os.path.exists(META_PATH):
            try:
                with open(MODEL_PATH, "rb") as f:
                    self.model = pickle.load(f)
                with open(META_PATH, "r", encoding="utf-8") as f:
                    meta = json.load(f)
                self.feedback_count = int(meta.get("feedback_count", 0))
                self.positive_feedbacks = int(meta.get("positive_feedbacks", 0))
                self.negative_feedbacks = int(meta.get("negative_feedbacks", 0))
                return
            except Exception:
                pass

        # Khởi tạo ban đầu bằng các mẫu chuẩn mực (Cold-start priors)
        X_seed = np.array([
            [1.0, 0.8, 0.85, 1.0, 1.0, 0.0, 0.0, 0.0],  # Ứng viên xuất sắc
            [0.75, 0.5, 0.70, 0.75, 0.67, 0.0, 0.0, 0.0],  # Ứng viên đạt chuẩn
            [0.65, 0.0, 0.60, 0.50, 0.67, 0.0, 0.0, 0.0],  # Ứng viên tiềm năng
            [0.25, 0.5, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0],   # Nhồi từ khóa
            [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0],    # Trái ngành
            [0.25, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.5]    # Phủ định kỹ năng
        ])
        y_seed = np.array([1, 1, 1, 0, 0, 0])
        self.model.partial_fit(X_seed, y_seed, classes=np.array([0, 1]))
        self._save()

    def _save(self):
        """Lưu trạng thái mô hình đã học ra tệp."""
        try:
            with open(MODEL_PATH, "wb") as f:
                pickle.dump(self.model, f)
            with open(META_PATH, "w", encoding="utf-8") as f:
                json.dump({
                    "feedback_count": self.feedback_count,
                    "positive_feedbacks": self.positive_feedbacks,
                    "negative_feedbacks": self.negative_feedbacks
                }, f, ensure_ascii=False, indent=2)
        except Exception as e:
            print(f"⚠️ Không thể lưu mô hình ML: {e}")

    @staticmethod
    def extract_features(eval_result: Dict[str, Any]) -> np.ndarray:
        """Trích xuất vector đặc trưng 8 chiều từ kết quả đánh giá Smart ATS."""
        scores = eval_result.get("scores", {})
        s1 = float(scores.get("s1_required_skills", 0.0))
        s2 = float(scores.get("s2_preferred_skills", 0.0))
        s3 = float(scores.get("s3_semantic_match", 0.0))

        ev_rep = eval_result.get("evidence_report", {})
        req_details = ev_rep.get("required_skills", {})
        total_req = max(1, len(req_details))
        lv2_count = sum(1 for v in req_details.values() if float(v.get("m_k", 0.0)) == 1.0)
        neg_count = sum(1 for v in req_details.values() if "Phủ định" in str(v.get("evidence_level", "")))
        r_lv2 = lv2_count / total_req
        negated_ratio = neg_count / total_req

        total_jd_reqs = max(1, int(ev_rep.get("total_requirements", 1)))
        valid_ev = int(ev_rep.get("valid_evidence_count", 0))
        r_evidence = valid_ev / total_jd_reqs

        warnings_list = eval_result.get("detailed_warnings", [])
        cats = {w.get("category") for w in warnings_list}
        has_stuffing = 1.0 if "KEYWORD_STUFFING" in cats else 0.0
        has_out_domain = 1.0 if "OUT_OF_DOMAIN" in cats else 0.0

        return np.array([[s1, s2, s3, r_lv2, r_evidence, has_stuffing, has_out_domain, negated_ratio]], dtype=float)

    def predict_probability(self, eval_result: Dict[str, Any]) -> float:
        """Tính xác suất phù hợp P(y=1 | x) từ mô hình Machine Learning."""
        X = self.extract_features(eval_result)
        probs = self.model.predict_proba(X)
        return float(probs[0][1])

    def calibrate_score(self, eval_result: Dict[str, Any]) -> Dict[str, Any]:
        """
        Kết hợp điểm Rule-based S_rule và xác suất học máy P_ML có phân tách Luật Cứng / Luật Mềm:
        - Luật Cứng (Hard Rules - Bất khả xâm phạm): Trái ngành (OUT_OF_DOMAIN) hoặc Nhồi từ khóa (KEYWORD_STUFFING)
          không cho phép ML đẩy điểm vượt ngưỡng đạt.
        - Luật Mềm (Soft Rules - Tự học): Khi đã có phản hồi thực tế từ HR, điều chỉnh dần theo hệ số alpha (tối đa 0.30).
        """
        s_rule = float(eval_result.get("total_score_S", 0.0))
        p_ml = self.predict_probability(eval_result)
        ml_score_100 = round(p_ml * 100.0, 1)

        cats = {w.get("category") for w in eval_result.get("detailed_warnings", [])}
        if "OUT_OF_DOMAIN" in cats:
            return {
                "rule_score_S": s_rule,
                "ml_probability_pct": ml_score_100,
                "ml_alpha": 0.0,
                "rule_guard": "HARD_RULE_OUT_OF_DOMAIN",
                "calibrated_score_S": min(s_rule, 15.0)
            }
        if "KEYWORD_STUFFING" in cats:
            return {
                "rule_score_S": s_rule,
                "ml_probability_pct": ml_score_100,
                "ml_alpha": 0.0,
                "rule_guard": "HARD_RULE_STUFFING",
                "calibrated_score_S": min(s_rule, 45.0)
            }

        if self.feedback_count > 0:
            alpha = min(0.30, 0.10 + 0.02 * self.feedback_count)
            s_final = round((1.0 - alpha) * s_rule + alpha * ml_score_100, 1)
            rule_guard = "SOFT_RULE_ML_ACTIVE"
        else:
            alpha = 0.0
            s_final = s_rule
            rule_guard = "RULE_BASED_DEFAULT"

        return {
            "rule_score_S": s_rule,
            "ml_probability_pct": ml_score_100,
            "ml_alpha": round(alpha, 2),
            "rule_guard": rule_guard,
            "calibrated_score_S": s_final
        }

    def learn_from_feedback(self, eval_result: Dict[str, Any], hr_label: int) -> Dict[str, Any]:
        """
        Cập nhật trọng số mô hình ngay lập tức (Online Learning) khi HR sửa lỗi hoặc xác nhận nhãn.
        hr_label: 1 (Đạt / Phù hợp), 0 (Không đạt / Loại).
        """
        X = self.extract_features(eval_result)
        y = np.array([1 if int(hr_label) == 1 else 0])
        self.model.partial_fit(X, y)
        self.feedback_count += 1
        if int(hr_label) == 1:
            self.positive_feedbacks += 1
        else:
            self.negative_feedbacks += 1
        self._save()
        return self.get_status()

    def get_status(self) -> Dict[str, Any]:
        """Trả về thông tin trạng thái học tập của mô hình ML."""
        weights = self.model.coef_[0].tolist() if hasattr(self.model, "coef_") else []
        feature_names = [
            "s1_required", "s2_preferred", "s3_semantic",
            "level2_ratio", "evidence_ratio", "stuffing_flag",
            "out_domain_flag", "negated_ratio"
        ]
        return {
            "algorithm": "SGDClassifier (Online Logistic Regression - partial_fit)",
            "feedback_count": self.feedback_count,
            "positive_feedbacks": self.positive_feedbacks,
            "negative_feedbacks": self.negative_feedbacks,
            "active_alpha": min(0.30, 0.10 + 0.02 * self.feedback_count) if self.feedback_count > 0 else 0.0,
            "feature_weights": {k: round(w, 4) for k, w in zip(feature_names, weights)}
        }
