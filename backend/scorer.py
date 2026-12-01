"""
Module tổng hợp điểm số Smart ATS (V2.1 Frozen Scope).
Tính tổng điểm S = 100 * (w1*s1 + w2*s2 + w3*s3) với cơ chế Active Set động
và xuất báo cáo giải trình minh bạch 4 khối thông tin (XAI)
kèm bộ cảnh báo kiểm toán chuẩn hóa 5 nhóm (Structured Audit Warnings).
"""

import re
from typing import Dict, List, Any, Optional
from backend.extractor import extract_document_text, segment_cv_sections, mask_pii
from backend.matcher import SkillMatcher
from backend.semantic import SemanticMatcher
from backend.ml_calibrator import AdaptiveMLCalibrator


class SmartATSScorer:
    def __init__(self, taxonomy_path: str):
        """Khởi tạo toàn bộ pipeline chấm điểm."""
        self.matcher = SkillMatcher(taxonomy_path)
        self.semantic = SemanticMatcher()
        self.ml_calibrator = AdaptiveMLCalibrator()

    def _detect_out_of_domain(self, cv_text: str, projects_exp_text: str, s1: float) -> Optional[Dict[str, Any]]:
        """
        Phát hiện hồ sơ không thuộc ngành CNTT / không có ngữ cảnh phát triển phần mềm:
        - Không tìm thấy kỹ năng CNTT/lập trình trong toàn bộ CV, HOẶC
        - Chứa các từ khóa ngành khác (Kinh tế, Kế toán, Marketing, Sales, Sửa máy tính/Tin học văn phòng)
          mà không có từ khóa ngữ cảnh lập trình Backend/Phần mềm và s1 == 0.
        """
        text_lower = (cv_text or "").lower()
        all_it_skills = self.matcher.extract_skills_from_text(cv_text)
        proj_it_skills = self.matcher.extract_skills_from_text(projects_exp_text)

        non_it_patterns = [
            (r"\b(?:kinh tế|kế toán|kiểm toán|tài chính|ngân hàng)\b", "Kinh tế / Kế toán / Tài chính"),
            (r"\b(?:marketing|digital marketing|seo|content|bán hàng|sales|kinh doanh|telesales)\b", "Marketing / Kinh doanh / Bán hàng"),
            (r"\b(?:nhân sự|hành chính|chăm sóc khách hàng|xuất nhập khẩu|logistics)\b", "Hành chính / Nhân sự / Logistics"),
            (r"\b(?:cài đặt windows|cài win|sửa máy tính|hỗ trợ kỹ thuật máy tính|tin học văn phòng|word|excel|powerpoint)\b", "Tin học văn phòng / Hỗ trợ máy tính")
        ]

        detected_domains = []
        for pat, label in non_it_patterns:
            if re.search(pat, text_lower):
                detected_domains.append(label)

        dev_context_pattern = r"\b(?:api|restful|backend|database|cơ sở dữ liệu|sql|server|framework|microservice|lập trình|source code|mvc|oop|spring|fastapi|django|flask|node\.?js|express|nestjs)\b"
        dev_context_hits = len(re.findall(dev_context_pattern, text_lower))

        if len(all_it_skills) == 0:
            return {
                "is_out_of_domain": True,
                "reason": "Hồ sơ hoàn toàn không có kỹ năng chuyên môn CNTT hoặc lập trình nào trong từ điển chuẩn.",
                "domains": detected_domains or ["Không xác định chuyên ngành CNTT"]
            }

        if detected_domains and s1 == 0.0 and len(proj_it_skills) <= 1 and dev_context_hits <= 1:
            return {
                "is_out_of_domain": True,
                "reason": f"Hồ sơ mang ngữ cảnh thuộc nhóm '{', '.join(detected_domains)}' và không có dự án phát triển phần mềm/Backend liên quan.",
                "domains": detected_domains
            }

        return None

    def evaluate_candidate(
        self,
        cv_text: str,
        required_skills: List[str],
        preferred_skills: Optional[List[str]] = None,
        jd_requirements: Optional[List[str]] = None,
        candidate_code: str = "UV-AN_DANH"
    ) -> Dict[str, Any]:
        """
        Đánh giá 1 CV với 1 JD cấu trúc:
        - Phân vùng nội dung CV
        - Tính s1: Kỹ năng bắt buộc (50%)
        - Tính s2: Kỹ năng ưu tiên (20%)
        - Tính s3: Tương đồng ngữ nghĩa dự án (30%)
        - Cơ chế Active Set A: nếu không có kỹ năng ưu tiên -> phân bổ lại 5/8 và 3/8
        - Bộ cảnh báo kiểm toán chuẩn khoa học 5 nhóm (Structured Audit Warnings)
        """
        preferred_skills = preferred_skills or []
        jd_requirements = jd_requirements or []

        # 1. Phân vùng nội dung CV
        sections = segment_cv_sections(cv_text)
        skills_text = sections.get("skills", "")
        projects_exp_text = (sections.get("projects", "") + "\n\n" + sections.get("experience", "")).strip()

        # 2. Tính s1 (Kỹ năng bắt buộc)
        res_s1 = self.matcher.verify_evidence(
            required_skills=required_skills,
            skills_section_text=skills_text,
            projects_section_text=projects_exp_text,
            full_cv_text=cv_text
        )
        s1 = res_s1["score"]

        # 3. Tính s2 (Kỹ năng ưu tiên) nếu có
        has_preferred = len(preferred_skills) > 0
        if has_preferred:
            res_s2 = self.matcher.verify_evidence(
                required_skills=preferred_skills,
                skills_section_text=skills_text,
                projects_section_text=projects_exp_text,
                full_cv_text=cv_text
            )
            s2 = res_s2["score"]
        else:
            res_s2 = {"score": 0.0, "details": {}}
            s2 = 0.0

        # 4. Tính s3 (Tương đồng ngữ nghĩa theo Chunk có ngưỡng bằng chứng)
        res_s3 = self.semantic.evaluate_semantic_match(
            jd_requirements=jd_requirements,
            cv_project_experience_text=projects_exp_text
        )
        s3 = res_s3["score"]

        # 4.1 Kiểm tra ngữ cảnh ngành nghề (Phát hiện CV không thuộc ngành CNTT / Trái ngành)
        out_of_domain_info = self._detect_out_of_domain(cv_text, projects_exp_text, s1)
        if out_of_domain_info:
            s3 = 0.0
            res_s3["score"] = 0.0
            res_s3["valid_evidence_count"] = 0

        # 5. Cơ chế Active Set A & Tái chuẩn hóa trọng số
        if has_preferred:
            w1_prime = 0.50
            w2_prime = 0.20
            w3_prime = 0.30
            active_set = ["s1", "s2", "s3"]
        else:
            # Loại s2, tổng trọng số w1 + w3 = 0.80 -> Tái chuẩn hóa
            w1_prime = round(0.50 / 0.80, 3)  # 0.625
            w2_prime = 0.00
            w3_prime = round(0.30 / 0.80, 3)  # 0.375
            active_set = ["s1", "s3"]

        # Tổng điểm S (Thang 100)
        total_score_s = round(100.0 * (w1_prime * s1 + w2_prime * s2 + w3_prime * s3), 1)

        # 6. Đóng góp từng tiêu chí (contrib_i)
        contrib_s1 = round(100.0 * w1_prime * s1, 1)
        contrib_s2 = round(100.0 * w2_prime * s2, 1)
        contrib_s3 = round(100.0 * w3_prime * s3, 1)

        # 7. Bộ cảnh báo kiểm toán chuẩn khoa học (Structured Audit Warnings)
        detailed_warnings = []

        # 0. Cảnh báo hồ sơ ngoài ngành / trái ngành (Out of Domain)
        if out_of_domain_info:
            detailed_warnings.append({
                "category": "OUT_OF_DOMAIN",
                "severity": "HIGH",
                "icon": "⛔",
                "title": "Hồ Sơ Không Thuộc Ngành / Vị Trí Tuyển Dụng (Trái Ngành)",
                "description": out_of_domain_info["reason"],
                "target_keyword": out_of_domain_info["domains"][0] if out_of_domain_info["domains"] else "",
                "recommendation": "Loại hồ sơ hoặc không xếp hạng cho vị trí Lập trình viên Backend."
            })

        # A. Cảnh báo bóc tách (Extraction Alert)
        if not projects_exp_text or len(projects_exp_text.split()) < 12:
            detailed_warnings.append({
                "category": "EXTRACTION_ALERT",
                "severity": "HIGH",
                "icon": "🔴",
                "title": "Thiếu Hoặc Quá Sơ Sài Mục Dự Án / Kinh Nghiệm",
                "description": "CV không có đề mục Dự án/Kinh nghiệm làm việc rõ ràng (dưới 12 từ). Hệ thống không đủ dữ liệu để đối soát bằng chứng thực tế.",
                "target_keyword": "Dự án",
                "recommendation": "Yêu cầu ứng viên bổ sung mô tả chi tiết các dự án phần mềm đã từng tham gia."
            })

        # B. Cảnh báo gian lận nhồi từ khóa (Keyword Stuffing)
        # 1) Lặp bất thường >= 3 lần một kỹ năng ngoài mục Dự án
        stuffing_added = False
        all_it_found = self.matcher.extract_skills_from_text(cv_text)
        proj_it_found = self.matcher.extract_skills_from_text(projects_exp_text)
        scan_skills = list(dict.fromkeys(required_skills + preferred_skills + sorted(all_it_found)))

        for sk_id in scan_skills:
            if sk_id in ("c",):  # Tránh đếm nhầm chữ cái đơn
                continue
            total_count = self.matcher.count_skill_occurrences(cv_text, sk_id)
            proj_count = self.matcher.count_skill_occurrences(projects_exp_text, sk_id)
            sk_name = self.matcher.skills_dict.get(sk_id, {}).get("name", sk_id)
            has_real_proj_action = False
            if proj_count > 0:
                _, _, proj_ctx = self.matcher.find_skill_evidence_with_context(projects_exp_text, sk_id, is_in_projects=True)
                has_real_proj_action = bool(proj_ctx and proj_ctx.get("context_type") == "ACTIVE_HANDS_ON")

            is_repeated_spam = False
            if total_count >= 3:
                for line in cv_text.splitlines():
                    if self.matcher.count_skill_occurrences(line, sk_id) >= 3:
                        is_repeated_spam = True
                        break

            if (total_count >= 4 or is_repeated_spam) and (proj_count == 0 or not has_real_proj_action):
                detailed_warnings.append({
                    "category": "KEYWORD_STUFFING",
                    "severity": "HIGH",
                    "icon": "🔴",
                    "title": "Nghi Vấn Gian Lận Nhồi Từ Khóa (Keyword Stuffing)",
                    "description": f"Từ khóa kỹ năng '{sk_name}' xuất hiện bất thường {total_count} lần trong hồ sơ nhưng hoàn toàn KHÔNG có trong bất kỳ mô tả dự án/kinh nghiệm thực tế nào.",
                    "target_keyword": sk_name,
                    "recommendation": "HR cần phỏng vấn chuyên sâu hoặc yêu cầu ứng viên cung cấp mã nguồn/Git dự án để chứng minh năng lực thực."
                })
                stuffing_added = True
                break

        # 2) Nhồi hàng loạt từ khóa (Buzzword Stuffing): liệt kê >= 10 kỹ năng CNTT nhưng < 25% xuất hiện trong Dự án
        if not stuffing_added and len(all_it_found) >= 10:
            proj_ratio = len(proj_it_found) / max(1, len(all_it_found))
            if proj_ratio < 0.25:
                unbacked = [
                    self.matcher.skills_dict.get(s, {}).get("name", s)
                    for s in sorted(all_it_found - proj_it_found)
                ][:5]
                detailed_warnings.append({
                    "category": "KEYWORD_STUFFING",
                    "severity": "HIGH",
                    "icon": "🔴",
                    "title": "Nghi Vấn Nhồi Hàng Loạt Từ Khóa Công Nghệ (Buzzword Stuffing)",
                    "description": f"Hồ sơ liệt kê tới {len(all_it_found)} công nghệ nhưng chỉ {len(proj_it_found)} công nghệ ({int(proj_ratio*100)}%) được dùng trong Dự án. Nhiều từ khóa không có minh chứng: {', '.join(unbacked)}.",
                    "target_keyword": unbacked[0] if unbacked else "",
                    "recommendation": "Yêu cầu ứng viên giải trình và kiểm tra thực hành đối với các công nghệ liệt kê ngoài dự án."
                })

        # B2. Cảnh báo phát hiện ngữ cảnh phủ định (Negated Skills)
        negated_items = [
            info for info in list(res_s1["details"].values()) + list(res_s2["details"].values())
            if (info.get("context_analysis") or {}).get("context_type") == "NEGATED"
            or "Phủ định" in str(info.get("evidence_level", ""))
        ]
        if negated_items:
            neg_names = [i["name"] for i in negated_items]
            first_quote = negated_items[0].get("evidence_quote") or negated_items[0]["name"]
            detailed_warnings.append({
                "category": "NEGATED_SKILL",
                "severity": "HIGH",
                "icon": "🚫",
                "title": "Phát Hiện Ngữ Cảnh Phủ Định / Chưa Sử Dụng Kỹ Năng",
                "description": f"CV có nhắc tới {', '.join(neg_names)} nhưng theo ngữ cảnh phủ định/loại trừ (VD: «{first_quote}»). Hệ thống đã tự động loại bỏ không tính điểm.",
                "target_keyword": first_quote,
                "recommendation": "Xác nhận lại với ứng viên về khả năng tiếp thu hoặc bổ sung kỹ năng này trước khi nhận việc."
            })

        # C. Kỹ năng cốt lõi chỉ liệt kê rời rạc / mới tìm hiểu (Thiếu bằng chứng dự án)
        has_level_2 = any(info.get("m_k", 0) == 1.0 for info in res_s1["details"].values())
        unverified_skills = [info["name"] for info in res_s1["details"].values() if info.get("m_k", 0) == 0.5]
        if unverified_skills:
            scope_desc = "Toàn bộ kỹ năng bắt buộc" if not has_level_2 else "Một số kỹ năng bắt buộc"
            detailed_warnings.append({
                "category": "UNVERIFIED_SKILLS",
                "severity": "MEDIUM",
                "icon": "🟠",
                "title": "Kỹ Năng Cốt Lõi Thiếu Bằng Chứng Thực Chiến",
                "description": f"{scope_desc} ({', '.join(unverified_skills)}) chỉ mới được liệt kê rời rạc hoặc ở mức tìm hiểu cơ bản, chưa có dự án thực chiến minh chứng.",
                "target_keyword": unverified_skills[0],
                "recommendation": "Hệ thống chỉ tính 50% điểm cho nhóm kỹ năng này. HR nên dùng bộ câu hỏi gợi ý để kiểm chứng."
            })

        # D. Thiếu hụt nghiêm trọng kỹ năng bắt buộc
        missing_skills = [info["name"] for info in res_s1["details"].values() if info.get("m_k", 0) == 0.0]
        if missing_skills:
            detailed_warnings.append({
                "category": "MISSING_MANDATORY",
                "severity": "HIGH",
                "icon": "🔴",
                "title": "Thiếu Hụt Nghiêm Trọng Kỹ Năng Bắt Buộc",
                "description": f"Hồ sơ ứng viên hoàn toàn không tìm thấy các kỹ năng cốt lõi bắt buộc: {', '.join(missing_skills)}.",
                "target_keyword": missing_skills[0],
                "recommendation": "Ứng viên không đáp ứng tiêu chuẩn năng lực tối thiểu cho vị trí này."
            })

        # E. Lệch định hướng dự án (Semantic Mismatch)
        valid_citations = res_s3.get("valid_evidence_count", 0)
        if projects_exp_text and (valid_citations == 0 or s3 <= 0.10):
            first_chunk = res_s3.get("citations", [{}])[0].get("best_cv_chunk", "") if res_s3.get("citations") else ""
            detailed_warnings.append({
                "category": "SEMANTIC_MISMATCH",
                "severity": "MEDIUM",
                "icon": "🟡",
                "title": "Nội Dung Dự Án Lệch Định Hướng Vị Trí Tuyển Dụng",
                "description": "Các mô tả kinh nghiệm/dự án trong CV không tương thích với công nghệ backend yêu cầu (độ tương đồng ngữ nghĩa dự án đạt 0% và không có trích đoạn nào đạt ngưỡng 40%).",
                "target_keyword": first_chunk[:35] if first_chunk else "Dự án",
                "recommendation": "Cân nhắc chuyển ứng viên sang các vị trí khác (như hỗ trợ kỹ thuật IT, kiểm thử hoặc giao diện) nếu phù hợp."
            })

        # F. Hồ sơ hợp lệ & minh bạch (Verified Profile)
        has_high_severity = any(w["severity"] == "HIGH" for w in detailed_warnings)
        if not has_high_severity and s1 >= 0.70 and s3 >= 0.40:
            detailed_warnings.append({
                "category": "VERIFIED_PROFILE",
                "severity": "INFO",
                "icon": "🟢",
                "title": "Hồ Sơ Hợp Lệ & Minh Bạch Cao",
                "description": "Hồ sơ có đầy đủ kỹ năng bắt buộc đi kèm mô tả dự án thực tế đạt độ tin cậy cao, không phát hiện dấu hiệu bất thường.",
                "target_keyword": "",
                "recommendation": "Đề xuất ưu tiên mời phỏng vấn kỹ thuật vòng 1."
            })

        # Định dạng danh sách cảnh báo chuỗi (String Warnings) tương thích ngược
        formatted_warnings = [
            f"[{w['icon']} {w['title']}] {w['description']}" for w in detailed_warnings
        ]

        result_payload = {
            "scorer_version": "v3_context",
            "candidate_code": candidate_code,
            "total_score_S": total_score_s,
            "active_set": active_set,
            "weights_applied": {
                "w1_prime": w1_prime,
                "w2_prime": w2_prime,
                "w3_prime": w3_prime
            },
            "scores": {
                "s1_required_skills": s1,
                "s2_preferred_skills": s2,
                "s3_semantic_match": s3
            },
            "score_contributions": {
                "contrib_s1": contrib_s1,
                "contrib_s2": contrib_s2,
                "contrib_s3": contrib_s3
            },
            "evidence_report": {
                "required_skills": res_s1["details"],
                "preferred_skills": res_s2["details"],
                "semantic_citations": res_s3.get("citations", []),
                "valid_evidence_count": res_s3.get("valid_evidence_count", 0),
                "total_requirements": res_s3.get("total_requirements", len(jd_requirements))
            },
            "warnings": formatted_warnings,
            "detailed_warnings": detailed_warnings,
            "cv_highlights": self.matcher.extract_all_skill_contexts(
                full_cv_text=cv_text,
                projects_section_text=projects_exp_text,
                target_skills=required_skills + preferred_skills
            )
        }
        # Nếu kỹ năng bị gắn cờ nhồi từ khóa -> nâng cấp tone cảnh báo trên CV sang error (đỏ)
        stuffed_names = {
            w.get("target_keyword", "").lower()
            for w in detailed_warnings
            if w.get("category") == "KEYWORD_STUFFING"
        }
        if stuffed_names:
            for hl in result_payload["cv_highlights"]:
                if hl.get("skill_name", "").lower() in stuffed_names and hl.get("tone") != "evidence":
                    hl["tone"] = "error"
                    hl["label"] = "Nghi vấn nhồi từ khóa"

        ml_info = self.ml_calibrator.calibrate_score(result_payload)
        result_payload["ml_calibration"] = ml_info
        result_payload["total_score_S"] = ml_info["calibrated_score_S"]
        return result_payload
