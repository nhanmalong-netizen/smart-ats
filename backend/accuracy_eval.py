"""
Module kiểm chứng độ chính xác khoa học (Accuracy, Precision, Recall, F1-Score, NDCG@5)
đối chiếu kết quả của Smart ATS với Bộ nhãn chuẩn Chuyên gia (Expert Gold Standard)
và mô hình Baseline BM25Plus.
"""

import json
import os
import math
from typing import Dict, Any, List
from backend.extractor import extract_document_text, mask_pii
from backend.baseline_bm25 import BM25Baseline


def ndcg_at_k(ranked_ids: List[str], gold_rel: Dict[str, int], k: int = 5) -> float:
    """Tính Normalized Discounted Cumulative Gain @ K."""
    def dcg(ids_list: List[str]) -> float:
        val = 0.0
        for idx, cid in enumerate(ids_list[:k]):
            rel = gold_rel.get(cid, 0)
            val += (2 ** rel - 1) / math.log2(idx + 2)
        return val

    actual_dcg = dcg(ranked_ids)
    ideal_order = sorted(gold_rel.keys(), key=lambda x: gold_rel[x], reverse=True)
    ideal_dcg = dcg(ideal_order)
    return round(actual_dcg / ideal_dcg, 4) if ideal_dcg > 0 else 0.0


def evaluate_accuracy_against_expert(
    scorer,
    benchmark_key: str = "java_backend",
    pass_threshold: float = 50.0
) -> Dict[str, Any]:
    """
    Chạy đánh giá toàn bộ tập CV mẫu có nhãn chuyên gia và tính các chỉ số:
    Accuracy, Precision, Recall, F1-Score và NDCG@5 (Smart ATS vs BM25Plus).
    """
    base_dir = os.path.join(os.path.dirname(__file__), "..", "data")
    gold_path = os.path.join(base_dir, "expert_gold_labels.json")
    cvs_dir = os.path.join(base_dir, "sample_cvs")

    with open(gold_path, "r", encoding="utf-8") as f:
        gold_data = json.load(f)

    suite = gold_data.get(benchmark_key) or gold_data["java_backend"]
    labels = suite["labels"]
    req_skills = suite["required_skills"]
    pref_skills = suite["preferred_skills"]
    jd_reqs = suite["jd_requirements"]

    tp = fp = tn = fn = 0
    details = []
    gold_rel: Dict[str, int] = {}
    bm25_inputs: List[Dict[str, str]] = []

    for filename, meta in labels.items():
        cv_path = os.path.join(cvs_dir, filename)
        if not os.path.exists(cv_path):
            continue

        raw_text = extract_document_text(cv_path)
        masked_text = mask_pii(raw_text)

        res = scorer.evaluate_candidate(
            cv_text=masked_text,
            required_skills=req_skills,
            preferred_skills=pref_skills,
            jd_requirements=jd_reqs,
            candidate_code=filename
        )

        score_s = float(res["total_score_S"])
        predicted_pass = score_s >= pass_threshold
        expected_pass = bool(meta["expected_pass"])

        if predicted_pass and expected_pass:
            tp += 1
        elif predicted_pass and not expected_pass:
            fp += 1
        elif not predicted_pass and not expected_pass:
            tn += 1
        else:
            fn += 1

        gold_rel[filename] = int(meta["relevance"])
        bm25_inputs.append({"id": filename, "text": masked_text})

        details.append({
            "filename": filename,
            "smart_score": score_s,
            "predicted_pass": predicted_pass,
            "expected_pass": expected_pass,
            "is_correct": predicted_pass == expected_pass,
            "expert_relevance": meta["relevance"],
            "expert_note": meta["note"],
            "warnings": [w["category"] for w in res.get("detailed_warnings", [])]
        })

    total = tp + fp + tn + fn
    accuracy = round(((tp + tn) / total) * 100, 1) if total > 0 else 0.0
    precision = round((tp / (tp + fp)) * 100, 1) if (tp + fp) > 0 else 0.0
    recall = round((tp / (tp + fn)) * 100, 1) if (tp + fn) > 0 else 0.0
    f1 = round((2 * precision * recall / (precision + recall)), 1) if (precision + recall) > 0 else 0.0

    # Tính NDCG@5 Smart ATS vs BM25Plus
    smart_sorted = [d["filename"] for d in sorted(details, key=lambda x: x["smart_score"], reverse=True)]
    bm25_engine = BM25Baseline()
    jd_query = " ".join(req_skills + pref_skills + jd_reqs)
    bm25_ranked = bm25_engine.rank_candidates(jd_query, bm25_inputs)
    bm25_sorted = [r["candidate_id"] for r in bm25_ranked]

    ndcg5_smart = round(ndcg_at_k(smart_sorted, gold_rel, k=min(5, len(smart_sorted))) * 100, 1)
    ndcg5_bm25 = round(ndcg_at_k(bm25_sorted, gold_rel, k=min(5, len(bm25_sorted))) * 100, 1)

    return {
        "benchmark_key": benchmark_key,
        "job_title": suite["job_title"],
        "total_samples": total,
        "pass_threshold": pass_threshold,
        "confusion_matrix": {"tp": tp, "fp": fp, "tn": tn, "fn": fn},
        "metrics": {
            "accuracy_pct": accuracy,
            "precision_pct": precision,
            "recall_pct": recall,
            "f1_score_pct": f1,
            "ndcg5_smart_ats_pct": ndcg5_smart,
            "ndcg5_bm25_pct": ndcg5_bm25,
            "ndcg5_gain_pct": round(ndcg5_smart - ndcg5_bm25, 1)
        },
        "details": sorted(details, key=lambda x: x["smart_score"], reverse=True)
    }
