"""
Module kết nối và quản trị Cơ sở dữ liệu (Hỗ trợ đa nền tảng MySQL & SQLite Cloud Fallback).
Tự động khởi tạo database 'smart_ats_db', các bảng lưu trữ tin tuyển dụng, hồ sơ ứng viên,
kết quả chấm điểm và hệ thống phân quyền 3 vai trò (admin, hr, candidate).
"""

import os
import json
import sqlite3
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Any, Optional
import pymysql

VN_TZ = timezone(timedelta(hours=7))


def vn_now_str() -> str:
    """Lấy thời gian hiện tại chuẩn Việt Nam (UTC+7) định dạng YYYY-MM-DD HH:MM:SS."""
    return datetime.now(VN_TZ).strftime("%Y-%m-%d %H:%M:%S")

# Cấu hình kết nối MySQL linh hoạt thông qua biến môi trường (Hỗ trợ Cloud MySQL như TiDB, Aiven, Railway, Render)
MYSQL_HOST = os.getenv("MYSQL_HOST", "127.0.0.1")
MYSQL_PORT = int(os.getenv("MYSQL_PORT", 3306))
MYSQL_USER = os.getenv("MYSQL_USER", "root")
MYSQL_PASSWORD = os.getenv("MYSQL_PASSWORD", "")  # Mặc định Laragon không mật khẩu
MYSQL_DATABASE = os.getenv("MYSQL_DATABASE", "smart_ats_db")
MYSQL_SSL = os.getenv("MYSQL_SSL", "0").lower() in ("1", "true", "yes")
USE_SQLITE = os.getenv("USE_SQLITE", "0").lower() in ("1", "true", "yes")

DB_DIR = os.path.dirname(os.path.abspath(__file__))
SQLITE_DB_PATH = os.path.join(DB_DIR, "smart_ats_db.sqlite3")

# Động cơ CSDL đang kích hoạt: 'mysql' hoặc 'sqlite'
ACTIVE_ENGINE = "sqlite" if USE_SQLITE else "mysql"


class SQLiteCursorWrapper:
    """Wrapper cho cursor SQLite để tương thích hoàn toàn với API pymysql DictCursor."""
    def __init__(self, cursor):
        self._cursor = cursor

    def execute(self, sql: str, params=None):
        conv_sql = sql.replace("%s", "?")
        if params is not None:
            if not isinstance(params, (list, tuple)):
                params = (params,)
            return self._cursor.execute(conv_sql, params)
        return self._cursor.execute(conv_sql)

    def fetchone(self):
        row = self._cursor.fetchone()
        return dict(row) if row is not None else None

    def fetchall(self):
        rows = self._cursor.fetchall()
        return [dict(r) for r in rows]

    @property
    def lastrowid(self):
        return self._cursor.lastrowid

    @property
    def rowcount(self):
        return self._cursor.rowcount

    def close(self):
        try:
            self._cursor.close()
        except Exception:
            pass

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_val, exc_tb):
        pass


class SQLiteConnectionWrapper:
    """Wrapper cho kết nối SQLite để tương thích với pymysql connection."""
    def __init__(self, conn):
        self._conn = conn
        self._conn.row_factory = sqlite3.Row

    def cursor(self):
        return SQLiteCursorWrapper(self._conn.cursor())

    def commit(self):
        try:
            self._conn.commit()
        except Exception:
            pass

    def close(self):
        try:
            self._conn.close()
        except Exception:
            pass

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_val, exc_tb):
        self.close()


def get_connection(use_db: bool = True):
    """Lấy đối tượng kết nối CSDL (Tự động chọn MySQL nếu sẵn sàng hoặc SQLite tự hành)."""
    global ACTIVE_ENGINE

    if ACTIVE_ENGINE == "sqlite" or USE_SQLITE:
        conn = sqlite3.connect(SQLITE_DB_PATH, check_same_thread=False)
        return SQLiteConnectionWrapper(conn)

    try:
        config = {
            "host": MYSQL_HOST,
            "port": MYSQL_PORT,
            "user": MYSQL_USER,
            "password": MYSQL_PASSWORD,
            "charset": "utf8mb4",
            "connect_timeout": 3
        }
        if MYSQL_SSL:
            config["ssl"] = {"check_hostname": False}
        if use_db:
            config["database"] = MYSQL_DATABASE
        return pymysql.connect(**config, cursorclass=pymysql.cursors.DictCursor)
    except Exception as e:
        print(f"⚠️ [Smart ATS DB] Không thể kết nối MySQL ({e}). Tự động kích hoạt SQLite độc lập (Zero-config Cloud).")
        ACTIVE_ENGINE = "sqlite"
        conn = sqlite3.connect(SQLITE_DB_PATH, check_same_thread=False)
        return SQLiteConnectionWrapper(conn)


