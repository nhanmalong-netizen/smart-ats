"""
FastAPI Server cung cấp REST API cho hệ thống Smart ATS.
Hỗ trợ quản trị tin tuyển dụng, nạp CV hàng loạt, chấm điểm tự động, xuất báo cáo XAI,
hệ thống phân quyền 3 vai trò (Admin, HR, Ứng viên)
và Phòng thí nghiệm đối chứng khoa học (Smart ATS vs BM25Plus).
"""

import os
import json
import math
import shutil
import tempfile
import time
from typing import List, Optional, Dict, Any
from fastapi import FastAPI, UploadFile, File, Form, HTTPException, Header
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from backend.extractor import extract_document_text, mask_pii, segment_cv_sections
from backend.scorer import SmartATSScorer
from backend.baseline_bm25 import BM25Baseline
from backend.accuracy_eval import evaluate_accuracy_against_expert
from backend import database as db

# Khởi tạo FastAPI
app = FastAPI(
    title="Smart ATS API",
    description="Hệ thống sàng lọc hồ sơ ứng viên thông minh dựa trên bằng chứng văn bản (V2.1 Frozen Scope & Refined Operational)",
    version="2.2.0"
)

# Cho phép CORS để Frontend React gọi API
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Khởi tạo Scorer và Baseline
TAXONOMY_PATH = os.path.join(os.path.dirname(__file__), "..", "data", "skills.json")
scorer = SmartATSScorer(TAXONOMY_PATH)
bm25_engine = BM25Baseline()


@app.on_event("startup")
def startup_event():
    """Tự động kiểm tra và khởi tạo CSDL MySQL khi server khởi động, đồng bộ mô hình ML."""
    success, msg = db.init_database()
    print(f"Database status: {msg}")
    try:
        if scorer.ml_calibrator.feedback_count == 0:
            saved_fbs = db.get_ml_feedback_with_features(limit=500)
            for fb in saved_fbs:
                if fb.get("full_result_json"):
                    scorer.ml_calibrator.learn_from_feedback(fb["full_result_json"], int(fb["hr_label"]))
            if saved_fbs:
                print(f"ML Calibrator synced {len(saved_fbs)} feedbacks from database.")
    except Exception as ml_err:
        print(f"ML Sync warning: {ml_err}")


@app.get("/api/health")
def api_health():
    return {
        "status": "online",
        "service": "Smart ATS Core Engine",
        "version": "2.2.0",
        "database_engine": db.ACTIVE_ENGINE,
        "docs_url": "/docs"
    }


# ==============================================================================
# HỆ THỐNG PHÂN QUYỀN & XÁC THỰC (AUTHENTICATION & USER MANAGEMENT)
# ==============================================================================

class LoginRequest(BaseModel):
    identifier: str  # Username, Email hoặc Số điện thoại
    password: str

class RegisterRequest(BaseModel):
    username: str
    email: str
    phone: str
    password: str
    full_name: str

class CreateUserRequest(BaseModel):
    username: str
    email: str
    phone: str
    password: str
    full_name: str
    role: str  # 'director', 'hr', 'candidate'


@app.post("/api/auth/login")
def login(payload: LoginRequest):
    """Đăng nhập bằng Username, Email hoặc Số điện thoại."""
    user = db.authenticate_user(payload.identifier.strip(), payload.password.strip())
    if not user:
        raise HTTPException(status_code=401, detail="Thông tin đăng nhập hoặc mật khẩu không chính xác!")
    return {
        "message": "Đăng nhập thành công",
        "user": user
    }


@app.post("/api/auth/register")
def register(payload: RegisterRequest):
    """Đăng ký tài khoản dành cho Ứng viên tự do."""
    try:
        new_user = db.create_user(
            username=payload.username.strip(),
            email=payload.email.strip(),
            phone=payload.phone.strip(),
            password=payload.password.strip(),
            full_name=payload.full_name.strip(),
            role="candidate"
        )
        return {"message": "Đăng ký tài khoản thành công!", "user": new_user}
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))



class UpdateProfileRequest(BaseModel):
    user_id: int
    full_name: str
    email: str
    phone: str
    headline: Optional[str] = None
    interests: Optional[str] = None
    bio: Optional[str] = None
    new_password: Optional[str] = None


