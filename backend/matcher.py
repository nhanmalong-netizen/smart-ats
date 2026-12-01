"""
Module nhận diện kỹ năng bằng thuật toán Aho-Corasick & Phân loại 3 mức bằng chứng.
Hỗ trợ kiểm tra ranh giới từ (Word Boundary), chuẩn hóa từ đồng nghĩa (Aliases),
trích xuất câu trích dẫn thực tế (Evidence Quote) và định vị vị trí trong CV.
"""

import json
import re
import unicodedata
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

    def _split_sentences_with_spans(self, text: str) -> List[Tuple[str, int, int]]:
        """
        Tách văn bản thành từng câu hoàn chỉnh kèm vị trí (start, end) trong văn bản gốc.
        Giữ nguyên các tên công nghệ có dấu chấm (Node.js, ASP.NET, Express.js, v3.11) không bị cắt đứt câu.
        """
        if not text:
            return []

        # Ngắt câu theo xuống dòng, dấu chấm phẩy, chấm hỏi, chấm than hoặc dấu chấm kết thúc câu
        sep_pattern = re.compile(
            r"(?:\r?\n+|(?<!\d)(?<!node)(?<!react)(?<!vue)(?<!next)(?<!express)(?<!asp)[.!?;]+(?=\s|$))"
        )
        sentences: List[Tuple[str, int, int]] = []
        last_idx = 0
        for m in sep_pattern.finditer(text):
            seg = text[last_idx:m.start()].strip()
            if seg:
                # Bỏ ký tự bullet đầu câu nhưng giữ đúng nội dung câu
                cleaned = re.sub(r"^[•\-\*\u2022]+\s*", "", seg).strip()
                if cleaned:
                    sentences.append((cleaned, last_idx, m.start()))
            last_idx = m.end()

        tail = text[last_idx:].strip()
        if tail:
            cleaned_tail = re.sub(r"^[•\-\*\u2022]+\s*", "", tail).strip()
            if cleaned_tail:
                sentences.append((cleaned_tail, last_idx, len(text)))

        return sentences

    def _extract_sentence_at(self, text: str, start_idx: int, end_idx: int) -> Tuple[str, int, int]:
        """Trích xuất nguyên câu chứa vị trí [start_idx:end_idx] trong văn bản."""
        sentences = self._split_sentences_with_spans(text)
        for sent, s_start, s_end in sentences:
            if s_start <= start_idx and end_idx <= s_end + 2:
                rel_start = max(0, sent.lower().find(text[start_idx:end_idx].lower()))
                rel_end = rel_start + (end_idx - start_idx)
                return sent, rel_start, rel_end
        # Fallback: lấy theo ranh giới dòng
        line_start = text.rfind("\n", 0, start_idx) + 1
        line_end = text.find("\n", end_idx)
        if line_end == -1:
            line_end = len(text)
        sent = text[line_start:line_end].strip()
        return sent, max(0, start_idx - line_start), max(0, end_idx - line_start)

    def _analyze_sentence_context(
        self,
        sentence: str,
        match_start: int,
        match_end: int,
        is_in_projects: bool = False
    ) -> Dict[str, Any]:
        """
        Phân tích kỹ toàn bộ các từ trong nguyên câu (cả trước và sau từ khóa) để xác nhận ngữ cảnh:
        - NEGATED: Câu phủ định ('không dùng', 'chưa từng triển khai', 'not familiar'...) -> m_k = 0.0
        - PASSIVE_OR_LEARNING: Chỉ tìm hiểu / lý thuyết / biết cơ bản -> tối đa Mức 1 (0.5)
        - ACTIVE_HANDS_ON: Có động từ hành động kỹ thuật & danh từ hệ thống/dự án -> Mức 2 (1.0)
        - LISTED_ONLY: Liệt kê từ khóa rời rạc -> Mức 1 (0.5)
        """
        sent_lower = sentence.lower()

        # Tách vế câu thông minh theo liên từ đối lập / chuyển vế (giữ nguyên danh sách liệt kê "Python, MySQL, Git")
        # Ví dụ: "Đã làm Python, MySQL, còn Docker thì chưa dùng" hoặc "Thay vì dùng Docker, nhóm triển khai..."
        contrast_pat = re.compile(
            r"(?:,\s*(?=(?:còn|riêng|nhưng|tuy|thay vì|ngoại trừ|while|whereas|instead|except|con|rieng|nhung|thay vi|ngoai tru)\b)|"
            r"\b(?:nhưng mà|nhưng|tuy nhiên|tuy vậy|song|but|however|whereas|while|although|though|nhung ma|nhung|tuy nhien|tuy vay)\b|"
            r"(?<=thay vì\s)[^,]+,|(?<=instead of\s)[^,]+,)"
        )
        # Nếu câu bắt đầu bằng "Thay vì ..., <vế chính>" hoặc "Instead of ..., <vế chính>", tách tại dấu phẩy đầu tiên
        lead_excl = re.match(r"^(?:thay vì|thay vi|instead of|ngoại trừ|ngoai tru|except for)\b[^,]*,", sent_lower)
        if lead_excl and match_start < lead_excl.end():
            clause = sent_lower[:lead_excl.end()]
        elif lead_excl and match_start >= lead_excl.end():
            clause = sent_lower[lead_excl.end():]
        else:
            clause = sent_lower
            clause_start = 0
            for cm in contrast_pat.finditer(sent_lower):
                if cm.end() <= match_start:
                    clause_start = cm.end()
                elif cm.start() >= match_end:
                    clause = sent_lower[clause_start:cm.start()]
                    break
            else:
                clause = sent_lower[clause_start:]

        # Bỏ các cụm từ khẳng định / mô tả hiệu năng có chữ 'không' hoặc 'chưa' để tránh bắt nhầm phủ định
        # Ví dụ: "không chỉ ... mà còn", "chạy không bị lỗi", "tốc độ chưa đầy 1 giây", "không giới hạn"
        clause_clean = re.sub(
            r"\b(?:không chỉ|không những|khong chi|khong nhung|not only|"
            r"không giới hạn|khong gioi han|không ngừng|khong ngung|không thể thiếu|khong the thieu|"
            r"không bị lỗi|khong bi loi|không gặp lỗi|khong gap loi|không lỗi|khong loi|"
            r"không cần|khong can|không quá|khong qua|chưa đầy|chua day|"
            r"without error|without downtime|no issue|no limit)\b",
            "",
            clause
        )
        clause_ascii = "".join(
            ch for ch in unicodedata.normalize("NFD", clause_clean.replace("đ", "d"))
            if unicodedata.category(ch) != "Mn"
        )

        neg_pat = re.compile(
            r"\b(?:khong|ko|chua|chua tung|chua biet|khong biet|khong co|khong lam|khong su dung|khong dung|"
            r"khong thanh thao|khong phai the manh|khong chuyen|chua vung|chua kip|khong kip|chua co dip|"
            r"chua co kinh nghiem|chua ap dung|chua trien khai|it dung|it su dung|hiem khi dung|han che|"
            r"thay vi|ngoai tru|tranh dung|loai bo|"
            r"no|not|never|without|lack of|haven't|hasn't|didn't|don't|not familiar|not used|"
            r"not proficient|limited experience|instead of|except for|rarely used)\b"
        )
        neg_hits = [m.group(0) for m in neg_pat.finditer(clause_ascii)]
        if neg_hits:
            return {
                "context_type": "NEGATED",
                "label": "Phủ định / Hạn chế sử dụng",
                "max_m_k": 0.0,
                "signals": list(dict.fromkeys(neg_hits))[:4],
                "reason": f"Phát hiện từ ngữ phủ định hoặc loại trừ trong vế câu ({', '.join(list(dict.fromkeys(neg_hits))[:3])})."
            }

        action_pat = re.compile(
            r"\b(?:xay dung|phat trien|thiet ke|trien khai|toi uu|tich hop|viet|lap trinh|cau hinh|quan tri|"
            r"van hanh|su dung|ap dung|ket noi|truy van|kiem thu|bao tri|nang cap|chiu trach nhiem|dam nhan|"
            r"phu trach|thuc hien|luu tru|xu ly|build|built|develop|developed|design|designed|implement|"
            r"implemented|integrate|integrated|optimize|optimized|architect|architected|create|created|"
            r"manage|managed|configure|configured|maintain|maintained|deploy|deployed|tested|debugged)\b"
        )
        system_pat = re.compile(
            r"\b(?:du an|he thong|ung dung|module|chuc nang|dich vu|csdl|co so du lieu|may chu|bang|truy van|"
            r"project|system|application|app|api|restful|graphql|database|backend|server|service|microservice|"
            r"pipeline|container|endpoint|schema|query|production|staging|web|platform)\b"
        )
        passive_pat = re.compile(
            r"\b(?:dang tim hieu|tim hieu them|chi tim hieu|tim hieu so bo|muon hoc|mong muon hoc|du dinh|"
            r"doc qua|biet so qua|biet co ban|co ban|chua sau|moi tiep can|moi dung o|lam quen|tham khao|"
            r"chi biet ly thuyet|ly thuyet|mon hoc co so|bai tap nho|chi cai dat|hoc qua|tu hoc|dinh huong|"
            r"learning|studying|interested in|want to learn|basic knowledge|basic|beginner|familiar with|exposure to)\b"
        )
        strong_limit_pat = re.compile(
            r"\b(?:chi tim hieu|tim hieu so bo|moi dung o|chi cai dat|chi biet ly thuyet|bai tap nho|chua sau|hoc qua|basic|beginner)\b"
        )

        # Nếu là dòng tiêu đề liệt kê công nghệ ("Công nghệ sử dụng: ...", "Tech stack: ...") -> LISTED_ONLY
        if re.match(r"^(?:công nghệ sử dụng|cong nghe su dung|công nghệ|cong nghe|tech\s*stack|tools?|kỹ năng|ky nang)\s*:", clause_ascii.strip()):
            return {
                "context_type": "LISTED_ONLY",
                "label": "Liệt kê công nghệ",
                "max_m_k": 0.5,
                "signals": ["công nghệ sử dụng"],
                "reason": "Dòng liệt kê danh sách công nghệ sử dụng trong dự án, chưa mô tả hành động triển khai cụ thể."
            }

        action_hits = list(dict.fromkeys(m.group(0) for m in action_pat.finditer(clause_ascii)))
        system_hits = list(dict.fromkeys(m.group(0) for m in system_pat.finditer(clause_ascii)))
        passive_hits = list(dict.fromkeys(m.group(0) for m in passive_pat.finditer(clause_ascii)))
        has_strong_limit = bool(strong_limit_pat.search(clause_ascii))

        if passive_hits and (not action_hits or has_strong_limit):
            return {
                "context_type": "PASSIVE_OR_LEARNING",
                "label": "Tìm hiểu / Cơ bản",
                "max_m_k": 0.5,
                "signals": passive_hits[:4],
                "reason": f"Ngữ cảnh câu cho thấy mới ở mức tìm hiểu/cơ bản ({', '.join(passive_hits[:3])})."
            }

        if len(action_hits) >= 1 or (is_in_projects and len(system_hits) >= 1):
            signals = (action_hits + system_hits)[:4]
            return {
                "context_type": "ACTIVE_HANDS_ON",
                "label": "Thực chiến dự án",
                "max_m_k": 1.0,
                "signals": signals,
                "reason": f"Xác nhận ngữ cảnh thực chiến qua các từ khóa trong câu ({', '.join(signals)})."
            }

        return {
            "context_type": "LISTED_ONLY",
            "label": "Liệt kê kỹ năng",
            "max_m_k": 0.5,
            "signals": system_hits[:3],
            "reason": "Câu chỉ liệt kê kỹ năng, chưa thấy động từ triển khai/xây dựng cụ thể."
        }

    def _is_negated_in_clause(self, text_lower: str, match_start: int, match_end: Optional[int] = None) -> bool:
        """Kiểm tra ngữ cảnh phủ định dựa trên nguyên câu chứa từ khóa."""
        end_pos = match_end if match_end is not None else match_start + 1
        sent, rel_start, rel_end = self._extract_sentence_at(text_lower, match_start, end_pos)
        ctx = self._analyze_sentence_context(sent, rel_start, rel_end, is_in_projects=False)
        return ctx["context_type"] == "NEGATED"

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
                if self._is_negated_in_clause(text_lower, start_index, end_index + 1):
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

    def find_skill_evidence_with_context(
        self,
        text: str,
        skill_id: str,
        is_in_projects: bool = False
    ) -> Tuple[Optional[str], Optional[str], Optional[Dict[str, Any]]]:
        """
        Quét toàn bộ các câu chứa `skill_id`, phân tích ngữ cảnh từng câu đầy đủ,
        ưu tiên chọn câu có ngữ cảnh mạnh nhất (ACTIVE_HANDS_ON > LISTED_ONLY > PASSIVE_OR_LEARNING > NEGATED).
        Trả về (nguyên_câu_trích_dẫn, từ_khóa_khớp, phân_tích_ngữ_cảnh).
        """
        if not text or skill_id not in self.skills_dict:
            return None, None, None

        skill_info = self.skills_dict[skill_id]
        aliases = skill_info.get("aliases", [skill_info["name"].lower()])

        sentences = self._split_sentences_with_spans(text)
        priority_map = {
            "ACTIVE_HANDS_ON": 4,
            "LISTED_ONLY": 3,
            "PASSIVE_OR_LEARNING": 2,
            "NEGATED": 1,
        }
        best_candidate: Optional[Tuple[int, str, str, Dict[str, Any]]] = None

        for sent, _, _ in sentences:
            sent_lower = sent.lower()
            for alias in aliases:
                pattern = r"(?<![a-zA-Z0-9_#+])" + re.escape(alias) + r"(?![a-zA-Z0-9_#+])"
                match = re.search(pattern, sent_lower)
                if match:
                    matched_str = sent[match.start():match.end()]
                    ctx = self._analyze_sentence_context(
                        sent, match.start(), match.end(), is_in_projects=is_in_projects
                    )
                    prio = priority_map.get(ctx["context_type"], 0)
                    quote = sent if len(sent) <= 420 else (
                        ("..." if match.start() > 120 else "")
                        + sent[max(0, match.start() - 120):min(len(sent), match.end() + 240)]
                        + ("..." if match.end() + 240 < len(sent) else "")
                    )
                    if best_candidate is None or prio > best_candidate[0]:
                        best_candidate = (prio, quote, matched_str, ctx)
                    break

        if best_candidate:
            return best_candidate[1], best_candidate[2], best_candidate[3]
        return None, None, None

    def find_skill_evidence(self, text: str, skill_id: str) -> Tuple[Optional[str], Optional[str]]:
        """
        Tìm nguyên câu văn thực tế trong text chứa skill_id hoặc từ đồng nghĩa của nó.
        Trả về (nguyên_câu_trích_dẫn, từ_khóa_khớp).
        """
        quote, matched_str, _ = self.find_skill_evidence_with_context(text, skill_id, is_in_projects=False)
        return quote, matched_str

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

            ctx_analysis = None

            # 1. Kiểm tra Mức 2 (Có trong Dự án / Kinh nghiệm VÀ phải có ngữ cảnh thực chiến ACTIVE_HANDS_ON)
            if req_id in skills_in_projects:
                evidence_quote, matched_kw, ctx_analysis = self.find_skill_evidence_with_context(
                    projects_section_text, req_id, is_in_projects=True
                )
                ctype = (ctx_analysis or {}).get("context_type", "")
                if ctype == "ACTIVE_HANDS_ON":
                    m_k = 1.0
                    level = "Mức 2 (Có bằng chứng trong Dự án/Kinh nghiệm)"
                    location = "Mục Dự Án / Kinh Nghiệm Thực Tế"
                elif ctype == "PASSIVE_OR_LEARNING":
                    m_k = 0.5
                    level = "Mức 1 (Ngữ cảnh tìm hiểu / cơ bản trong Dự án)"
                    location = "Mục Dự Án / Kinh Nghiệm (Mức tìm hiểu)"
                else:
                    m_k = 0.5
                    level = "Mức 1 (Chỉ liệt kê trong mục Dự án - Chưa có câu hành động)"
                    location = "Mục Dự Án (Liệt kê công nghệ)"
            # 2. Kiểm tra Mức 1 (Chỉ liệt kê ở mục Kỹ năng hoặc nhắc rời rạc)
            elif req_id in skills_in_list or req_id in skills_in_full:
                m_k = 0.5
                level = "Mức 1 (Chỉ liệt kê rời rạc - Cần HR xác minh)"
                location = "Mục Kỹ Năng (Liệt kê)" if req_id in skills_in_list else "Toàn văn CV"
                search_scope = skills_section_text if req_id in skills_in_list else full_cv_text
                evidence_quote, matched_kw, ctx_analysis = self.find_skill_evidence_with_context(
                    search_scope, req_id, is_in_projects=False
                )
            # 3. Ngữ cảnh phủ định (ưu tiên báo rõ trước khi xét kỹ năng liên quan)
            elif req_id in negated_skills:
                m_k = 0.0
                level = "Mức 0 (Phủ định — Ứng viên ghi chưa/không làm kỹ năng này)"
                location = "Phát hiện ngữ cảnh phủ định trong CV"
                evidence_quote, matched_kw, ctx_analysis = self.find_skill_evidence_with_context(
                    full_cv_text, req_id, is_in_projects=False
                )
            # 4. Kỹ năng liên quan (Trích xuất luôn ngữ cảnh câu văn thực tế của từ khóa liên quan)
            elif any(rel in skills_in_full for rel in related_ids):
                matched_rel_ids = [r for r in related_ids if r in skills_in_full]
                matched_rels = [self.skills_dict.get(r, {}).get("name", r) for r in matched_rel_ids]
                primary_rel = matched_rel_ids[0]
                m_k = 0.0
                if primary_rel in skills_in_projects:
                    evidence_quote, matched_kw, ctx_analysis = self.find_skill_evidence_with_context(
                        projects_section_text, primary_rel, is_in_projects=True
                    )
                    location = f"Mục Dự Án (Kỹ năng liên quan: {matched_rels[0]})"
                else:
                    rel_scope = skills_section_text if primary_rel in skills_in_list else full_cv_text
                    evidence_quote, matched_kw, ctx_analysis = self.find_skill_evidence_with_context(
                        rel_scope, primary_rel, is_in_projects=False
                    )
                    location = f"Kỹ năng liên quan trong CV: {', '.join(matched_rels)}"
                level = f"Mức 0 (Có kỹ năng liên quan: {', '.join(matched_rels)} - Cần HR xem xét)"
                matched_kw = matched_kw or (matched_rels[0] if matched_rels else req_name)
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
                "matched_keyword": matched_kw or req_name,
                "context_analysis": ctx_analysis
            }
            total_score += m_k

        score = (total_score / len(required_skills)) if required_skills else 0.0

        return {
            "score": round(score, 3),
            "details": details
        }

    def extract_all_skill_contexts(
        self,
        full_cv_text: str,
        projects_section_text: str = "",
        target_skills: Optional[List[str]] = None
    ) -> List[Dict[str, Any]]:
        """
        Quét toàn bộ các câu trong CV để trả về danh sách mọi kỹ năng tìm thấy kèm
        ngữ cảnh câu & màu tô (evidence=xanh, warning=vàng, error=đỏ) phục vụ tô màu đa ngữ cảnh trên UI.
        """
        if not full_cv_text:
            return []

        target_set = {self.resolve_skill_id(s) for s in (target_skills or []) if s}
        proj_lower = (projects_section_text or "").lower()
        sentences = self._split_sentences_with_spans(full_cv_text)

        results: List[Dict[str, Any]] = []
        seen_pairs = set()
        prev_was_negated = False

        for sent, _, _ in sentences:
            sent_lower = sent.lower()
            is_in_proj = bool(proj_lower and sent_lower in proj_lower)
            sent_ascii = "".join(
                ch for ch in unicodedata.normalize("NFD", sent_lower.replace("đ", "d"))
                if unicodedata.category(ch) != "Mn"
            )
            inherits_prev_neg = prev_was_negated and bool(
                re.search(r"\b(?:cung vay|tuong tu|cung the|cung khong|cung chua|as well|neither)\b", sent_ascii)
            )
            sent_has_neg = False

            for end_idx, (matched_alias, skill_id) in self.automaton.iter(sent_lower):
                if target_set and skill_id not in target_set:
                    continue
                start_idx = end_idx - len(matched_alias) + 1
                if not self._is_word_boundary_match(sent_lower, start_idx, end_idx + 1, matched_alias):
                    continue
                matched_kw = sent[start_idx:end_idx + 1]
                pair_key = (skill_id, sent_lower[:80])
                if pair_key in seen_pairs:
                    continue
                seen_pairs.add(pair_key)

                ctx = self._analyze_sentence_context(sent, start_idx, end_idx + 1, is_in_projects=is_in_proj)
                if inherits_prev_neg and ctx["context_type"] != "ACTIVE_HANDS_ON":
                    ctx = {
                        "context_type": "NEGATED",
                        "label": "Phủ định liên kết câu trước",
                        "max_m_k": 0.0,
                        "signals": ["cung vay / tuong tu"],
                        "reason": "Câu liên kết phủ định với câu ngay trước đó."
                    }

                ctype = ctx["context_type"]
                if ctype == "NEGATED":
                    sent_has_neg = True
                    tone = "error"
                elif ctype == "ACTIVE_HANDS_ON":
                    tone = "evidence"
                else:
                    tone = "warning"

                results.append({
                    "skill_id": skill_id,
                    "skill_name": self.skills_dict.get(skill_id, {}).get("name", skill_id),
                    "matched_keyword": matched_kw,
                    "sentence": sent,
                    "context_type": ctype,
                    "label": ctx["label"],
                    "reason": ctx["reason"],
                    "tone": tone
                })
            prev_was_negated = sent_has_neg

        return results