def _init_sqlite():
    """Khởi tạo toàn bộ cấu trúc và dữ liệu chuẩn cho CSDL SQLite."""
    conn = sqlite3.connect(SQLITE_DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    c = conn.cursor()

    c.execute("""
    CREATE TABLE IF NOT EXISTS `users` (
        `id` INTEGER PRIMARY KEY AUTOINCREMENT,
        `username` TEXT UNIQUE NOT NULL,
        `email` TEXT UNIQUE NOT NULL,
        `phone` TEXT UNIQUE NOT NULL,
        `password` TEXT NOT NULL,
        `full_name` TEXT NOT NULL,
        `role` TEXT NOT NULL,
        `is_system_admin` INTEGER DEFAULT 0,
        `headline` TEXT NULL,
        `interests` TEXT NULL,
        `bio` TEXT NULL,
        `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    """)

    c.execute("""
    CREATE TABLE IF NOT EXISTS `jobs` (
        `id` INTEGER PRIMARY KEY AUTOINCREMENT,
        `title` TEXT NOT NULL,
        `required_skills` TEXT NOT NULL,
        `preferred_skills` TEXT NULL,
        `requirements_text` TEXT NOT NULL,
        `status` TEXT DEFAULT 'ACTIVE',
        `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    """)

    c.execute("""
    CREATE TABLE IF NOT EXISTS `candidates` (
        `id` INTEGER PRIMARY KEY AUTOINCREMENT,
        `candidate_code` TEXT UNIQUE NOT NULL,
        `original_filename` TEXT NULL,
        `raw_text` TEXT NOT NULL,
        `user_id` INTEGER NULL,
        `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    """)

    c.execute("""
    CREATE TABLE IF NOT EXISTS `evaluations` (
        `id` INTEGER PRIMARY KEY AUTOINCREMENT,
        `job_id` INTEGER NOT NULL,
        `candidate_id` INTEGER NOT NULL,
        `total_score_s` REAL NOT NULL,
        `score_s1` REAL NOT NULL,
        `score_s2` REAL NOT NULL,
        `score_s3` REAL NOT NULL,
        `full_result_json` TEXT NOT NULL,
        `status` TEXT DEFAULT 'SCORED',
        `evaluated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (`job_id`) REFERENCES `jobs`(`id`) ON DELETE CASCADE,
        FOREIGN KEY (`candidate_id`) REFERENCES `candidates`(`id`) ON DELETE CASCADE
    );
    """)

    c.execute("""
    CREATE TABLE IF NOT EXISTS `notifications` (
        `id` INTEGER PRIMARY KEY AUTOINCREMENT,
        `recipient_role` TEXT DEFAULT 'hr',
        `user_id` INTEGER NULL,
        `title` TEXT NOT NULL,
        `content` TEXT NOT NULL,
        `type` TEXT DEFAULT 'APPLICATION',
        `is_read` INTEGER DEFAULT 0,
        `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    """)

    c.execute("""
    CREATE TABLE IF NOT EXISTS `messages` (
        `id` INTEGER PRIMARY KEY AUTOINCREMENT,
        `eval_id` INTEGER NULL,
        `candidate_user_id` INTEGER NULL,
        `candidate_code` TEXT NOT NULL,
        `job_id` INTEGER NOT NULL,
        `letter_type` TEXT NOT NULL,
        `title` TEXT NOT NULL,
        `content` TEXT NOT NULL,
        `interview_time` TEXT NULL,
        `interview_location` TEXT NULL,
        `sender_name` TEXT DEFAULT 'Ban Tuyển Dụng Smart ATS',
        `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    """)

    c.execute("""
    CREATE TABLE IF NOT EXISTS `applications` (
        `id` INTEGER PRIMARY KEY AUTOINCREMENT,
        `job_id` INTEGER NOT NULL,
        `candidate_id` INTEGER NULL,
        `candidate_code` TEXT NOT NULL,
        `original_filename` TEXT NOT NULL,
        `raw_text` TEXT NOT NULL,
        `user_id` INTEGER NULL,
        `candidate_name` TEXT NULL,
        `candidate_email` TEXT NULL,
        `candidate_phone` TEXT NULL,
        `status` TEXT DEFAULT 'PENDING_REVIEW',
        `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (`job_id`) REFERENCES `jobs`(`id`) ON DELETE CASCADE
    );
    """)

    c.execute("""
    CREATE TABLE IF NOT EXISTS `ml_feedback` (
        `id` INTEGER PRIMARY KEY AUTOINCREMENT,
        `eval_id` INTEGER NOT NULL,
        `candidate_code` TEXT NOT NULL,
        `hr_label` INTEGER NOT NULL,
        `feedback_note` TEXT NULL,
        `rule_score` REAL NULL,
        `ml_score_before` REAL NULL,
        `created_at` TEXT NOT NULL
    );
    """)

    for alter_sq in [
        "ALTER TABLE `evaluations` ADD COLUMN `decision_at` TEXT NULL;",
        "ALTER TABLE `messages` ADD COLUMN `responded_at` TEXT NULL;",
        "ALTER TABLE `applications` ADD COLUMN `evaluated_at` TEXT NULL;"
    ]:
        try:
            c.execute(alter_sq)
        except Exception:
            pass

    # Seed 3 tài khoản chuẩn mực
    default_users = [
        {"username": "admin123", "email": "admin@smartats.vn", "phone": "0999999999", "password": "123456", "full_name": "Quản Trị Viên Hệ Thống", "role": "admin", "is_system_admin": 1},
        {"username": "hr123", "email": "hr@smartats.vn", "phone": "0777777777", "password": "123456", "full_name": "Chuyên Viên Tuyển Dụng HR", "role": "hr", "is_system_admin": 0},
        {"username": "user", "email": "user@gmail.com", "phone": "0123456789", "password": "123456", "full_name": "Lê Thành Bảo Long (Ứng Viên)", "role": "candidate", "is_system_admin": 0}
    ]
    for u in default_users:
        c.execute("SELECT id FROM users WHERE username = ? OR phone = ?;", (u["username"], u["phone"]))
        row = c.fetchone()
        if not row:
            c.execute("""
            INSERT INTO users (username, email, phone, password, full_name, role, is_system_admin)
            VALUES (?, ?, ?, ?, ?, ?, ?);
            """, (u["username"], u["email"], u["phone"], u["password"], u["full_name"], u["role"], u["is_system_admin"]))
        else:
            c.execute("""
            UPDATE users SET password = ?, role = ?, full_name = ?, phone = ?, email = ? WHERE id = ?;
            """, (u["password"], u["role"], u["full_name"], u["phone"], u["email"], row["id"]))

    # Seed vị trí tuyển dụng chuẩn đồng bộ với MySQL Local
    c.execute("SELECT COUNT(*) AS total FROM jobs;")
    total_jobs = c.fetchone()["total"]
    job1_req = '["java", "spring_boot", "mysql", "git"]'
    job1_pref = '["docker", "kafka", "redis"]'
    job1_text = (
        "Thành thạo lập trình hướng đối tượng OOP và Java Core (Java 11, Java 17)\n"
        "Có kinh nghiệm phát triển ứng dụng web RESTful API với Spring Boot và Spring MVC\n"
        "Sử dụng thành thạo Spring Data JPA / Hibernate để thao tác với cơ sở dữ liệu quan hệ MySQL\n"
        "Hiểu biết về tối ưu hóa truy vấn SQL, thiết kế chỉ mục (Index) và cấu trúc bảng\n"
        "Cộng điểm: Hiểu biết về Redis Cache, message broker Apache Kafka, đóng gói Docker container"
    )
    job2_req = '["nodejs", "python", "mysql", "git"]'
    job2_pref = '["fastapi", "express", "mongodb", "docker"]'
    job2_text = (
        "Phát triển các dịch vụ RESTful API backend phục vụ ứng dụng web đa nền tảng bằng Node.js (Express) hoặc Python (FastAPI).\n"
        "Thiết kế cơ sở dữ liệu MySQL và viết các câu lệnh truy vấn SQL quan hệ.\n"
        "Quản lý mã nguồn với Git, viết tài liệu API và triển khai kiểm thử tự động."
    )
    if total_jobs == 0:
        c.execute("""
        INSERT INTO jobs (id, title, required_skills, preferred_skills, requirements_text, status)
        VALUES 
        (1, 'Java Backend Fresher (Spring Boot & Microservices)', ?, ?, ?, 'ACTIVE'),
        (2, 'Node.js & Python Backend Intern (API & Database)', ?, ?, ?, 'ACTIVE');
        """, (job1_req, job1_pref, job1_text, job2_req, job2_pref, job2_text))
    else:
        c.execute("UPDATE jobs SET required_skills = ?, preferred_skills = ?, requirements_text = ? WHERE id = 1 AND required_skills LIKE '%\"Java\"%';", (job1_req, job1_pref, job1_text))
        c.execute("UPDATE jobs SET required_skills = ?, preferred_skills = ?, requirements_text = ? WHERE id = 2 AND required_skills LIKE '%\"Python\"%';", (job2_req, job2_pref, job2_text))

    conn.commit()
    conn.close()
    return True, "Khởi tạo CSDL SQLite độc lập (Cloud Ready) thành công!"


def _init_mysql():
    """Khởi tạo CSDL MySQL (Laragon hoặc Cloud MySQL)."""
    # 1. Tạo database nếu chưa tồn tại
    config = {
        "host": MYSQL_HOST,
        "port": MYSQL_PORT,
        "user": MYSQL_USER,
        "password": MYSQL_PASSWORD,
        "charset": "utf8mb4",
        "connect_timeout": 3
    }
    if MYSQL_SSL:
        config["ssl"] = {"check_hostname": False}

    conn_server = pymysql.connect(**config)
    with conn_server.cursor() as cursor:
        cursor.execute(f"CREATE DATABASE IF NOT EXISTS `{MYSQL_DATABASE}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;")
    conn_server.close()

    # 2. Tạo các bảng bên trong CSDL
    config["database"] = MYSQL_DATABASE
    conn = pymysql.connect(**config, cursorclass=pymysql.cursors.DictCursor)
    with conn.cursor() as cursor:
        cursor.execute("""
        CREATE TABLE IF NOT EXISTS `users` (
            `id` INT AUTO_INCREMENT PRIMARY KEY,
            `username` VARCHAR(50) UNIQUE NOT NULL,
            `email` VARCHAR(100) UNIQUE NOT NULL,
            `phone` VARCHAR(20) UNIQUE NOT NULL,
            `password` VARCHAR(255) NOT NULL,
            `full_name` VARCHAR(100) NOT NULL,
            `role` VARCHAR(20) NOT NULL,
            `is_system_admin` BOOLEAN DEFAULT FALSE,
            `headline` VARCHAR(255) NULL,
            `interests` TEXT NULL,
            `bio` TEXT NULL,
            `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        """)

        cursor.execute("""
        CREATE TABLE IF NOT EXISTS `jobs` (
            `id` INT AUTO_INCREMENT PRIMARY KEY,
            `title` VARCHAR(255) NOT NULL,
            `required_skills` JSON NOT NULL,
            `preferred_skills` JSON NULL,
            `requirements_text` TEXT NOT NULL,
            `status` VARCHAR(50) DEFAULT 'ACTIVE',
            `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        """)

        cursor.execute("""
        CREATE TABLE IF NOT EXISTS `candidates` (
            `id` INT AUTO_INCREMENT PRIMARY KEY,
            `candidate_code` VARCHAR(50) UNIQUE NOT NULL,
            `original_filename` VARCHAR(255) NULL,
            `raw_text` LONGTEXT NOT NULL,
            `user_id` INT NULL,
            `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        """)

        cursor.execute("""
        CREATE TABLE IF NOT EXISTS `evaluations` (
            `id` INT AUTO_INCREMENT PRIMARY KEY,
            `job_id` INT NOT NULL,
            `candidate_id` INT NOT NULL,
            `total_score_s` DECIMAL(5, 1) NOT NULL,
            `score_s1` DECIMAL(4, 3) NOT NULL,
            `score_s2` DECIMAL(4, 3) NOT NULL,
            `score_s3` DECIMAL(4, 3) NOT NULL,
            `full_result_json` LONGTEXT NOT NULL,
            `status` VARCHAR(50) DEFAULT 'SCORED',
            `evaluated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (`job_id`) REFERENCES `jobs`(`id`) ON DELETE CASCADE,
            FOREIGN KEY (`candidate_id`) REFERENCES `candidates`(`id`) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        """)

        cursor.execute("""
        CREATE TABLE IF NOT EXISTS `notifications` (
            `id` INT AUTO_INCREMENT PRIMARY KEY,
            `recipient_role` VARCHAR(50) DEFAULT 'hr',
            `user_id` INT NULL,
            `title` VARCHAR(255) NOT NULL,
            `content` TEXT NOT NULL,
            `type` VARCHAR(50) DEFAULT 'APPLICATION',
            `is_read` BOOLEAN DEFAULT FALSE,
            `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        """)

        cursor.execute("""
        CREATE TABLE IF NOT EXISTS `messages` (
            `id` INT AUTO_INCREMENT PRIMARY KEY,
            `eval_id` INT NULL,
            `candidate_user_id` INT NULL,
            `candidate_code` VARCHAR(50) NOT NULL,
            `job_id` INT NOT NULL,
            `letter_type` VARCHAR(50) NOT NULL,
            `title` VARCHAR(255) NOT NULL,
            `content` LONGTEXT NOT NULL,
            `interview_time` VARCHAR(100) NULL,
            `interview_location` VARCHAR(255) NULL,
            `sender_name` VARCHAR(100) DEFAULT 'Ban Tuyển Dụng Smart ATS',
            `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        """)

        cursor.execute("""
        CREATE TABLE IF NOT EXISTS `applications` (
            `id` INT AUTO_INCREMENT PRIMARY KEY,
            `job_id` INT NOT NULL,
            `candidate_id` INT NULL,
            `candidate_code` VARCHAR(50) NOT NULL,
            `original_filename` VARCHAR(255) NOT NULL,
            `raw_text` LONGTEXT NOT NULL,
            `user_id` INT NULL,
            `candidate_name` VARCHAR(100) NULL,
            `candidate_email` VARCHAR(100) NULL,
            `candidate_phone` VARCHAR(50) NULL,
            `status` VARCHAR(50) DEFAULT 'PENDING_REVIEW',
            `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (`job_id`) REFERENCES `jobs`(`id`) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        """)

        # Nâng cấp cấu trúc nếu bảng đã tạo từ phiên bản cũ
        cursor.execute("""
        CREATE TABLE IF NOT EXISTS `ml_feedback` (
            `id` INT AUTO_INCREMENT PRIMARY KEY,
            `eval_id` INT NOT NULL,
            `candidate_code` VARCHAR(50) NOT NULL,
            `hr_label` INT NOT NULL,
            `feedback_note` TEXT NULL,
            `rule_score` DECIMAL(5, 1) NULL,
            `ml_score_before` DECIMAL(5, 1) NULL,
            `created_at` VARCHAR(30) NOT NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        """)

        for alter_sql in [
            "ALTER TABLE `jobs` ADD COLUMN `status` VARCHAR(50) DEFAULT 'ACTIVE';",
            "ALTER TABLE `evaluations` ADD COLUMN `status` VARCHAR(50) DEFAULT 'SCORED';",
            "ALTER TABLE `evaluations` ADD COLUMN `decision_at` VARCHAR(30) NULL;",
            "ALTER TABLE `candidates` ADD COLUMN `user_id` INT NULL;",
            "ALTER TABLE `users` ADD COLUMN `headline` VARCHAR(255) NULL;",
            "ALTER TABLE `users` ADD COLUMN `interests` TEXT NULL;",
            "ALTER TABLE `users` ADD COLUMN `bio` TEXT NULL;",
            "ALTER TABLE `applications` ADD COLUMN `candidate_name` VARCHAR(100) NULL;",
            "ALTER TABLE `applications` ADD COLUMN `candidate_email` VARCHAR(100) NULL;",
            "ALTER TABLE `applications` ADD COLUMN `candidate_phone` VARCHAR(50) NULL;",
            "ALTER TABLE `applications` ADD COLUMN `evaluated_at` VARCHAR(30) NULL;",
            "ALTER TABLE `messages` ADD COLUMN `responded_at` VARCHAR(30) NULL;"
        ]:
            try:
                cursor.execute(alter_sql)
            except Exception:
                pass

        # Seed 3 tài khoản chuẩn mực của hệ thống
        default_users = [
            {"username": "admin123", "email": "admin@smartats.vn", "phone": "0999999999", "password": "123456", "full_name": "Quản Trị Viên Hệ Thống", "role": "admin", "is_system_admin": True},
            {"username": "hr123", "email": "hr@smartats.vn", "phone": "0777777777", "password": "123456", "full_name": "Chuyên Viên Tuyển Dụng HR", "role": "hr", "is_system_admin": False},
            {"username": "user", "email": "user@gmail.com", "phone": "0123456789", "password": "123456", "full_name": "Lê Thành Bảo Long (Ứng Viên)", "role": "candidate", "is_system_admin": False}
        ]

        for u in default_users:
            cursor.execute("SELECT id FROM `users` WHERE `username` = %s OR `phone` = %s;", (u["username"], u["phone"]))
            row = cursor.fetchone()
            if not row:
                cursor.execute("""
                INSERT INTO `users` (`username`, `email`, `phone`, `password`, `full_name`, `role`, `is_system_admin`)
                VALUES (%s, %s, %s, %s, %s, %s, %s);
                """, (u["username"], u["email"], u["phone"], u["password"], u["full_name"], u["role"], u["is_system_admin"]))
            else:
                cursor.execute("""
                UPDATE `users` SET `password` = %s, `role` = %s, `full_name` = %s, `phone` = %s, `email` = %s
                WHERE `id` = %s;
                """, (u["password"], u["role"], u["full_name"], u["phone"], u["email"], row["id"]))

    conn.commit()
    conn.close()
    return True, "Khởi tạo CSDL MySQL và hệ thống phân quyền thành công!"


def init_database():
    """Khởi tạo database và các bảng nếu chưa có, kèm seed tài khoản VIP mặc định."""
    global ACTIVE_ENGINE
    if USE_SQLITE:
        ACTIVE_ENGINE = "sqlite"
        return _init_sqlite()

    try:
        success, msg = _init_mysql()
        ACTIVE_ENGINE = "mysql"
        return success, msg
    except Exception as e:
        print(f"⚠️ [Smart ATS] Kết nối MySQL thất bại: {e}. Chuyển sang CSDL SQLite độc lập (Zero-config Cloud)!")
        ACTIVE_ENGINE = "sqlite"
        return _init_sqlite()


# ==============================================================================
# QUẢN TRỊ TÀI KHOẢN & XÁC THỰC (AUTHENTICATION & USER HIERARCHY)
# ==============================================================================

def authenticate_user(identifier: str, password: str) -> Optional[Dict[str, Any]]:
    """Xác thực đăng nhập bằng Username, Email hoặc Số điện thoại."""
    conn = get_connection()
    with conn.cursor() as cursor:
        sql = """
        SELECT id, username, email, phone, full_name, role, is_system_admin, headline, interests, bio, password
        FROM `users`
        WHERE (`username` = %s OR `email` = %s OR `phone` = %s);
        """
        cursor.execute(sql, (identifier, identifier, identifier))
        user = cursor.fetchone()
        if user and user["password"] == password:
            del user["password"]
            conn.close()
            return user
    conn.close()
    return None


def get_all_users() -> List[Dict[str, Any]]:
    """Lấy danh sách tất cả người dùng (không trả về mật khẩu)."""
    conn = get_connection()
    with conn.cursor() as cursor:
        cursor.execute("SELECT id, username, email, phone, full_name, role, is_system_admin, headline, interests, bio, created_at FROM `users` ORDER BY id ASC;")
        users = cursor.fetchall()
    conn.close()
    return users


def create_user(username: str, email: str, phone: str, password: str, full_name: str, role: str) -> Dict[str, Any]:
    """Tạo mới một người dùng."""
    conn = get_connection()
    with conn.cursor() as cursor:
        cursor.execute("SELECT id FROM `users` WHERE `username` = %s OR `email` = %s OR `phone` = %s;", (username, email, phone))
        if cursor.fetchone():
            conn.close()
            raise ValueError("Tên đăng nhập, email hoặc số điện thoại đã tồn tại trên hệ thống!")

        sql = """
        INSERT INTO `users` (`username`, `email`, `phone`, `password`, `full_name`, `role`, `is_system_admin`)
        VALUES (%s, %s, %s, %s, %s, %s, FALSE);
        """
        cursor.execute(sql, (username, email, phone, password, full_name, role))
        conn.commit()
        new_id = cursor.lastrowid
    conn.close()
    return {"id": new_id, "username": username, "email": email, "phone": phone, "full_name": full_name, "role": role}



def update_user_profile(
    user_id: int,
    full_name: str,
    email: str,
    phone: str,
    headline: Optional[str] = None,
    interests: Optional[str] = None,
    bio: Optional[str] = None,
    new_password: Optional[str] = None
) -> Dict[str, Any]:
    """Cập nhật thông tin tài khoản, chuyên môn, kỹ năng yêu thích và ghi chú."""
    conn = get_connection()
    with conn.cursor() as cursor:
        if new_password and new_password.strip():
            sql = """
            UPDATE `users`
            SET `full_name` = %s, `email` = %s, `phone` = %s, `headline` = %s, `interests` = %s, `bio` = %s, `password` = %s
            WHERE `id` = %s;
            """
            cursor.execute(sql, (full_name, email, phone, headline, interests, bio, new_password.strip(), user_id))
        else:
            sql = """
            UPDATE `users`
            SET `full_name` = %s, `email` = %s, `phone` = %s, `headline` = %s, `interests` = %s, `bio` = %s
            WHERE `id` = %s;
            """
            cursor.execute(sql, (full_name, email, phone, headline, interests, bio, user_id))
        conn.commit()

        cursor.execute("SELECT id, username, email, phone, full_name, role, is_system_admin, headline, interests, bio FROM `users` WHERE `id` = %s;", (user_id,))
        updated = cursor.fetchone()
    conn.close()
    if not updated:
        raise ValueError("Không tìm thấy người dùng để cập nhật!")
    return updated


def delete_user(operator_role: str, target_user_id: int) -> bool:
    """
    Xóa tài khoản tuân thủ nghiêm ngặt quy tắc phân cấp an toàn:
    - Admin: Cấm xóa bằng bất cứ giá nào (bất khả xâm phạm).
    - HR / Ứng viên: Chỉ Admin mới có quyền xóa.
    """
    conn = get_connection()
    with conn.cursor() as cursor:
        cursor.execute("SELECT id, username, role, is_system_admin FROM `users` WHERE `id` = %s;", (target_user_id,))
        target = cursor.fetchone()
        if not target:
            conn.close()
            raise ValueError("Không tìm thấy người dùng cần xóa!")

        if target["is_system_admin"] or target["role"] == "admin":
            conn.close()
            raise PermissionError("Tài khoản Quản trị viên tối cao (Admin) là bất khả xâm phạm, cấm xóa!")

        if operator_role != "admin":
            conn.close()
            raise PermissionError("Chỉ có Quản trị viên (Admin) mới có quyền xóa tài khoản!")

        cursor.execute("DELETE FROM `users` WHERE `id` = %s;", (target_user_id,))
        conn.commit()
    conn.close()
    return True


# ==============================================================================
# QUẢN TRỊ TIN TUYỂN DỤNG (JOBS)
# ==============================================================================

def insert_job(title: str, required_skills: List[str], preferred_skills: List[str], requirements_text: str, status: str = "ACTIVE") -> int:
    """Thêm một tin tuyển dụng mới."""
    conn = get_connection()
    with conn.cursor() as cursor:
        sql = """
        INSERT INTO `jobs` (`title`, `required_skills`, `preferred_skills`, `requirements_text`, `status`)
        VALUES (%s, %s, %s, %s, %s);
        """
        cursor.execute(sql, (
            title,
            json.dumps(required_skills, ensure_ascii=False),
            json.dumps(preferred_skills, ensure_ascii=False),
            requirements_text,
            status
        ))
        conn.commit()
        job_id = cursor.lastrowid
    conn.close()
    return job_id


def update_job(job_id: int, title: str, required_skills: List[str], preferred_skills: List[str], requirements_text: str, status: str = "ACTIVE") -> bool:
    """Cập nhật hoặc đăng lại tin tuyển dụng."""
    conn = get_connection()
    with conn.cursor() as cursor:
        sql = """
        UPDATE `jobs`
        SET `title` = %s, `required_skills` = %s, `preferred_skills` = %s, `requirements_text` = %s, `status` = %s
        WHERE `id` = %s;
        """
        cursor.execute(sql, (
            title,
            json.dumps(required_skills, ensure_ascii=False),
            json.dumps(preferred_skills, ensure_ascii=False),
            requirements_text,
            status,
            job_id
        ))
        conn.commit()
    conn.close()
    return True


def get_all_jobs() -> List[Dict[str, Any]]:
    """Lấy danh sách tất cả các tin tuyển dụng."""
    conn = get_connection()
    with conn.cursor() as cursor:
        cursor.execute("SELECT * FROM `jobs` ORDER BY `id` DESC;")
        jobs = cursor.fetchall()
        for j in jobs:
            if isinstance(j.get("required_skills"), str):
                j["required_skills"] = json.loads(j["required_skills"])
            if isinstance(j.get("preferred_skills"), str):
                j["preferred_skills"] = json.loads(j["preferred_skills"])
            if "status" not in j or not j["status"]:
                j["status"] = "ACTIVE"
    conn.close()
    return jobs


# ==============================================================================
# QUẢN TRỊ ỨNG VIÊN & ĐÁNH GIÁ (CANDIDATES & EVALUATIONS)
# ==============================================================================

def save_evaluation_result(job_id: int, candidate_code: str, raw_text: str, filename: str, result_data: Dict[str, Any], user_id: Optional[int] = None) -> int:
    """Lưu thông tin ứng viên và kết quả chấm điểm vào CSDL."""
    conn = get_connection()
    with conn.cursor() as cursor:
        # 1. Thêm ứng viên nếu chưa có
        cursor.execute("SELECT id FROM `candidates` WHERE `candidate_code` = %s;", (candidate_code,))
        row = cursor.fetchone()
        if row:
            candidate_id = row["id"]
        else:
            cursor.execute("""
            INSERT INTO `candidates` (`candidate_code`, `original_filename`, `raw_text`, `user_id`)
            VALUES (%s, %s, %s, %s);
            """, (candidate_code, filename, raw_text, user_id))
            candidate_id = cursor.lastrowid

        # 2. Thêm kết quả đánh giá với mốc thời gian Việt Nam (UTC+7)
        now_vn = vn_now_str()
        cursor.execute("""
        INSERT INTO `evaluations` (`job_id`, `candidate_id`, `total_score_s`, `score_s1`, `score_s2`, `score_s3`, `full_result_json`, `status`, `evaluated_at`)
        VALUES (%s, %s, %s, %s, %s, %s, %s, 'SCORED', %s);
        """, (
            job_id,
            candidate_id,
            result_data["total_score_S"],
            result_data["scores"]["s1_required_skills"],
            result_data["scores"]["s2_preferred_skills"],
            result_data["scores"]["s3_semantic_match"],
            json.dumps(result_data, ensure_ascii=False),
            now_vn
        ))
        conn.commit()
        eval_id = cursor.lastrowid
    conn.close()
    return eval_id


def update_evaluation_status(eval_id: int, new_status: str) -> bool:
    """Cập nhật trạng thái duyệt hồ sơ: SCORED -> SHORTLISTED -> INVITED -> REJECTED."""
    valid_statuses = ["SCORED", "SHORTLISTED", "INVITED", "REJECTED"]
    if new_status not in valid_statuses:
        raise ValueError(f"Trạng thái không hợp lệ! Chỉ chấp nhận: {valid_statuses}")

    now_vn = vn_now_str()
    conn = get_connection()
    with conn.cursor() as cursor:
        cursor.execute("UPDATE `evaluations` SET `status` = %s, `decision_at` = %s WHERE `id` = %s;", (new_status, now_vn, eval_id))
        conn.commit()
    conn.close()
    return now_vn


def get_rankings_by_job(job_id: int) -> List[Dict[str, Any]]:
    """Lấy bảng xếp hạng ứng viên theo JD (sắp xếp giảm dần theo điểm S)."""
    conn = get_connection()
    with conn.cursor() as cursor:
        sql = """
        SELECT e.id AS eval_id, e.total_score_s, e.score_s1, e.score_s2, e.score_s3,
               e.status, c.candidate_code, c.original_filename, c.raw_text, e.full_result_json,
               e.evaluated_at, e.decision_at, c.user_id,
               COALESCE(MAX(a.created_at), e.evaluated_at, c.created_at) AS submitted_at,
               COALESCE(MAX(u.full_name), MAX(a.candidate_name), '') AS candidate_name
        FROM `evaluations` e
        JOIN `candidates` c ON e.candidate_id = c.id
        LEFT JOIN `users` u ON c.user_id = u.id
        LEFT JOIN `applications` a ON a.candidate_code = c.candidate_code
        WHERE e.job_id = %s
        GROUP BY e.id, e.total_score_s, e.score_s1, e.score_s2, e.score_s3,
                 e.status, c.candidate_code, c.original_filename, c.raw_text, e.full_result_json,
                 e.evaluated_at, e.decision_at, c.created_at
        ORDER BY e.total_score_s DESC;
        """
        cursor.execute(sql, (job_id,))
        rows = cursor.fetchall()
        for r in rows:
            if isinstance(r["full_result_json"], str):
                r["full_result_json"] = json.loads(r["full_result_json"])
            if "status" not in r or not r["status"]:
                r["status"] = "SCORED"
    conn.close()
    return rows


# ==============================================================================
# BÁO CÁO ĐIỀU HÀNH & BIỂU ĐỒ CHO BAN QUẢN TRỊ (EXECUTIVE STATS & CHARTS)
# ==============================================================================

def get_executive_stats(job_id: int) -> Dict[str, Any]:
    """Tổng hợp số liệu điều hành, biểu đồ phân bổ chất lượng và phân tích lỗ hổng kỹ năng."""
    rankings = get_rankings_by_job(job_id)
    jobs = get_all_jobs()
    target_job = next((j for j in jobs if j["id"] == job_id), None)

    total_cvs = len(rankings)
    if total_cvs == 0:
        return {
            "total_candidates": 0,
            "average_score": 0.0,
            "distribution": {"excellent": 0, "potential": 0, "below": 0},
            "status_counts": {"SCORED": 0, "SHORTLISTED": 0, "INVITED": 0, "REJECTED": 0},
            "skill_gaps": [],
            "suspicious_count": 0
        }

    scores = [float(r["total_score_s"]) for r in rankings]
    avg_score = round(sum(scores) / total_cvs, 1)

    # Phân bổ chất lượng
    excellent = sum(1 for s in scores if s >= 80.0)
    potential = sum(1 for s in scores if 50.0 <= s < 80.0)
    below = sum(1 for s in scores if s < 50.0)

    # Đếm trạng thái
    status_counts = {"SCORED": 0, "SHORTLISTED": 0, "INVITED": 0, "REJECTED": 0}
    suspicious_count = 0

    for r in rankings:
        st = r.get("status", "SCORED")
        status_counts[st] = status_counts.get(st, 0) + 1
        res_data = r.get("full_result_json", {})
        warns = res_data.get("warnings", [])
        if any("KEYWORD" in w for w in warns):
            suspicious_count += 1

    # Phân tích lỗ hổng kỹ năng (Skill Gap Analysis)
    skill_gaps = []
    if target_job:
        req_skills = target_job.get("required_skills", [])
        for skill in req_skills:
            has_level2 = 0
            has_level1 = 0
            for r in rankings:
                res_data = r.get("full_result_json", {})
                req_details = res_data.get("evidence_report", {}).get("required_skills", {})
                info = req_details.get(skill, {})
                mk = info.get("m_k", 0.0)
                if mk == 1.0:
                    has_level2 += 1
                elif mk == 0.5:
                    has_level1 += 1

            pct_practical = round((has_level2 / total_cvs) * 100, 1)
            pct_total = round(((has_level1 + has_level2) / total_cvs) * 100, 1)
            skill_gaps.append({
                "skill": skill,
                "practical_percent": pct_practical,
                "total_percent": pct_total,
                "gap_severity": "HIGH" if pct_practical < 40 else "MEDIUM" if pct_practical < 70 else "LOW"
            })

    return {
        "job_id": job_id,
        "job_title": target_job["title"] if target_job else "N/A",
        "total_candidates": total_cvs,
        "average_score": avg_score,
        "distribution": {
            "excellent": excellent,
            "excellent_pct": round(excellent / total_cvs * 100, 1),
            "potential": potential,
            "potential_pct": round(potential / total_cvs * 100, 1),
            "below": below,
            "below_pct": round(below / total_cvs * 100, 1)
        },
        "status_counts": status_counts,
        "suspicious_count": suspicious_count,
        "skill_gaps": skill_gaps
    }


def get_evaluations_by_candidate_user(user_id: int) -> List[Dict[str, Any]]:
    """Lấy danh sách các hồ sơ ứng tuyển của một Ứng viên cụ thể."""
    conn = get_connection()
    with conn.cursor() as cursor:
        sql = """
        SELECT e.id AS eval_id, e.total_score_s, e.score_s1, e.score_s2, e.score_s3,
               e.status, c.candidate_code, c.original_filename, e.full_result_json, e.evaluated_at,
               j.id AS job_id, j.title AS job_title
        FROM `evaluations` e
        JOIN `candidates` c ON e.candidate_id = c.id
        JOIN `jobs` j ON e.job_id = j.id
        WHERE c.user_id = %s
        ORDER BY e.id DESC;
        """
        cursor.execute(sql, (user_id,))
        rows = cursor.fetchall()
        for r in rows:
            if isinstance(r["full_result_json"], str):
                r["full_result_json"] = json.loads(r["full_result_json"])
            if "status" not in r or not r["status"]:
                r["status"] = "SCORED"
    conn.close()
    return rows



# ==============================================================================
# HỆ THỐNG THÔNG BÁO, ĐƠN ỨNG TUYỂN CHỜ DUYỆT & THƯ TUYỂN DỤNG
# ==============================================================================

def create_notification(recipient_role: str = "hr", user_id: Optional[int] = None, title: str = "", content: str = "", n_type: str = "APPLICATION") -> int:
    """Tạo thông báo mới trong hệ thống (gửi cho HR hoặc Ứng viên cụ thể)."""
    conn = get_connection()
    with conn.cursor() as cursor:
        sql = """
        INSERT INTO `notifications` (`recipient_role`, `user_id`, `title`, `content`, `type`, `is_read`)
        VALUES (%s, %s, %s, %s, %s, FALSE);
        """
        cursor.execute(sql, (recipient_role, user_id, title, content, n_type))
        conn.commit()
        notif_id = cursor.lastrowid
    conn.close()
    return notif_id


def get_notifications(role: str = "hr", user_id: Optional[int] = None, limit: int = 50) -> List[Dict[str, Any]]:
    """Lấy danh sách thông báo theo vai trò người dùng."""
    conn = get_connection()
    with conn.cursor() as cursor:
        if role == "candidate" and user_id:
            sql = """
            SELECT * FROM `notifications`
            WHERE (`user_id` = %s OR `recipient_role` = 'candidate')
            ORDER BY `id` DESC LIMIT %s;
            """
            cursor.execute(sql, (user_id, limit))
        else:
            sql = """
            SELECT * FROM `notifications`
            WHERE `recipient_role` = %s OR `recipient_role` = 'all'
            ORDER BY `id` DESC LIMIT %s;
            """
            cursor.execute(sql, (role, limit))
        notifs = cursor.fetchall()
    conn.close()
    return notifs


def mark_notification_as_read(notif_id: int) -> bool:
    """Đánh dấu thông báo đã đọc."""
    conn = get_connection()
    with conn.cursor() as cursor:
        cursor.execute("UPDATE `notifications` SET `is_read` = TRUE WHERE `id` = %s;", (notif_id,))
        conn.commit()
    conn.close()
    return True


def create_pending_application(
    job_id: int,
    candidate_code: str,
    filename: str,
    raw_text: str,
    user_id: Optional[int] = None,
    candidate_name: Optional[str] = None,
    candidate_email: Optional[str] = None,
    candidate_phone: Optional[str] = None
) -> int:
    """Lưu đơn nộp CV của ứng viên vào kho chờ duyệt (Pending Applications Pool) kèm thông tin định danh."""
    conn = get_connection()
    with conn.cursor() as cursor:
        # Lấy thông tin từ user_id nếu chưa có
        if user_id and (not candidate_name or not candidate_email or not candidate_phone):
            cursor.execute("SELECT full_name, email, phone FROM `users` WHERE `id` = %s;", (user_id,))
            u = cursor.fetchone()
            if u:
                candidate_name = candidate_name or u.get("full_name")
                candidate_email = candidate_email or u.get("email")
                candidate_phone = candidate_phone or u.get("phone")

        # Tự động phân tích tên từ tên file CV nếu chưa có
        if not candidate_name:
            clean_fn = os.path.splitext(filename)[0]
            parts = clean_fn.split("_")
            for p in parts:
                if len(p) >= 4 and not p.lower().startswith("cv") and not p.isdigit() and "fresher" not in p.lower() and "intern" not in p.lower() and "backend" not in p.lower():
                    candidate_name = re.sub(r"([a-z])([A-Z])", r" ", p)
                    break
            if not candidate_name:
                candidate_name = clean_fn

        # Tự động trích xuất email & số điện thoại từ văn bản nếu chưa có
        if not candidate_email:
            em = re.search(r"[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+", raw_text)
            candidate_email = em.group(0) if em else "ungvien@tuyendung.vn"

        if not candidate_phone:
            ph = re.search(r"(?:\+?84|0)(?:\s*|\.?)(?:\d\s*|\.?){8,10}", raw_text)
            candidate_phone = ph.group(0).replace(" ", "").replace(".", "") if ph else "0912345678"

        now_vn = vn_now_str()
        sql = """
        INSERT INTO `applications` (`job_id`, `candidate_code`, `original_filename`, `raw_text`, `user_id`, `candidate_name`, `candidate_email`, `candidate_phone`, `status`, `created_at`)
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, 'PENDING_REVIEW', %s);
        """
        cursor.execute(sql, (job_id, candidate_code, filename, raw_text, user_id, candidate_name, candidate_email, candidate_phone, now_vn))
        conn.commit()
        app_id = cursor.lastrowid
    conn.close()
    return app_id


def get_pending_applications(job_id: Optional[int] = None) -> List[Dict[str, Any]]:
    """Lấy danh sách các hồ sơ CV vừa nộp đang chờ HR duyệt nạp vào bộ lọc."""
    conn = get_connection()
    with conn.cursor() as cursor:
        if job_id:
            sql = """
            SELECT a.*, j.title AS job_title, 
                   COALESCE(u.full_name, a.candidate_name, 'Ứng viên tiềm năng') AS candidate_name, 
                   COALESCE(u.email, a.candidate_email, 'ungvien@tuyendung.vn') AS candidate_email, 
                   COALESCE(u.phone, a.candidate_phone, '0912345678') AS candidate_phone,
                   u.headline, u.interests, u.bio
            FROM `applications` a
            JOIN `jobs` j ON a.job_id = j.id
            LEFT JOIN `users` u ON a.user_id = u.id
            WHERE a.job_id = %s AND a.status = 'PENDING_REVIEW'
            ORDER BY a.id DESC;
            """
            cursor.execute(sql, (job_id,))
        else:
            sql = """
            SELECT a.*, j.title AS job_title, 
                   COALESCE(u.full_name, a.candidate_name, 'Ứng viên tiềm năng') AS candidate_name, 
                   COALESCE(u.email, a.candidate_email, 'ungvien@tuyendung.vn') AS candidate_email, 
                   COALESCE(u.phone, a.candidate_phone, '0912345678') AS candidate_phone,
                   u.headline, u.interests, u.bio
            FROM `applications` a
            JOIN `jobs` j ON a.job_id = j.id
            LEFT JOIN `users` u ON a.user_id = u.id
            WHERE a.status = 'PENDING_REVIEW'
            ORDER BY a.id DESC;
            """
            cursor.execute(sql)
        apps = cursor.fetchall()
    conn.close()
    return apps


def mark_application_ingested(app_id: int, candidate_id: Optional[int] = None) -> bool:
    """Cập nhật trạng thái đơn ứng tuyển thành đã nạp vào đánh giá."""
    conn = get_connection()
    with conn.cursor() as cursor:
        cursor.execute("""
        UPDATE `applications`
        SET `status` = 'INGESTED', `candidate_id` = %s
        WHERE `id` = %s;
        """, (candidate_id, app_id))
        conn.commit()
    conn.close()
    return True


def create_hiring_letter(
    eval_id: Optional[int],
    candidate_user_id: Optional[int],
    candidate_code: str,
    job_id: int,
    letter_type: str,
    title: str,
    content: str,
    interview_time: Optional[str] = None,
    interview_location: Optional[str] = None,
    sender_name: str = "Hội Đồng Tuyển Dụng Smart ATS"
) -> int:
    """Tạo và gửi thư mời phỏng vấn hoặc thư từ chối lưu vào CSDL cho Ứng viên."""
    conn = get_connection()
    with conn.cursor() as cursor:
        # Nếu chưa có candidate_user_id, tra cứu từ candidate_code qua bảng candidates
        target_uid = candidate_user_id
        if not target_uid:
            cursor.execute("SELECT user_id FROM `candidates` WHERE `candidate_code` = %s;", (candidate_code,))
            crow = cursor.fetchone()
            if crow and crow["user_id"]:
                target_uid = crow["user_id"]

        now_vn = vn_now_str()
        sql = """
        INSERT INTO `messages` (`eval_id`, `candidate_user_id`, `candidate_code`, `job_id`, `letter_type`, `title`, `content`, `interview_time`, `interview_location`, `sender_name`, `created_at`)
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s);
        """
        cursor.execute(sql, (
            eval_id,
            target_uid,
            candidate_code,
            job_id,
            letter_type,
            title,
            content,
            interview_time,
            interview_location,
            sender_name,
            now_vn
        ))
        conn.commit()
        msg_id = cursor.lastrowid

        # Tạo thêm thông báo bắn về tài khoản ứng viên
        if target_uid:
            cursor.execute("""
            INSERT INTO `notifications` (`recipient_role`, `user_id`, `title`, `content`, `type`, `is_read`)
            VALUES ('candidate', %s, %s, %s, %s, FALSE);
            """, (
                target_uid,
                f"Thư mới từ Nhà tuyển dụng: {title}",
                f"Bạn nhận được {title} cho mã hồ sơ {candidate_code}. Vui lòng mở mục 'Hộp Thư Tuyển Dụng' để xem chi tiết.",
                "INTERVIEW_INVITE" if letter_type == "invite" else "SYSTEM"
            ))
            conn.commit()

    conn.close()
    return msg_id


def get_candidate_letters(user_id: int) -> List[Dict[str, Any]]:
    """Lấy danh sách thư mời phỏng vấn / thông báo tuyển dụng gửi cho Ứng viên."""
    conn = get_connection()
    with conn.cursor() as cursor:
        sql = """
        SELECT m.*, j.title AS job_title
        FROM `messages` m
        JOIN `jobs` j ON m.job_id = j.id
        WHERE m.candidate_user_id = %s
        ORDER BY m.id DESC;
        """
        cursor.execute(sql, (user_id,))
        letters = cursor.fetchall()
    conn.close()
    return letters


def confirm_candidate_letter(letter_id: int) -> str:
    """Lưu thời điểm ứng viên xác nhận tham gia phỏng vấn trong hộp thư."""
    now_vn = vn_now_str()
    conn = get_connection()
    with conn.cursor() as cursor:
        cursor.execute("UPDATE `messages` SET `responded_at` = %s WHERE `id` = %s;", (now_vn, letter_id))
        conn.commit()
    conn.close()
    return now_vn


def get_evaluation_by_id(eval_id: int) -> Optional[Dict[str, Any]]:
    """Lấy thông tin chi tiết của một bản ghi đánh giá theo eval_id."""
    conn = get_connection()
    with conn.cursor() as cursor:
        cursor.execute("""
        SELECT e.*, c.candidate_code, c.original_filename
        FROM `evaluations` e
        JOIN `candidates` c ON e.candidate_id = c.id
        WHERE e.id = %s;
        """, (eval_id,))
        row = cursor.fetchone()
        if row and isinstance(row.get("full_result_json"), str):
            row["full_result_json"] = json.loads(row["full_result_json"])
    conn.close()
    return row


def save_ml_feedback(
    eval_id: int,
    candidate_code: str,
    hr_label: int,
    feedback_note: str,
    rule_score: float,
    ml_score_before: float
) -> int:
    """Lưu phản hồi sửa lỗi của HR để phục vụ Machine Learning tự học."""
    now_vn = vn_now_str()
    conn = get_connection()
    with conn.cursor() as cursor:
        cursor.execute("""
        INSERT INTO `ml_feedback` (`eval_id`, `candidate_code`, `hr_label`, `feedback_note`, `rule_score`, `ml_score_before`, `created_at`)
        VALUES (%s, %s, %s, %s, %s, %s, %s);
        """, (eval_id, candidate_code, hr_label, feedback_note, rule_score, ml_score_before, now_vn))
        conn.commit()
        fid = cursor.lastrowid
    conn.close()
    return fid


def get_ml_feedback_history(limit: int = 20) -> List[Dict[str, Any]]:
    """Lấy lịch sử các mẫu phản hồi mà mô hình ML đã học."""
    conn = get_connection()
    with conn.cursor() as cursor:
        cursor.execute("SELECT * FROM `ml_feedback` ORDER BY id DESC LIMIT %s;", (limit,))
        rows = cursor.fetchall()
    conn.close()
    return rows


def get_ml_feedback_with_features(limit: int = 500) -> List[Dict[str, Any]]:
    """Lấy toàn bộ phản hồi kèm full_result_json để khôi phục mô hình ML khi khởi động lại."""
    conn = get_connection()
    with conn.cursor() as cursor:
        cursor.execute("""
        SELECT f.id, f.eval_id, f.hr_label, e.full_result_json
        FROM `ml_feedback` f
        JOIN `evaluations` e ON f.eval_id = e.id
        ORDER BY f.id ASC
        LIMIT %s;
        """, (limit,))
        rows = cursor.fetchall()
        for r in rows:
            if isinstance(r.get("full_result_json"), str):
                r["full_result_json"] = json.loads(r["full_result_json"])
    conn.close()
    return rows


def delete_candidate_letter(letter_id: int) -> bool:
    """Xóa hoặc ẩn một thư tuyển dụng khỏi hộp thư ứng viên."""
    conn = get_connection()
    with conn.cursor() as cursor:
        cursor.execute("DELETE FROM `messages` WHERE `id` = %s;", (letter_id,))
        conn.commit()
    conn.close()
    return True