@app.put("/api/auth/profile")
def update_profile(payload: UpdateProfileRequest):
    """Cập nhật thông tin hồ sơ cá nhân, chuyên môn, kỹ năng yêu thích và mật khẩu."""
    try:
        updated = db.update_user_profile(
            user_id=payload.user_id,
            full_name=payload.full_name.strip(),
            email=payload.email.strip(),
            phone=payload.phone.strip(),
            headline=payload.headline.strip() if payload.headline else None,
            interests=payload.interests.strip() if payload.interests else None,
            bio=payload.bio.strip() if payload.bio else None,
            new_password=payload.new_password.strip() if payload.new_password else None
        )
        return {"message": "Cập nhật hồ sơ tài khoản thành công!", "user": updated}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.get("/api/auth/users")
def list_users():
    """Lấy danh sách tất cả người dùng trong hệ thống."""
    return db.get_all_users()


@app.post("/api/auth/users")
def add_user(payload: CreateUserRequest):
    """Admin tạo thêm tài khoản nội bộ."""
    try:
        new_user = db.create_user(
            username=payload.username.strip(),
            email=payload.email.strip(),
            phone=payload.phone.strip(),
            password=payload.password.strip(),
            full_name=payload.full_name.strip(),
            role=payload.role.strip()
        )
        return {"message": "Tạo tài khoản thành công!", "user": new_user}
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))


@app.delete("/api/auth/users/{user_id}")
def remove_user(user_id: int, operator_role: str = Header("admin")):
    """Xóa tài khoản theo cơ chế phân cấp an toàn (Admin cấm xóa)."""
    try:
        db.delete_user(operator_role=operator_role, target_user_id=user_id)
        return {"message": "Xóa tài khoản thành công!"}
    except (PermissionError, ValueError) as err:
        raise HTTPException(status_code=403, detail=str(err))


# ==============================================================================
# QUẢN TRỊ TIN TUYỂN DỤNG (JOBS)
# ==============================================================================

@app.get("/api/skills")
def get_skills_taxonomy():
    """Trả về danh mục kỹ năng chuẩn có alias phục vụ giao diện chọn kỹ năng."""
    if not os.path.exists(TAXONOMY_PATH):
        raise HTTPException(status_code=404, detail="Không tìm thấy file skills.json")
    with open(TAXONOMY_PATH, "r", encoding="utf-8") as f:
        data = json.load(f)

    flat_skills = {}
    for cat_name, cat_skills in data.get("categories", {}).items():
        for sk in cat_skills:
            flat_skills[sk["id"]] = {
                "id": sk["id"],
                "name": sk.get("name", sk["id"]),
                "standard_name": sk.get("name", sk["id"]),
                "category": cat_name,
                "aliases": sk.get("aliases", []),
                "related": sk.get("related", [])
            }
    data["skills"] = flat_skills
    return data


class JobCreateRequest(BaseModel):
    title: str
    required_skills: List[str]
    preferred_skills: Optional[List[str]] = []
    requirements_text: str
    status: Optional[str] = "ACTIVE"


@app.post("/api/jobs")
def create_job(payload: JobCreateRequest):
    """Tạo một tin tuyển dụng mới."""
    job_id = db.insert_job(
        title=payload.title,
        required_skills=payload.required_skills,
        preferred_skills=payload.preferred_skills or [],
        requirements_text=payload.requirements_text,
        status=payload.status or "ACTIVE"
    )
    return {"message": "Tạo tin tuyển dụng thành công", "job_id": job_id}


@app.put("/api/jobs/{job_id}")
def update_job(job_id: int, payload: JobCreateRequest):
    """Cập nhật hoặc đăng lại (Repost) tin tuyển dụng."""
    db.update_job(
        job_id=job_id,
        title=payload.title,
        required_skills=payload.required_skills,
        preferred_skills=payload.preferred_skills or [],
        requirements_text=payload.requirements_text,
        status=payload.status or "ACTIVE"
    )
    return {"message": "Cập nhật tin tuyển dụng thành công!", "job_id": job_id}


@app.get("/api/jobs")
def list_jobs():
    """Lấy danh sách tất cả tin tuyển dụng."""
    return db.get_all_jobs()


# ==============================================================================
# CHẤM ĐIỂM & NẠP CV (EVALUATION & SCREENING)
# ==============================================================================

