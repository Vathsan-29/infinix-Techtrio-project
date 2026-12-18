"""Module 13: Application Submission
A student applies for a scholarship. Before accepting, the system re-checks: scholarship open,
deadline not passed, student eligible, no duplicate application, and every required document
uploaded (not rejected)."""
import sqlite3
from datetime import date
from flask import Blueprint, jsonify
from common.db import get_db
from common.auth_utils import login_required, current_user
from common.eligibility import check_scholarship, load_profile
from common.workflow import document_checklist, submission_blockers, create_application, reapply_application, TransitionError
from common.logger import log_event

bp = Blueprint("submit", __name__, url_prefix="/api/applications")


def missing_documents(checklist):
    return [i["doc_type"] for i in checklist if not i["uploaded"] or i["status"] == "Rejected"]


def _context(db, uid, sid):
    s = db.execute("SELECT * FROM scholarships WHERE id=? AND is_active=1", (sid,)).fetchone()
    if s is None:
        return None, None
    c = db.execute("SELECT * FROM eligibility_criteria WHERE scholarship_id=?", (sid,)).fetchone()
    p, a = load_profile(db, uid)
    return s, check_scholarship(s, c, p, a)


@bp.post("/<int:scholarship_id>/submit")
@login_required
def submit_application(scholarship_id):
    user = current_user()
    if user["role"] == "admin":
        return jsonify(error="Admins cannot apply for scholarships"), 403
    db = get_db()
    s, ev = _context(db, user["id"], scholarship_id)
    if s is None:
        return jsonify(error="Scholarship not found"), 404
    existing = db.execute(
        "SELECT id, status, reapply_count FROM applications WHERE user_id=? AND scholarship_id=?",
        (user["id"], s["id"]),
    ).fetchone()
    if existing and existing["status"] != "Withdrawn":
        return jsonify(error="You have already applied for this scholarship"), 409
    if existing and existing["status"] == "Withdrawn" and (existing["reapply_count"] or 0) >= 1:
        return jsonify(error="You have already used your one re-apply chance for this scholarship"), 409
    if not ev["open"]:
        return jsonify(error="Applications are closed", reasons=ev["reasons"]), 400
    if not ev["eligible"]:
        return jsonify(error="Not eligible", status=ev["status"], reasons=ev["reasons"]), 400
    checklist = document_checklist(db, user["id"], s["id"])
    blockers = submission_blockers(checklist)
    if blockers:
        return jsonify(error="Required documents missing or rejected",
                       missing_documents=missing_documents(checklist), blockers=blockers), 400
    reapplied = False
    try:
        if existing and existing["status"] == "Withdrawn":
            aid = reapply_application(db, existing["id"], user["id"], ev["score"])
            reapplied = True
            log_event(db, "application_reapplied", "application", aid,
                      f"Re-applied for '{s['name']}' (1/1 chance used)")
        else:
            aid = create_application(db, user["id"], s["id"], ev["score"])
            log_event(db, "application_submitted", "application", aid,
                      f"Applied for '{s['name']}' (score {ev['score']}%)")
        db.commit()
    except (sqlite3.IntegrityError, TransitionError):  # two simultaneous requests: unique constraint wins
        db.rollback()
        return jsonify(error="You have already applied for this scholarship"), 409
    msg = "Application re-submitted (final chance used)" if reapplied else "Application submitted"
    return jsonify(message=msg, application_id=aid,
                   status="Submitted", match_score=ev["score"], reapplied=reapplied), 201


@bp.get("/<int:scholarship_id>/readiness")
@login_required
def readiness(scholarship_id):
    """Pre-flight check: what is still needed before applying."""
    user = current_user()
    db = get_db()
    s, ev = _context(db, user["id"], scholarship_id)
    if s is None:
        return jsonify(error="Scholarship not found"), 404
    checklist = document_checklist(db, user["id"], s["id"])
    missing = missing_documents(checklist)
    existing = db.execute(
        "SELECT id, status, reapply_count FROM applications WHERE user_id=? AND scholarship_id=?",
        (user["id"], s["id"]),
    ).fetchone()
    can_reapply = bool(existing and existing["status"] == "Withdrawn" and (existing["reapply_count"] or 0) < 1)
    reapply_used = bool(existing and (existing["reapply_count"] or 0) >= 1)
    already = bool(existing) and not can_reapply
    days_left = (date.fromisoformat(s["deadline"]) - date.today()).days if s["deadline"] else None
    return jsonify(
        eligible=ev["eligible"], reasons=ev["reasons"], fixes=ev["fixes"], open=ev["open"],
        missing_documents=missing, already_applied=already,
        application_id=existing["id"] if existing else None,
        application_status=existing["status"] if existing else None,
        can_reapply=can_reapply, reapply_used=reapply_used,
        days_left=days_left,
        can_submit=ev["can_apply"] and not missing and not already,
    )
