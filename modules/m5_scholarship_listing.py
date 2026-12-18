"""Module 5: Scholarship Listing (browse / search / filter / sort for students)"""
from datetime import date, timedelta
from flask import Blueprint, request, jsonify
from common.db import get_db
from common.auth_utils import login_required

bp = Blueprint("listing", __name__, url_prefix="/api/scholarships")


@bp.get("")
@login_required
def list_scholarships():
    q = (request.args.get("q") or "").strip()
    min_amount = request.args.get("min_amount")
    closing_soon = request.args.get("closing_soon") in ("1", "true", "yes")
    sort = request.args.get("sort") or "deadline"
    today = date.today()
    sql = "SELECT * FROM scholarships WHERE is_active=1 AND (deadline IS NULL OR deadline>=?)"
    params = [today.isoformat()]
    if q:
        sql += " AND (name LIKE ? OR provider LIKE ? OR description LIKE ?)"
        params += [f"%{q}%"] * 3
    if min_amount not in (None, ""):
        try:
            sql += " AND amount>=?"
            params.append(float(min_amount))
        except ValueError:
            pass
    if closing_soon:
        sql += " AND deadline IS NOT NULL AND deadline<=?"
        params.append((today + timedelta(days=14)).isoformat())
    order_map = {
        "deadline": "deadline IS NULL, deadline",
        "amount_desc": "amount IS NULL, amount DESC, deadline IS NULL, deadline",
        "amount_asc": "amount IS NULL, amount ASC, deadline IS NULL, deadline",
        "name": "name COLLATE NOCASE ASC",
    }
    sql += " ORDER BY " + order_map.get(sort, order_map["deadline"])
    rows = get_db().execute(sql, params).fetchall()
    return jsonify([dict(r) for r in rows])


@bp.get("/<int:sid>")
@login_required
def scholarship_detail(sid):
    db = get_db()
    s = db.execute("SELECT * FROM scholarships WHERE id=? AND is_active=1", (sid,)).fetchone()
    if not s:
        return jsonify(error="Scholarship not found"), 404
    c = db.execute("SELECT * FROM eligibility_criteria WHERE scholarship_id=?", (sid,)).fetchone()
    docs = [r["doc_type"] for r in db.execute(
        "SELECT doc_type FROM scholarship_documents WHERE scholarship_id=? ORDER BY doc_type", (sid,))]
    return jsonify(scholarship=dict(s), criteria=dict(c) if c else None, required_documents=docs)
