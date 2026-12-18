"""Module 17: Notifications, Bookmarks, Admin User/Student Management & Activity Logs."""
import csv
import io
import re
import sqlite3
from flask import Blueprint, request, jsonify, Response
from werkzeug.security import generate_password_hash
from common.db import get_db
from common.auth_utils import login_required, admin_required, current_user_id
from common.eligibility import load_profile, profile_completeness
from common.logger import log_event, now_iso

bp = Blueprint("extras", __name__)
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _csv_safe(v):
    s = "" if v is None else str(v)
    if s and s[0] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + s
    return s


# ---- Notifications (student/user) -------------------------------------------------------
@bp.get("/api/notifications")
@login_required
def list_notifications():
    uid = current_user_id()
    db = get_db()
    rows = db.execute(
        "SELECT id, type, title, message, link, is_read, created_at "
        "FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 50",
        (uid,),
    ).fetchall()
    unread = db.execute(
        "SELECT COUNT(*) FROM notifications WHERE user_id=? AND is_read=0", (uid,)
    ).fetchone()[0]
    return jsonify(unread_count=unread, notifications=[dict(r) for r in rows])


@bp.post("/api/notifications/<int:nid>/read")
@login_required
def mark_read(nid):
    db = get_db()
    cur = db.execute("UPDATE notifications SET is_read=1 WHERE id=? AND user_id=?", (nid, current_user_id()))
    db.commit()
    if cur.rowcount == 0:
        return jsonify(error="Notification not found"), 404
    return jsonify(message="Marked as read")


@bp.post("/api/notifications/read-all")
@login_required
def mark_all_read():
    db = get_db()
    db.execute("UPDATE notifications SET is_read=1 WHERE user_id=? AND is_read=0", (current_user_id(),))
    db.commit()
    return jsonify(message="All notifications marked as read")


# ---- Bookmarks / Saved Scholarships -----------------------------------------------------
@bp.get("/api/bookmarks")
@login_required
def list_bookmarks():
    rows = get_db().execute(
        "SELECT scholarship_id, created_at FROM bookmarks WHERE user_id=? ORDER BY created_at DESC",
        (current_user_id(),),
    ).fetchall()
    return jsonify([dict(r) for r in rows])


@bp.post("/api/bookmarks/<int:sid>")
@login_required
def add_bookmark(sid):
    uid = current_user_id()
    db = get_db()
    if not db.execute("SELECT 1 FROM scholarships WHERE id=? AND is_active=1", (sid,)).fetchone():
        return jsonify(error="Scholarship not found"), 404
    db.execute(
        "INSERT OR IGNORE INTO bookmarks(user_id, scholarship_id, created_at) VALUES (?,?,?)",
        (uid, sid, now_iso()),
    )
    log_event(db, "scholarship_bookmarked", "scholarship", sid, "Bookmarked scholarship", commit=True)
    return jsonify(message="Saved to bookmarks", scholarship_id=sid), 201


@bp.delete("/api/bookmarks/<int:sid>")
@login_required
def remove_bookmark(sid):
    uid = current_user_id()
    db = get_db()
    db.execute("DELETE FROM bookmarks WHERE user_id=? AND scholarship_id=?", (uid, sid))
    log_event(db, "scholarship_unbookmarked", "scholarship", sid, "Removed bookmark", commit=True)
    return jsonify(message="Removed from bookmarks", scholarship_id=sid)


# ---- Admin: Students Management ---------------------------------------------------------
@bp.get("/api/admin/students")
@admin_required
def admin_list_students():
    q = (request.args.get("q") or "").strip()
    db = get_db()
    sql = """
        SELECT u.id, u.name, u.email, u.created_at,
               p.category, p.state, p.family_income,
               a.education_level, a.percentage,
               (SELECT COUNT(*) FROM applications ap WHERE ap.user_id=u.id) AS application_count,
               (SELECT COUNT(*) FROM documents d WHERE d.user_id=u.id) AS document_count,
               (SELECT COUNT(*) FROM documents d WHERE d.user_id=u.id AND d.status='Verified') AS verified_docs
        FROM users u
        LEFT JOIN personal_info p ON p.user_id=u.id
        LEFT JOIN academic_info a ON a.user_id=u.id
        WHERE u.role='student'
    """
    params = []
    if q:
        sql += " AND (u.name LIKE ? OR u.email LIKE ? OR p.state LIKE ? OR p.category LIKE ?)"
        params.extend([f"%{q}%"] * 4)
    sql += " ORDER BY u.id DESC"
    rows = db.execute(sql, params).fetchall()
    out = []
    for r in rows:
        p, ac = load_profile(db, r["id"])
        comp = profile_completeness(p, ac)
        item = dict(r)
        item["profile_percent"] = comp["percent"]
        out.append(item)
    return jsonify(out)


