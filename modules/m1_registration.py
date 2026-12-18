"""Module 1: Student Registration"""
import re
import sqlite3
from flask import Blueprint, request, jsonify
from werkzeug.security import generate_password_hash
from common.db import get_db
from common.logger import log_event

bp = Blueprint("registration", __name__, url_prefix="/api")
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


@bp.post("/register")
def register():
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
            "INSERT INTO users(name,email,password_hash,role) VALUES (?,?,?,'student')",
            (name, email, generate_password_hash(password)))
        uid = cur.lastrowid
        log_event(db, "student_registered", "user", uid, f"Registered student {email}",
                  user={"id": uid, "email": email, "role": "student"})
        db.commit()
    except sqlite3.IntegrityError:
        return jsonify(error="Email already registered"), 409
    return jsonify(message="Registration successful", user_id=uid), 201