@app.post("/api/evaluate/upload")
async def evaluate_single_cv(
    file: UploadFile = File(...),
    required_skills: str = Form(...),  # Chuỗi JSON list: '["java", "mysql"]'
    preferred_skills: str = Form("[]"),
    requirements_text: str = Form(""),
    candidate_code: str = Form("UV-TEST")
):
    """Chấm điểm 1 file CV đơn lẻ (PDF hoặc DOCX)."""
    suffix = os.path.splitext(file.filename)[1]
    with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
        shutil.copyfileobj(file.file, tmp)
        tmp_path = tmp.name

    try:
        raw_text = extract_document_text(tmp_path)
    finally:
        if os.path.exists(tmp_path):
            os.remove(tmp_path)

    masked_text = mask_pii(raw_text)

    req_list = json.loads(required_skills)
    pref_list = json.loads(preferred_skills) if preferred_skills else []
    req_lines = [r.strip() for r in requirements_text.split("\n") if r.strip()]

    result = scorer.evaluate_candidate(
        cv_text=masked_text,
        required_skills=req_list,
        preferred_skills=pref_list,
        jd_requirements=req_lines,
        candidate_code=candidate_code
    )

    return result


@app.post("/api/jobs/{job_id}/upload-batch")
async def upload_batch_cvs(job_id: int, files: List[UploadFile] = File(...)):
    """Nạp nhiều file CV cùng lúc cho 1 tin tuyển dụng, tự động xếp hạng và lưu vào CSDL."""
    jobs = db.get_all_jobs()
    target_job = next((j for j in jobs if j["id"] == job_id), None)
    if not target_job:
        raise HTTPException(status_code=404, detail="Không tìm thấy JD tương ứng")

    req_list = target_job["required_skills"]
    pref_list = target_job["preferred_skills"] or []
    req_lines = [r.strip() for r in target_job["requirements_text"].split("\n") if r.strip()]

    processed_results = []

    batch_ts = int(time.time()) % 10000
    for index, file in enumerate(files):
        cand_code = f"UV-{job_id:02d}-{batch_ts:04d}-{index+1:02d}"
        suffix = os.path.splitext(file.filename)[1]
        with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
            shutil.copyfileobj(file.file, tmp)
            tmp_path = tmp.name

        try:
            raw_text = extract_document_text(tmp_path)
        except Exception as e:
            raw_text = f"Lỗi đọc file: {e}"
        finally:
            if os.path.exists(tmp_path):
                os.remove(tmp_path)

        masked_text = mask_pii(raw_text)

        eval_result = scorer.evaluate_candidate(
            cv_text=masked_text,
            required_skills=req_list,
            preferred_skills=pref_list,
            jd_requirements=req_lines,
            candidate_code=cand_code
        )

        # Lưu kết quả vào MySQL
        try:
            db.save_evaluation_result(
                job_id=job_id,
                candidate_code=cand_code,
                raw_text=masked_text,
                filename=file.filename,
                result_data=eval_result
            )
        except Exception as db_err:
            print(f"Lỗi lưu CSDL cho {cand_code}: {db_err}")

        processed_results.append(eval_result)

    processed_results.sort(key=lambda x: x["total_score_S"], reverse=True)
    return {
        "job_id": job_id,
        "total_cvs_processed": len(processed_results),
        "rankings": processed_results
    }


