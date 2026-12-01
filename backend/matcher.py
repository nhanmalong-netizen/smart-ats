"""
Module nhận diện kỹ năng bằng thuật toán Aho-Corasick & Phân loại 3 mức bằng chứng.
Hỗ trợ kiểm tra ranh giới từ (Word Boundary), chuẩn hóa từ đồng nghĩa (Aliases),
trích xuất câu trích dẫn thực tế (Evidence Quote) và định vị vị trí trong CV.
"""

import json
import re
from typing import Dict, List, Set, Any, Tuple, Optional
import ahocorasick


class SkillMatcher:
    def __init__(self, taxonomy_path: str):
        """Khởi tạo matcher với file từ điển kỹ năng."""
        self.taxonomy_path = taxonomy_path
        self.alias_to_skill: Dict[str, Dict[str, Any]] = {}
        self.skills_dict: Dict[str, Dict[str, Any]] = {}
        self.automaton = ahocorasick.Automaton()
        self._load_and_build_automaton()

    def _load_and_build_automaton(self):
        """Đọc JSON từ điển và xây dựng Aho-Corasick Automaton."""
        with open(self.taxonomy_path, "r", encoding="utf-8") as f:
            data = json.load(f)

        for category, skill_list in data.get("categories", {}).items():
            for item in skill_list:
                s_id = item["id"]
                name = item["name"]
                related = item.get("related", [])
                aliases = item.get("aliases", [])

                all_aliases = sorted(
                    list(set([alias.lower().strip() for alias in aliases if alias.strip()] + [name.lower().strip()])),
                    key=len,
                    reverse=True
                )

                self.skills_dict[s_id] = {
                    "id": s_id,
                    "name": name,
                    "category": category,
                    "related": related,
                    "aliases": all_aliases
                }

                for alias in all_aliases:
                    if not alias:
                        continue
                    self.alias_to_skill[alias] = self.skills_dict[s_id]
                    self.automaton.add_word(alias, (alias, s_id))

        self.automaton.make_automaton()

    def _is_word_boundary_match(self, text_lower: str, start_idx: int, end_idx: int, matched_alias: str) -> bool:
        """
        Kiểm tra ranh giới từ nghiêm ngặt để tránh khớp sai substring:
        Ví dụ: 'java' trong 'javascript', 'c' trong 'cloud', 'go' trong 'google'.
        """
        if start_idx > 0:
            char_before = text_lower[start_idx - 1]
            if char_before.isalnum() or char_before in ["_", "#", "+"]:
                return False

        if end_idx < len(text_lower):
            char_after = text_lower[end_idx]
            if char_after.isalnum() or char_after in ["_", "#", "+"]:
                return False

        return True

    def _is_negated_in_clause(self, text_lower: str, match_start: int) -> bool:
        """
        Kiểm tra xem từ khóa tại vị trí `match_start` có nằm trong vế câu phủ định hay không.
        Ví dụ: 'không làm Docker container vào SQL', 'chưa biết Redis', 'never used FastAPI'.
        Bỏ qua cấu trúc khẳng định như 'không chỉ ... mà còn'.
        """
        window_start = max(0, match_start - 120)
        prefix = text_lower[window_start:match_start]

        # Cắt từ dấu ngắt câu hoặc liên từ đối lập gần nhất
        boundary_matches = list(re.finditer(r"(?:[\n\r.!?;]|\b(?:nhưng|tuy nhiên|tuy vậy|song|but|however|whereas)\b)", prefix))
        if boundary_matches:
            prefix = prefix[boundary_matches[-1].end():]

        # Không coi 'không chỉ' / 'không những' là phủ định kỹ năng
        prefix_clean = re.sub(r"\b(?:không chỉ|không những|not only)\b", "", prefix)
        neg_pattern = r"\b(?:không|ko|chưa|chưa từng|chưa biết|không biết|không có|không làm|không sử dụng|không dùng|không thành thạo|chưa có kinh nghiệm|chưa từng làm|no|not|never|without|lack of)\b"
        return bool(re.search(neg_pattern, prefix_clean))

    def extract_skills_with_negation(self, text: str) -> Tuple[Set[str], Set[str]]:
        """
        Quét văn bản trả về (positive_skills, negated_only_skills).
        Nếu một kỹ năng có ít nhất 1 lần xuất hiện khẳng định thì vẫn tính là positive;
        nếu chỉ toàn bộ xuất hiện trong câu phủ định thì đưa vào negated_only_skills.
        """
        if not text:
            return set(), set()

        text_lower = text.lower()
        positive_skills = set()
        negated_skills = set()

        for end_index, (matched_alias, skill_id) in self.automaton.iter(text_lower):
            start_index = end_index - len(matched_alias) + 1
            if self._is_word_boundary_match(text_lower, start_index, end_index + 1, matched_alias):
                if self._is_negated_in_clause(text_lower, start_index):
                    negated_skills.add(skill_id)
                else:
                    positive_skills.add(skill_id)

        return positive_skills, (negated_skills - positive_skills)

    def extract_skills_from_text(self, text: str) -> Set[str]:
        """
        Quét văn bản và trả về tập hợp các `skill_id` được tìm thấy (đã loại bỏ các trường hợp phủ định).
        Độ phức tạp O(N + Z) với N là độ dài văn bản, Z là số kết quả khớp.
        """
        positive_skills, _ = self.extract_skills_with_negation(text)
        return positive_skills

    def find_skill_evidence(self, text: str, skill_id: str) -> Tuple[Optional[str], Optional[str]]:
        """
        Tìm dòng hoặc câu văn thực tế trong text chứa skill_id hoặc từ đồng nghĩa của nó.
        Trả về (câu_trích_dẫn_chính_xác, từ_khóa_khớp).
        """
        if not text or skill_id not in self.skills_dict:
            return None, None

        skill_info = self.skills_dict[skill_id]
        aliases = skill_info.get("aliases", [skill_info["name"].lower()])

        lines = [line.strip() for line in re.split(r"[\n\r]+|[•\-\*]\s+", text) if line.strip()]
        for line in lines:
            line_lower = line.lower()
            for alias in aliases:
                pattern = r"(?<![a-zA-Z0-9_#+])" + re.escape(alias) + r"(?![a-zA-Z0-9_#+])"
                match = re.search(pattern, line_lower)
                if match:
                    matched_str = line[match.start():match.end()]
                    cleaned_line = line.strip()
                    if len(cleaned_line) > 170:
                        start_cut = max(0, match.start() - 50)
                        end_cut = min(len(cleaned_line), match.end() + 100)
                        quote = ("..." if start_cut > 0 else "") + cleaned_line[start_cut:end_cut] + ("..." if end_cut < len(cleaned_line) else "")
                    else:
                        quote = cleaned_line
                    return quote, matched_str

        return None, None

    def count_skill_occurrences(self, text: str, skill_id: str) -> int:
        """Đếm số lần xuất hiện của skill_id (bao gồm mọi alias chuẩn) trong text."""
        if not text or skill_id not in self.skills_dict:
            return 0
        aliases = self.skills_dict[skill_id].get("aliases", [self.skills_dict[skill_id]["name"].lower()])
        text_lower = text.lower()
        count = 0
        for alias in aliases:
            pattern = r"(?<![a-zA-Z0-9_#+])" + re.escape(alias) + r"(?![a-zA-Z0-9_#+])"
            count += len(re.findall(pattern, text_lower))
        return count

    def resolve_skill_id(self, raw_id: str) -> str:
        """Chuẩn hóa skill_id dù nhập tên hiển thị ('Node.js', 'Python') hay id ('nodejs', 'python')."""
        if not raw_id:
            return raw_id
        if raw_id in self.skills_dict:
            return raw_id
        lower_val = raw_id.lower().strip()
        if lower_val in self.skills_dict:
            return lower_val
        if lower_val in self.alias_to_skill:
            return self.alias_to_skill[lower_val]["id"]
        return raw_id

    def verify_evidence(
        self,
        required_skills: List[str],
        skills_section_text: str,
        projects_section_text: str,
        full_cv_text: str
    ) -> Dict[str, Any]:
        """
        Xác định mức bằng chứng cho từng kỹ năng yêu cầu:
        - Mức 2 (1.0): Xuất hiện trong mục Projects / Experience có ngữ cảnh hoạt động.
        - Mức 1 (0.5): Chỉ xuất hiện ở mục Skills hoặc nhắc rời rạc ngoài mô tả dự án.
        - Mức 0 (0.0): Không tìm thấy dấu vết trong toàn bộ CV.
        Đính kèm câu trích dẫn thực tế từ CV (evidence_quote) và vị trí xuất hiện (location).
        """
        skills_in_list, _ = self.extract_skills_with_negation(skills_section_text)
        skills_in_projects, _ = self.extract_skills_with_negation(projects_section_text)
        skills_in_full, negated_skills = self.extract_skills_with_negation(full_cv_text)

        details = {}
        total_score = 0.0

        for raw_req_id in required_skills:
            req_id = self.resolve_skill_id(raw_req_id)
            req_info = self.skills_dict.get(req_id, {"name": raw_req_id, "related": [], "aliases": [raw_req_id.lower()]})
            req_name = req_info["name"]

            extra_related = {
                "mysql": ["postgresql", "sql_server", "sqlite", "oracle"],
                "postgresql": ["mysql", "sql_server", "sqlite"],
                "fastapi": ["django", "flask", "rest_api"],
                "django": ["fastapi", "flask"],
                "flask": ["fastapi", "django"],
                "nodejs": ["express_js", "nestjs", "typescript", "javascript"],
                "express_js": ["nestjs", "nodejs", "fastapi"],
                "nestjs": ["express_js", "nodejs", "typescript"],
                "java": ["spring_boot", "kotlin"],
                "spring_boot": ["java", "hibernate"],
                "mongodb": ["redis", "postgresql", "mysql"],
                "redis": ["mongodb", "memcached"],
                "docker": ["kubernetes", "linux", "ci_cd"],
                "git": ["github", "gitlab"],
                "rest_api": ["graphql", "grpc"]
            }
            related_ids = list(dict.fromkeys(req_info.get("related", []) + extra_related.get(req_id, [])))

            # 1. Kiểm tra Mức 2 (Có trong Dự án / Kinh nghiệm)
            if req_id in skills_in_projects:
                m_k = 1.0
                level = "Mức 2 (Có bằng chứng trong Dự án/Kinh nghiệm)"
                location = "Mục Dự Án / Kinh Nghiệm Thực Tế"
                evidence_quote, matched_kw = self.find_skill_evidence(projects_section_text, req_id)
            # 2. Kiểm tra Mức 1 (Chỉ liệt kê ở mục Kỹ năng hoặc nhắc rời rạc)
            elif req_id in skills_in_list or req_id in skills_in_full:
                m_k = 0.5
                level = "Mức 1 (Chỉ liệt kê rời rạc - Cần HR xác minh)"
                location = "Mục Kỹ Năng (Liệt kê)" if req_id in skills_in_list else "Toàn văn CV"
                search_scope = skills_section_text if req_id in skills_in_list else full_cv_text
                evidence_quote, matched_kw = self.find_skill_evidence(search_scope, req_id)
            # 3. Kỹ năng liên quan (Trích xuất luôn ngữ cảnh câu văn thực tế của từ khóa liên quan)
            elif any(rel in skills_in_full for rel in related_ids):
                matched_rel_ids = [r for r in related_ids if r in skills_in_full]
                matched_rels = [self.skills_dict.get(r, {}).get("name", r) for r in matched_rel_ids]
                primary_rel = matched_rel_ids[0]
                m_k = 0.0
                if primary_rel in skills_in_projects:
                    evidence_quote, matched_kw = self.find_skill_evidence(projects_section_text, primary_rel)
                    location = f"Mục Dự Án (Kỹ năng liên quan: {matched_rels[0]})"
                else:
                    rel_scope = skills_section_text if primary_rel in skills_in_list else full_cv_text
                    evidence_quote, matched_kw = self.find_skill_evidence(rel_scope, primary_rel)
                    location = f"Kỹ năng liên quan trong CV: {', '.join(matched_rels)}"
                level = f"Mức 0 (Có kỹ năng liên quan: {', '.join(matched_rels)} - Cần HR xem xét)"
                matched_kw = matched_kw or (matched_rels[0] if matched_rels else req_name)
            # 4. Ngữ cảnh phủ định (Ví dụ: 'không làm Docker container', 'chưa biết SQL')
            elif req_id in negated_skills:
                m_k = 0.0
                level = "Mức 0 (Phủ định — Ứng viên ghi chưa/không làm kỹ năng này)"
                location = "Phát hiện ngữ cảnh phủ định trong CV"
                evidence_quote, matched_kw = self.find_skill_evidence(full_cv_text, req_id)
            # 5. Mức 0 (Thiếu hoàn toàn)
            else:
                m_k = 0.0
                level = "Mức 0 (Chưa có bằng chứng trong CV)"
                location = "Không tìm thấy trong hồ sơ"
                evidence_quote = None
                matched_kw = None

            details[req_id] = {
                "id": req_id,
                "name": req_name,
                "evidence_level": level,
                "m_k": m_k,
                "score_pct": int(m_k * 100),
                "location": location,
                "evidence_quote": evidence_quote,
                "matched_keyword": matched_kw or req_name
            }
            total_score += m_k

        score = (total_score / len(required_skills)) if required_skills else 0.0

        return {
            "score": round(score, 3),
            "details": details
        }
