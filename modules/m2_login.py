"""Module 2: Login / logout, change password, and forgot-password recovery."""
import os
import secrets
from datetime import datetime, timedelta, timezone
from flask import Blueprint, request, jsonify, session, redirect, render_template_string
from werkzeug.security import check_password_hash, generate_password_hash
from common.db import get_db
from common.auth_utils import login_required, current_user
from common.logger import log_event, now_iso

bp = Blueprint("login", __name__, url_prefix="/api")


@bp.post("/login")
def login():
    d = request.get_json(silent=True) or {}
    email = (d.get("email") or "").strip().lower()
    password = d.get("password") or ""
    db = get_db()
    user = db.execute("SELECT * FROM users WHERE email=?", (email,)).fetchone()
    if not user or not check_password_hash(user["password_hash"], str(password)):
        log_event(db, "login_failed", "user", user["id"] if user else None,
                  f"Failed sign-in attempt for {email or '(empty)'}", commit=True)
        return jsonify(error="Invalid email or password"), 401
    session.clear()
    session["user_id"] = user["id"]      # role is NOT cached; it is read from the DB per request
    session.permanent = True
    log_event(db, "login_success", "user", user["id"], f"Signed in as {user['role']}", user=user, commit=True)
    return jsonify(message="Login successful", name=user["name"], role=user["role"])


@bp.post("/logout")
def logout():
    u = current_user()
    if u is not None:
        log_event(get_db(), "logout", "user", u["id"], "Signed out", user=u, commit=True)
    session.clear()
    return jsonify(message="Logged out")


@bp.get("/me")
@login_required
def me():
    return jsonify(dict(current_user()))


@bp.post("/change-password")
@login_required
def change_password():
    d = request.get_json(silent=True) or {}
    cur_pw = d.get("current_password") or ""
    new_pw = d.get("new_password") or ""
    confirm = d.get("confirm_password")
    if not cur_pw:
        return jsonify(error="Current password is required"), 400
    if not isinstance(new_pw, str) or len(new_pw) < 8:
        return jsonify(error="New password must be at least 8 characters"), 400
    if confirm is not None and new_pw != confirm:
        return jsonify(error="New passwords do not match"), 400
    if cur_pw == new_pw:
        return jsonify(error="New password must be different from current password"), 400
    db = get_db()
    u = current_user()
    row = db.execute("SELECT * FROM users WHERE id=?", (u["id"],)).fetchone()
    if not row or not check_password_hash(row["password_hash"], str(cur_pw)):
        log_event(db, "password_change_failed", "user", u["id"], "Incorrect current password", user=u, commit=True)
        return jsonify(error="Current password is incorrect"), 401
    db.execute("UPDATE users SET password_hash=? WHERE id=?", (generate_password_hash(new_pw), u["id"]))
    log_event(db, "password_changed", "user", u["id"], "User changed password", user=u, commit=True)
    return jsonify(message="Password changed successfully")


@bp.post("/forgot-password/request")
def forgot_password_request():
    d = request.get_json(silent=True) or {}
    email = (d.get("email") or "").strip().lower()
    if not email:
        return jsonify(error="Email is required"), 400
    db = get_db()
    user = db.execute("SELECT id, name, email, role FROM users WHERE email=?", (email,)).fetchone()
    if not user:
        log_event(db, "password_reset_unknown_email", "user", None, f"Reset requested for {email}", commit=True)
        return jsonify(message="If an account matches that email, a 6-digit reset code has been issued.")
    code = f"{secrets.randbelow(1000000):06d}"
    expires = (datetime.now(timezone.utc) + timedelta(minutes=15)).isoformat(timespec="seconds")
    db.execute("UPDATE password_resets SET used=1 WHERE user_id=? AND used=0", (user["id"],))
    db.execute(
        "INSERT INTO password_resets(user_id, code_hash, expires_at, created_at) VALUES (?,?,?,?)",
        (user["id"], generate_password_hash(code), expires, now_iso()),
    )
    log_event(db, "password_reset_requested", "user", user["id"], f"Reset code issued for {email}", user=user, commit=True)
    payload = {"message": "Reset code generated (valid for 15 minutes)."}
    if os.environ.get("LOCAL_DEMO_RESET", "1") == "1":
        payload["demo_reset_code"] = code
    return jsonify(payload)