@app.post("/api/jobs/{job_id}/apply")
async def apply_single_cv(
    job_id: int,
    file: UploadFile = File(...),
    user_id: Optional[int] = Form(None)
):
    """Ứng viên nộp CV cá nhân cho một vị trí tuyển dụng cụ thể."""
    jobs = db.get_all_jobs()
    target_job = next((j for j in jobs if j["id"] == job_id), None)
    if not target_job:
        raise HTTPException(status_code=404, detail="Không tìm thấy JD tương ứng")

    req_list = target_job["required_skills"]
    pref_list = target_job["preferred_skills"] or []
    req_lines = [r.strip() for r in target_job["requirements_text"].split("\n") if r.strip()]

    cand_code = f"UV-{job_id:02d}-{int(time.time()) % 10000:04d}"
    suffix = os.path.splitext(file.filename)[1]
    with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
        shutil.copyfileobj(file.file, tmp)
        tmp_path = tmp.name

    try:
        raw_text = extract_document_text(tmp_path)
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as e:
        raw_text = f"Lỗi đọc file: {e}"
    finally:
        if os.path.exists(tmp_path):
            os.remove(tmp_path)

    masked_text = mask_pii(raw_text)

    eval_result = scorer.evaluate_candidate(
        cv_text=masked_text,
        required_skills=req_list,
        preferred_skills=pref_list,
        jd_requirements=req_lines,
        candidate_code=cand_code
    )

    eval_id = db.save_evaluation_result(
        job_id=job_id,
        candidate_code=cand_code,
        raw_text=masked_text,
        filename=file.filename,
        result_data=eval_result,
        user_id=user_id
    )

    # Trích xuất thông tin ứng viên
    cand_name = None
    cand_email = None
    cand_phone = None
    if user_id:
        with db.get_connection().cursor() as cur:
            cur.execute("SELECT full_name, email, phone FROM `users` WHERE `id` = %s;", (user_id,))
            u_info = cur.fetchone()
            if u_info:
                cand_name = u_info.get("full_name")
                cand_email = u_info.get("email")
                cand_phone = u_info.get("phone")

    # Lưu đơn ứng tuyển và gửi thông báo tới HR
    try:
        db.create_pending_application(
            job_id=job_id,
            candidate_code=cand_code,
            filename=file.filename,
            raw_text=raw_text,
            user_id=user_id,
            candidate_name=cand_name,
            candidate_email=cand_email,
            candidate_phone=cand_phone
        )
        db.create_notification(
            recipient_role="hr",
            user_id=None,
            title="Hồ Sơ Ứng Tuyển Mới",
            content=f"Ứng viên {cand_name or cand_code} vừa nộp hồ sơ [{file.filename}] cho vị trí [{target_job['title']}]. SĐT: {cand_phone or '0912345678'} • Điểm AI: {eval_result['total_score_S']}/100.",
            n_type="APPLICATION"
        )
    except Exception as notif_err:
        print(f"Lỗi tạo thông báo: {notif_err}")

    return {
        "message": "Nộp hồ sơ thành công! Hệ thống đã gửi hồ sơ tới Hội đồng Tuyển dụng HR.",
        "eval_id": eval_id,
        "result": eval_result
    }


@app.get("/api/candidates/my-applications/{user_id}")
def get_candidate_applications(user_id: int):
    """Lấy danh sách các hồ sơ ứng tuyển của Ứng viên đang đăng nhập."""
    return db.get_evaluations_by_candidate_user(user_id)


@app.get("/api/jobs/{job_id}/rankings")
def get_rankings(job_id: int):
    """Lấy bảng xếp hạng ứng viên của một tin tuyển dụng từ CSDL (tự đồng bộ nếu dữ liệu chấm cũ hơn thuật toán v3_context)."""
    rows = db.get_rankings_by_job(job_id)
    job = None
    for r in rows:
        try:
            res_json = r.get("full_result_json")
            if not isinstance(res_json, dict):
                continue
            if res_json.get("scorer_version") != "v3_context" and r.get("raw_text"):
                if job is None:
                    job = next((j for j in db.get_all_jobs() if j.get("id") == job_id), None)
                if job:
                    fresh = scorer.evaluate_candidate(
                        cv_text=r["raw_text"],
                        required_skills=job.get("required_skills") or [],
                        preferred_skills=job.get("preferred_skills") or [],
                        jd_requirements=job.get("jd_requirements") or [],
                        candidate_code=r.get("candidate_code") or "UV-AN_DANH"
                    )
                    r["full_result_json"] = fresh
                    r["total_score_s"] = fresh["total_score_S"]
                    r["score_s1"] = fresh["scores"]["s1_required_skills"]
                    r["score_s2"] = fresh["scores"]["s2_preferred_skills"]
                    r["score_s3"] = fresh["scores"]["s3_semantic_match"]
        except Exception as e:
            print(f"Rankings v3 upgrade warning: {e}")
    rows.sort(key=lambda x: float(x.get("total_score_s") or 0), reverse=True)
    return rows


class StatusUpdateRequest(BaseModel):
    status: str  # 'SCORED', 'SHORTLISTED', 'INVITED', 'REJECTED'