@bp.get("/api/admin/students/<int:student_id>")
@admin_required
def admin_student_detail(student_id):
    db = get_db()
    u = db.execute(
        "SELECT id, name, email, role, created_at FROM users WHERE id=? AND role='student'",
        (student_id,),
    ).fetchone()
    if u is None:
        return jsonify(error="Student not found"), 404
    p, ac = load_profile(db, student_id)
    comp = profile_completeness(p, ac)
    docs = db.execute(
        "SELECT id, doc_type, original_name AS filename, status, remarks, uploaded_at, reviewed_at "
        "FROM documents WHERE user_id=? ORDER BY doc_type",
        (student_id,),
    ).fetchall()
    apps = db.execute(
        """SELECT a.id AS application_id, s.name AS scholarship, s.amount, a.status,
                  a.match_score, a.submitted_at, a.updated_at, a.remarks, a.reapply_count
           FROM applications a JOIN scholarships s ON s.id=a.scholarship_id
           WHERE a.user_id=? ORDER BY a.updated_at DESC""",
        (student_id,),
    ).fetchall()
    logs = db.execute(
        "SELECT id, action, entity_type, entity_id, details, created_at "
        "FROM activity_logs WHERE user_id=? ORDER BY id DESC LIMIT 25",
        (student_id,),
    ).fetchall()
    return jsonify(
        student=dict(u),
        personal_info=p,
        academic_info=ac,
        completeness=comp,
        documents=[dict(d) for d in docs],
        applications=[dict(a) for a in apps],
        recent_logs=[dict(l) for l in logs],
    )


# ---- Admin: Admin Accounts List & Creation ----------------------------------------------
@bp.get("/api/admin/admins")
@admin_required
def list_admins():
    rows = get_db().execute(
        """SELECT u.id, u.name, u.email, u.created_at,
                  (SELECT MAX(l.created_at) FROM activity_logs l WHERE l.user_id=u.id AND l.action='login_success') AS last_login,
                  (SELECT COUNT(*) FROM activity_logs l WHERE l.user_id=u.id) AS actions_count
           FROM users u WHERE u.role='admin' ORDER BY u.id ASC"""
    ).fetchall()
    return jsonify([dict(r) for r in rows])


@bp.post("/api/admin/admins")
@admin_required
def create_admin_user():
    d = request.get_json(silent=True) or {}
    name = (d.get("name") or "").strip()
    email = (d.get("email") or "").strip().lower()
    password = d.get("password") or ""
    if not name or not EMAIL_RE.match(email):
        return jsonify(error="Valid name and email are required"), 400
    if not isinstance(password, str) or len(password) < 8:
        return jsonify(error="Password must be at least 8 characters"), 400
    db = get_db()
    try:
        cur = db.execute(
            "INSERT INTO users(name,email,password_hash,role) VALUES (?,?,?,'admin')",
            (name, email, generate_password_hash(password)),
        )
        aid = cur.lastrowid
        log_event(db, "admin_created", "user", aid, f"Created admin account {email}")
        db.commit()
    except sqlite3.IntegrityError:
        return jsonify(error="Email already registered"), 409
    return jsonify(message="Admin created", admin={"id": aid, "name": name, "email": email, "role": "admin"}), 201


# ---- Admin: Activity Logs & Export ------------------------------------------------------
def _query_logs(db, q, action, role, limit):
    sql = "SELECT * FROM activity_logs WHERE 1=1"
    params = []
    if action:
        sql += " AND action=?"
        params.append(action)
    if role:
        sql += " AND actor_role=?"
        params.append(role)
    if q:
        sql += " AND (actor_email LIKE ? OR action LIKE ? OR details LIKE ? OR entity_type LIKE ?)"
        params.extend([f"%{q}%"] * 4)
    sql += " ORDER BY id DESC LIMIT ?"
    params.append(limit)
    return db.execute(sql, params).fetchall()


@bp.get("/api/admin/logs")
@admin_required
def get_logs():
    q = (request.args.get("q") or "").strip()
    action = (request.args.get("action") or "").strip()
    role = (request.args.get("role") or "").strip()
    try:
        limit = min(max(int(request.args.get("limit", 200)), 1), 1000)
    except (TypeError, ValueError):
        limit = 200
    db = get_db()
    rows = _query_logs(db, q, action, role, limit)
    actions = [r["action"] for r in db.execute("SELECT DISTINCT action FROM activity_logs ORDER BY action")]
    total = db.execute("SELECT COUNT(*) FROM activity_logs").fetchone()[0]
    return jsonify(total=total, actions=actions, logs=[dict(r) for r in rows])


@bp.get("/api/admin/logs/export")
@admin_required
def export_logs():
    q = (request.args.get("q") or "").strip()
    action = (request.args.get("action") or "").strip()
    role = (request.args.get("role") or "").strip()
    db = get_db()
    rows = _query_logs(db, q, action, role, 5000)
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["ID", "Timestamp", "User ID", "Actor Email", "Actor Role", "Action", "Entity Type", "Entity ID", "Details", "IP"])
    for r in rows:
        w.writerow([
            r["id"], r["created_at"], r["user_id"] or "", _csv_safe(r["actor_email"]),
            _csv_safe(r["actor_role"]), _csv_safe(r["action"]), _csv_safe(r["entity_type"]),
            r["entity_id"] or "", _csv_safe(r["details"]), _csv_safe(r["ip_address"]),
        ])
    log_event(db, "logs_exported", "activity_logs", None, f"Exported {len(rows)} log entries", commit=True)
    return Response(
        buf.getvalue(),
        mimetype="text/csv",
        headers={"Content-Disposition": 'attachment; filename="activity_logs.csv"'},
    )