@bp.post("/forgot-password/reset")
def forgot_password_reset():
    d = request.get_json(silent=True) or {}
    email = (d.get("email") or "").strip().lower()
    code = (d.get("code") or "").strip()
    new_pw = d.get("new_password") or ""
    if not email or not code:
        return jsonify(error="Email and reset code are required"), 400
    if not isinstance(new_pw, str) or len(new_pw) < 8:
        return jsonify(error="New password must be at least 8 characters"), 400
    db = get_db()
    user = db.execute("SELECT id, email, role FROM users WHERE email=?", (email,)).fetchone()
    if not user:
        return jsonify(error="Invalid or expired reset code"), 400
    reset = db.execute(
        "SELECT * FROM password_resets WHERE user_id=? AND used=0 ORDER BY id DESC LIMIT 1",
        (user["id"],),
    ).fetchone()
    if not reset or reset["expires_at"] < now_iso() or reset["attempts"] >= 5:
        return jsonify(error="Reset code expired or too many attempts; request a new code"), 400
    if not check_password_hash(reset["code_hash"], code):
        db.execute("UPDATE password_resets SET attempts=attempts+1 WHERE id=?", (reset["id"],))
        log_event(db, "password_reset_failed", "user", user["id"], "Wrong reset code entered", user=user, commit=True)
        return jsonify(error="Invalid reset code"), 400
    db.execute("UPDATE users SET password_hash=? WHERE id=?", (generate_password_hash(new_pw), user["id"]))
    db.execute("UPDATE password_resets SET used=1 WHERE id=?", (reset["id"],))
    log_event(db, "password_reset_completed", "user", user["id"], f"Password reset via code for {email}", user=user, commit=True)
    return jsonify(message="Password reset successful; you can now sign in")


LOGIN_PAGE = """
<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Scholarship Platform - Sign in</title>
<style>
 body{font-family:system-ui,sans-serif;max-width:380px;margin:60px auto;padding:0 16px;color:#222}
 input,button{width:100%;box-sizing:border-box;padding:10px;margin:6px 0;font-size:15px}
 button{background:#1b5e20;color:#fff;border:0;border-radius:6px;cursor:pointer}
 .tabs a{cursor:pointer;margin-right:14px;color:#1b5e20}.tabs a.on{font-weight:700;text-decoration:underline}
 #msg{color:#b71c1c;min-height:20px;font-size:14px}
</style></head><body>
<h2>Scholarship Platform</h2>
<div class="tabs"><a id="t1" class="on" onclick="mode(1)">Sign in</a><a id="t2" onclick="mode(2)">Register</a></div>
<input id="name" placeholder="Full name" style="display:none">
<input id="email" type="email" placeholder="Email">
<input id="pw" type="password" placeholder="Password (min 8 characters)">
<button onclick="go()" id="btn">Sign in</button>
<div id="msg"></div>
<script>
let reg=false;
function mode(m){reg=m==2;name.style.display=reg?"block":"none";btn.textContent=reg?"Register":"Sign in";
 t1.className=reg?"":"on";t2.className=reg?"on":"";msg.textContent="";}
async function post(url,body){const r=await fetch(url,{method:"POST",credentials:"same-origin",
 headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});return [r.ok,await r.json()];}
async function go(){
 msg.textContent="";
 if(reg){const [ok,d]=await post("/api/register",{name:name.value,email:email.value,password:pw.value});
  if(!ok){msg.textContent=d.error;return;}}
 const [ok,d]=await post("/api/login",{email:email.value,password:pw.value});
 if(!ok){msg.textContent=d.error;return;}
 const next=new URLSearchParams(location.search).get("next");
 location.href=next&&next.startsWith("/")?next:(d.role==="admin"?"/admin/dashboard":"/recommendations");
}
</script></body></html>
"""


pages = Blueprint("login_pages", __name__)


@pages.get("/login")
def login_page():
    return render_template_string(LOGIN_PAGE)


@pages.get("/logout")
def logout_page():
    session.clear()
    return redirect("/login")