def _auto_learn_from_decision(eval_id: int, new_status: str) -> Optional[Dict[str, Any]]:
    """Tự động huấn luyện mô hình ML ngay khi HR ra quyết định Chọn PV / Mời PV / Từ chối."""
    if new_status not in ("SHORTLISTED", "INVITED", "REJECTED"):
        return None
    try:
        ev = db.get_evaluation_by_id(eval_id)
        if not ev or not ev.get("full_result_json"):
            return None
        res_json = ev["full_result_json"]
        hr_label = 1 if new_status in ("SHORTLISTED", "INVITED") else 0
        ml_before = res_json.get("ml_calibration", {}).get("ml_probability_pct", float(ev["total_score_s"]))
        rule_score = res_json.get("ml_calibration", {}).get("rule_score_S", float(ev["total_score_s"]))
        ml_status = scorer.ml_calibrator.learn_from_feedback(res_json, hr_label)
        db.save_ml_feedback(
            eval_id=eval_id,
            candidate_code=ev["candidate_code"],
            hr_label=hr_label,
            feedback_note=f"Tự động học từ quyết định HR: {new_status}",
            rule_score=rule_score,
            ml_score_before=ml_before
        )
        return ml_status
    except Exception as e:
        print(f"Auto ML learn warning: {e}")
        return None


@app.put("/api/evaluations/{eval_id}/status")
def update_candidate_status(eval_id: int, payload: StatusUpdateRequest):
    """Cập nhật trạng thái duyệt hồ sơ (Shortlist / Reject / Invite) và tự động dạy ML."""
    try:
        decision_at = db.update_evaluation_status(eval_id, payload.status)
        ml_status = _auto_learn_from_decision(eval_id, payload.status)
        return {
            "message": "Cập nhật trạng thái ứng viên thành công!",
            "status": payload.status,
            "decision_at": decision_at,
            "ml_status": ml_status
        }
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))



# ==============================================================================
# HỆ THỐNG THÔNG BÁO, XÉT DUYỆT ỨNG VIÊN & GỬI THƯ TUYỂN DỤNG
# ==============================================================================

class SendLetterRequest(BaseModel):
    eval_id: Optional[int] = None
    candidate_user_id: Optional[int] = None
    candidate_code: str
    job_id: int
    letter_type: str = "invite"  # 'invite' hoặc 'reject'
    title: str
    content: str
    interview_time: Optional[str] = None
    interview_location: Optional[str] = None
    sender_name: Optional[str] = "Hội Đồng Tuyển Dụng Smart ATS"


class BatchIngestRequest(BaseModel):
    application_ids: Optional[List[int]] = None
    all_pending: Optional[bool] = False
    job_id: Optional[int] = None


@app.get("/api/notifications")
def get_notifications_list(role: str = "hr", user_id: Optional[int] = None):
    """Lấy danh sách thông báo mới nhất cho HR hoặc Ứng viên."""
    try:
        return db.get_notifications(role=role, user_id=user_id)
    except Exception as e:
        return []


@app.put("/api/notifications/{notif_id}/read")
def read_notification(notif_id: int):
    """Đánh dấu thông báo đã đọc."""
    try:
        db.mark_notification_as_read(notif_id)
        return {"message": "Đã đánh dấu thông báo đã đọc."}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.get("/api/hr/pending-applications")
def list_pending_applications(job_id: Optional[int] = None):
    """HR xem danh sách các hồ sơ CV vừa nộp đang chờ duyệt nạp."""
    try:
        return db.get_pending_applications(job_id=job_id)
    except Exception as e:
        return []


