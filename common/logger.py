"""Centralised audit logging and student notification helpers."""
from datetime import datetime, timezone
from flask import request, has_request_context
from common.auth_utils import current_user


def now_iso():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def log_event(db, action, entity_type=None, entity_id=None, details=None, user=None, commit=False):
    """Record an action in `activity_logs`. Does not commit unless `commit=True`."""
    uid = actor_email = actor_role = ip = None
    if user is not None:
        uid = user["id"] if "id" in user.keys() else user.get("id")
        actor_email = user["email"] if "email" in user.keys() else user.get("email")
        actor_role = user["role"] if "role" in user.keys() else user.get("role")
    elif has_request_context():
        u = current_user()
        if u is not None:
            uid, actor_email, actor_role = u["id"], u["email"], u["role"]
    if has_request_context():
        ip = request.remote_addr
    db.execute(
        """INSERT INTO activity_logs
           (user_id, actor_email, actor_role, action, entity_type, entity_id, details, ip_address, created_at)
           VALUES (?,?,?,?,?,?,?,?,?)""",
        (uid, actor_email, actor_role, action, entity_type, entity_id, details, ip, now_iso()),
    )
    if commit:
        db.commit()


def notify_user(db, user_id, ntype, title, message, link=None):
    """Create an in-app notification for a student (and record an alert log). Caller commits."""
    now = now_iso()
    db.execute(
        """INSERT INTO notifications(user_id, type, title, message, link, is_read, created_at)
           VALUES (?,?,?,?,?,0,?)""",
        (user_id, ntype, title, message, link, now),
    )
    db.execute(
        """INSERT INTO activity_logs
           (user_id, actor_email, actor_role, action, entity_type, entity_id, details, ip_address, created_at)
           VALUES (?,?,?,?,?,?,?,?,?)""",
        (user_id, None, "system", "notification_created", "notification", user_id,
         f"[{ntype}] {title}: {message}", None, now),
    )
