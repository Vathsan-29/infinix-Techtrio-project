"""Module 6: Scholarship Administration (admin CRUD)"""
from datetime import date
from flask import Blueprint, request, jsonify
from common.db import get_db
from common.auth_utils import admin_required
from common.logger import log_event

bp = Blueprint("sch_admin", __name__, url_prefix="/api/admin/scholarships")
FIELDS = ("name", "provider", "description", "amount", "deadline", "is_active")


def _validate(d, partial=False):
    if (not partial or "name" in d) and not str(d.get("name") or "").strip():
        return "name is required"
    if d.get("deadline"):
        try:
            date.fromisoformat(d["deadline"])
        except (ValueError, TypeError):
            return "deadline must be YYYY-MM-DD"
    if d.get("amount") not in (None, ""):
        try:
            if float(d["amount"]) < 0:
                return "amount cannot be negative"
        except (TypeError, ValueError):
            return "amount must be a number"
    return None


def _clean(d):
    """Normalise incoming values to what the table stores."""
    out = {}
    for k in FIELDS:
        if k not in d:
            continue
        v = d[k]
        if k == "name":
            v = v.strip()
        elif k == "amount":
            v = float(v) if v not in (None, "") else None
        elif k == "deadline":
            v = v or None
        elif k == "is_active":
            v = 1 if v else 0
        out[k] = v
    return out


@bp.get("")
@admin_required
def all_scholarships():
    rows = get_db().execute(
        """SELECT s.*, (SELECT COUNT(*) FROM applications a WHERE a.scholarship_id=s.id) AS application_count
           FROM scholarships s ORDER BY s.id DESC"""
    ).fetchall()
    return jsonify([dict(r) for r in rows])


@bp.post("")
@admin_required
def create():
    d = request.get_json(silent=True) or {}
    err = _validate(d)
    if err:
        return jsonify(error=err), 400
    c = _clean(d)
    db = get_db()
    cur = db.execute(
        "INSERT INTO scholarships(name,provider,description,amount,deadline,is_active) VALUES (?,?,?,?,?,?)",
        (c["name"], c.get("provider"), c.get("description"), c.get("amount"),
         c.get("deadline"), c.get("is_active", 1)))
    sid = cur.lastrowid
    log_event(db, "scholarship_created", "scholarship", sid, f"Created scholarship '{c['name']}'")
    db.commit()
    return jsonify(message="Scholarship created", id=sid), 201


@bp.put("/<int:sid>")
@admin_required
def update(sid):
    d = request.get_json(silent=True) or {}
    err = _validate(d, partial=True)
    if err:
        return jsonify(error=err), 400
    c = _clean(d)
    if not c:
        return jsonify(error="No updatable fields provided"), 400
    db = get_db()
    cur = db.execute(f"UPDATE scholarships SET {', '.join(k + '=?' for k in c)} WHERE id=?",
                     list(c.values()) + [sid])
    if cur.rowcount == 0:
        db.rollback()
        return jsonify(error="Scholarship not found"), 404
    log_event(db, "scholarship_updated", "scholarship", sid, f"Updated fields: {', '.join(sorted(c))}")
    db.commit()
    return jsonify(message="Scholarship updated")


@bp.delete("/<int:sid>")
@admin_required
def delete(sid):
    db = get_db()
    if db.execute("SELECT 1 FROM applications WHERE scholarship_id=? LIMIT 1", (sid,)).fetchone():
        return jsonify(error="Scholarship has applications and cannot be deleted; "
                             "set is_active to false instead"), 409
    row = db.execute("SELECT name FROM scholarships WHERE id=?", (sid,)).fetchone()
    if row is None:
        return jsonify(error="Scholarship not found"), 404
    db.execute("DELETE FROM scholarships WHERE id=?", (sid,))
    log_event(db, "scholarship_deleted", "scholarship", sid, f"Deleted scholarship '{row['name']}'")
    db.commit()
    return jsonify(message="Scholarship deleted")