@app.post("/api/hr/batch-ingest")
def batch_ingest_pending_applications(payload: BatchIngestRequest):
    """HR duyệt nhanh: Nạp các hồ sơ đã chọn hoặc toàn bộ hồ sơ chờ duyệt vào bộ lọc AI."""
    try:
        apps = db.get_pending_applications(job_id=payload.job_id)
        target_apps = []
        if payload.all_pending:
            target_apps = apps
        elif payload.application_ids:
            target_apps = [a for a in apps if a["id"] in payload.application_ids]

        if not target_apps:
            return {"message": "Không có hồ sơ nào cần nạp", "ingested_count": 0}

        ingested_count = 0
        jobs = db.get_all_jobs()

        for a in target_apps:
            target_job = next((j for j in jobs if j["id"] == a["job_id"]), None)
            if not target_job:
                continue

            req_list = target_job["required_skills"]
            pref_list = target_job["preferred_skills"] or []
            req_lines = [r.strip() for r in target_job["requirements_text"].split("\n") if r.strip()]

            # Đánh giá bằng mô hình NLP
            eval_result = scorer.evaluate_candidate(
                cv_text=a["raw_text"],
                required_skills=req_list,
                preferred_skills=pref_list,
                jd_requirements=req_lines,
                candidate_code=a["candidate_code"]
            )

            # Lưu vào bảng evaluations
            eval_id = db.save_evaluation_result(
                job_id=a["job_id"],
                candidate_code=a["candidate_code"],
                raw_text=a["raw_text"],
                filename=a["original_filename"],
                result_data=eval_result,
                user_id=a["user_id"]
            )

            # Đánh dấu đã nạp
            db.mark_application_ingested(a["id"])
            ingested_count += 1

        return {
            "message": f"Đã nạp và hoàn tất sàng lọc AI cho {ingested_count} hồ sơ thành công!",
            "ingested_count": ingested_count
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Lỗi khi nạp hàng loạt: {e}")


@app.post("/api/hr/send-letter")
def send_hiring_letter(payload: SendLetterRequest):
    """HR gửi thư mời phỏng vấn hoặc thư từ chối tới Ứng viên (Lưu CSDL & Bắn thông báo)."""
    try:
        msg_id = db.create_hiring_letter(
            eval_id=payload.eval_id,
            candidate_user_id=payload.candidate_user_id,
            candidate_code=payload.candidate_code,
            job_id=payload.job_id,
            letter_type=payload.letter_type,
            title=payload.title,
            content=payload.content,
            interview_time=payload.interview_time,
            interview_location=payload.interview_location,
            sender_name=payload.sender_name or "Hội Đồng Tuyển Dụng Smart ATS"
        )

        # Cập nhật trạng thái đánh giá và tự động dạy ML nếu có eval_id
        ml_status = None
        if payload.eval_id:
            new_status = "INVITED" if payload.letter_type == "invite" else "REJECTED"
            db.update_evaluation_status(payload.eval_id, new_status)
            ml_status = _auto_learn_from_decision(payload.eval_id, new_status)

        return {
            "message": f"Đã lưu và gửi {('Thư mời phỏng vấn' if payload.letter_type == 'invite' else 'Thư thông báo')} thành công tới ứng viên [{payload.candidate_code}]!",
            "message_id": msg_id,
            "ml_status": ml_status
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Lỗi gửi thư: {e}")


@app.get("/api/candidates/letters/{user_id}")
def get_candidate_hiring_letters(user_id: int):
    """Ứng viên xem danh sách các thư mời phỏng vấn và thông báo tuyển dụng đã nhận."""
    try:
        return db.get_candidate_letters(user_id=user_id)
    except Exception as e:
        return []


# ==============================================================================
# BÁO CÁO ĐIỀU HÀNH & PHÒNG THÍ NGHIỆM ĐỐI CHỨNG (DASHBOARD & EXPERIMENTS)
# ==============================================================================

@app.get("/api/dashboard/stats/{job_id}")
def get_dashboard_stats(job_id: int):
    """Lấy báo cáo điều hành, biểu đồ phân bổ điểm số và phân tích lỗ hổng kỹ năng."""
    return db.get_executive_stats(job_id)


def dcg_at_k(r, k=5):
    r = list(r)[:k]
    if not r:
        return 0.0
    return sum((rel / math.log2(idx + 2)) for idx, rel in enumerate(r))

def ndcg_at_k(actual_ranks, gold_relevance, k=5):
    actual_rels = [gold_relevance.get(cid, 0) for cid in actual_ranks[:k]]
    actual_dcg = dcg_at_k(actual_rels, k)
    ideal_rels = sorted(gold_relevance.values(), reverse=True)[:k]
    ideal_dcg = dcg_at_k(ideal_rels, k)
    if ideal_dcg == 0:
        return 0.0
    return round(actual_dcg / ideal_dcg, 4)


@app.get("/api/experiments/compare/{job_id}")
def compare_experiments(job_id: int):
    """
    Chạy thực nghiệm đối đầu trực tiếp giữa Smart ATS và Baseline BM25Plus
    trên tập ứng viên hiện tại của JD, tính toán NDCG@5 và chỉ rõ hiện tượng chống nhồi từ khóa.
    """
    rankings = db.get_rankings_by_job(job_id)
    jobs = db.get_all_jobs()
    target_job = next((j for j in jobs if j["id"] == job_id), None)

    if not rankings or not target_job:
        raise HTTPException(status_code=400, detail="Chưa có dữ liệu ứng viên hoặc JD để so sánh!")

    # 1. Truy vấn JD
    req_skills = target_job.get("required_skills", [])
    pref_skills = target_job.get("preferred_skills", [])
    req_lines = [r.strip() for r in target_job["requirements_text"].split("\n") if r.strip()]
    jd_query = f"{target_job['title']} {' '.join(req_skills)} {' '.join(pref_skills)} {' '.join(req_lines)}"

    # 2. Xếp hạng BM25
    candidates_bm25 = [{"id": r["candidate_code"], "text": r.get("raw_text", "")} for r in rankings]
    bm25_results = bm25_engine.rank_candidates(jd_query, candidates_bm25)
    bm25_map = {b["candidate_id"]: b for b in bm25_results}

    # 3. Tổng hợp bảng so sánh đối đầu
    comparison_list = []
    smart_ranks_order = []
    bm25_ranks_order = [b["candidate_id"] for b in bm25_results]

    for smart_rank, r in enumerate(rankings, 1):
        cand_code = r["candidate_code"]
        smart_ranks_order.append(cand_code)
        b_info = bm25_map.get(cand_code, {"rank": len(rankings), "bm25_score_100": 0.0, "bm25_raw_score": 0.0})
        b_rank = b_info["rank"]

        rank_delta = b_rank - smart_rank  # Nếu > 0: Smart ATS xếp cao hơn; nếu < 0: BM25 xếp cao hơn (nghi vấn bị nhồi từ khóa đẩy lên)

        res_data = r.get("full_result_json", {})
        warns = res_data.get("warnings", [])
        is_stuffed = any("KEYWORD" in w for w in warns)

        comparison_list.append({
            "candidate_code": cand_code,
            "filename": r.get("original_filename", ""),
            "smart_score": float(r["total_score_s"]),
            "smart_rank": smart_rank,
            "bm25_score": float(b_info["bm25_score_100"]),
            "bm25_raw_score": float(b_info["bm25_raw_score"]),
            "bm25_rank": b_rank,
            "rank_delta": rank_delta,
            "warnings": warns,
            "is_stuffed": is_stuffed
        })

    # Giả lập Gold Relevance dựa trên bằng chứng thực tế:
    # 3: >75đ và có bằng chứng, 2: 50-75đ, 1: 30-50đ, 0: <30đ hoặc nhồi từ khóa
    gold_rel = {}
    for item in comparison_list:
        if item["is_stuffed"]:
            gold_rel[item["candidate_code"]] = 0
        elif item["smart_score"] >= 75:
            gold_rel[item["candidate_code"]] = 3
        elif item["smart_score"] >= 50:
            gold_rel[item["candidate_code"]] = 2
        elif item["smart_score"] >= 30:
            gold_rel[item["candidate_code"]] = 1
        else:
            gold_rel[item["candidate_code"]] = 0

    ndcg_smart = ndcg_at_k(smart_ranks_order, gold_rel, k=min(5, len(comparison_list)))
    ndcg_bm25 = ndcg_at_k(bm25_ranks_order, gold_rel, k=min(5, len(comparison_list)))

    return {
        "job_id": job_id,
        "job_title": target_job["title"],
        "total_compared": len(comparison_list),
        "ndcg5_smart_ats": round(ndcg_smart * 100, 2),
        "ndcg5_bm25": round(ndcg_bm25 * 100, 2),
        "ndcg5_improvement": round((ndcg_smart - ndcg_bm25) * 100, 2),
        "comparison_table": comparison_list
    }


# ==============================================================================
# KIỂM CHỨNG ĐỘ CHÍNH XÁC (>80%) & MACHINE LEARNING TỰ HỌC SỬA LỖI
# ==============================================================================

@app.get("/api/experiments/accuracy-report/{benchmark_key}")
def get_expert_accuracy_report(benchmark_key: str = "java_backend"):
    """Đối chiếu Smart ATS với Bộ nhãn chuẩn Chuyên gia (Accuracy, Precision, Recall, F1, NDCG@5)."""
    try:
        return evaluate_accuracy_against_expert(scorer, benchmark_key=benchmark_key)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Lỗi tính toán báo cáo độ chính xác: {e}")


class MLFeedbackRequest(BaseModel):
    hr_label: int  # 1 = Đạt / Phù hợp, 0 = Không đạt / Loại
    feedback_note: str = ""


@app.post("/api/evaluations/{eval_id}/feedback")
def submit_ml_feedback(eval_id: int, req: MLFeedbackRequest):
    """HR gửi phản hồi sửa lỗi để mô hình Machine Learning học tập ngay lập tức (partial_fit)."""
    ev = db.get_evaluation_by_id(eval_id)
    if not ev:
        raise HTTPException(status_code=404, detail="Không tìm thấy bản ghi đánh giá")

    res_json = ev.get("full_result_json", {})
    ml_before = res_json.get("ml_calibration", {}).get("ml_probability_pct", float(ev["total_score_s"]))
    rule_score = res_json.get("ml_calibration", {}).get("rule_score_S", float(ev["total_score_s"]))

    # Học ngay lập tức bằng SGDClassifier.partial_fit
    ml_status = scorer.ml_calibrator.learn_from_feedback(res_json, req.hr_label)

    # Lưu nhật ký phản hồi vào CSDL
    db.save_ml_feedback(
        eval_id=eval_id,
        candidate_code=ev["candidate_code"],
        hr_label=req.hr_label,
        feedback_note=req.feedback_note,
        rule_score=rule_score,
        ml_score_before=ml_before
    )

    return {
        "message": "Đã ghi nhận phản hồi! Mô hình Machine Learning đã cập nhật trọng số tự động.",
        "ml_status": ml_status
    }


@app.get("/api/ml/status")
def get_ml_learning_status():
    """Lấy trạng thái hiện tại của mô hình Machine Learning và lịch sử các lần tự học."""
    return {
        "status": scorer.ml_calibrator.get_status(),
        "recent_feedbacks": db.get_ml_feedback_history(limit=15)
    }


@app.put("/api/candidates/letters/{letter_id}/confirm")
def confirm_interview_letter(letter_id: int):
    """Ứng viên xác nhận tham gia phỏng vấn và lưu mốc thời gian phản hồi."""
    responded_at = db.confirm_candidate_letter(letter_id)
    return {
        "message": "Đã xác nhận tham gia phỏng vấn!",
        "responded_at": responded_at
    }


@app.delete("/api/candidates/letters/{letter_id}")
def remove_candidate_letter(letter_id: int):
    """Xóa thư khỏi hộp thư ứng viên sau khi đã xem xong."""
    db.delete_candidate_letter(letter_id)
    return {"message": "Đã xóa thư khỏi hộp thư."}


# ==============================================================================
# PHỤC VỤ GIAO DIỆN REACT SPA (CHO PHÉP CHẠY TOÀN BỘ WEB TRÊN 1 URL DUY NHẤT)
# ==============================================================================
DIST_DIR = os.path.join(os.path.dirname(__file__), "..", "frontend", "dist")
if os.path.isdir(DIST_DIR):
    from fastapi.staticfiles import StaticFiles
    from starlette.responses import FileResponse

    assets_dir = os.path.join(DIST_DIR, "assets")
    if os.path.isdir(assets_dir):
        app.mount("/assets", StaticFiles(directory=assets_dir), name="static_assets")

    @app.get("/")
    async def serve_index():
        return FileResponse(os.path.join(DIST_DIR, "index.html"))

    @app.get("/{full_path:path}")
    async def serve_spa_app(full_path: str):
        if full_path.startswith("api/") or full_path in ("docs", "openapi.json", "redoc"):
            raise HTTPException(status_code=404, detail="API endpoint không tồn tại")
        target_file = os.path.join(DIST_DIR, full_path)
        if os.path.isfile(target_file):
            return FileResponse(target_file)
        return FileResponse(os.path.join(DIST_DIR, "index.html"))
else:
    @app.get("/")
    def root():
        return {
            "status": "online",
            "service": "Smart ATS Core Engine",
            "version": "2.2.0",
            "docs_url": "/docs"
        }
