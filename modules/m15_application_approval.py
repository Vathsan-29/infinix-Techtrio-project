"""Module 15: Application Approval (admin)
Admin works through submitted applications: start review, then approve or reject.
Rules: approval needs every required document Verified; rejection needs a reason;
a decided application cannot be changed."""
import csv
import io
from flask import Blueprint, request, jsonify, Response
from common.db import get_db
from common.auth_utils import admin_required, current_user_id
from common.constants import APPLICATION_STATUSES
from common.eligibility import check_scholarship, load_profile
from common.workflow import change_status, TransitionError, document_checklist, approval_blockers
from common.logger import log_event, notify_user

bp = Blueprint("approval", __name__, url_prefix="/api/approval")

_SELECT = ("SELECT a.*, s.name AS scholarship, s.amount, u.name AS student_name, u.email AS student_email "
           "FROM applications a JOIN scholarships s ON s.id=a.scholarship_id JOIN users u ON u.id=a.user_id")


def _csv_safe(v):
    s = "" if v is None else str(v)
    if s and s[0] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + s
    return s


def doc_details_for(db, a):
    rows = db.execute(
        """SELECT sd.doc_type, d.id AS document_id, d.original_name AS filename,
                  d.mime_type, d.status, d.remarks
           FROM scholarship_documents sd
           LEFT JOIN documents d ON d.user_id=? AND d.doc_type=sd.doc_type
           WHERE sd.scholarship_id=? ORDER BY sd.doc_type""",
        (a["user_id"], a["scholarship_id"]),
    ).fetchall()
    return [{
        "doc_type": r["doc_type"],
        "uploaded": r["document_id"] is not None,
        "document_id": r["document_id"],
        "filename": r["filename"],
        "mime_type": r["mime_type"],
        "status": r["status"] or "Missing",
        "remarks": r["remarks"] or "",
    } for r in rows]


def doc_status_for(db, a):
    """{doc_type: status or 'Missing'} for the scholarship's required documents."""
    return {i["doc_type"]: i["status"] or "Missing" for i in document_checklist(db, a["user_id"], a["scholarship_id"])}


def serialize(db, a):
    details = doc_details_for(db, a)
    docs = {d["doc_type"]: d["status"] for d in details}
    p, ac = load_profile(db, a["user_id"])
    return {"application_id": a["id"], "scholarship_id": a["scholarship_id"],
            "status": a["status"], "match_score": a["match_score"],
            "reapply_count": a["reapply_count"] if "reapply_count" in a.keys() else 0,
            "scholarship": a["scholarship"], "amount": a["amount"], "remarks": a["remarks"] or "",
            "student": {"id": a["user_id"], "name": a["student_name"], "email": a["student_email"],
                        "percentage": ac.get("percentage"), "family_income": p.get("family_income"),
                        "category": p.get("category")},
            "documents": docs,
            "document_details": details,
            "all_documents_verified": all(v == "Verified" for v in docs.values()),
            "submitted_at": a["submitted_at"], "last_updated": a["updated_at"]}


def _filtered_rows(db, status, q, scholarship_id):
    sql = _SELECT + " WHERE 1=1"
    params = []
    if status != "All":
        sql += " AND a.status=?"
        params.append(status)
    if scholarship_id:
        sql += " AND a.scholarship_id=?"
        params.append(int(scholarship_id))
    if q:
        sql += " AND (u.name LIKE ? OR u.email LIKE ? OR s.name LIKE ?)"
        params.extend([f"%{q}%"] * 3)
    sql += " ORDER BY a.match_score DESC, a.submitted_at"
    return db.execute(sql, params).fetchall()


@bp.get("/queue")
@admin_required
def queue():
    """?status=Submitted (default) | Under Review | Approved | Rejected | Withdrawn | All"""
    status = request.args.get("status", "Submitted")
    if status != "All" and status not in APPLICATION_STATUSES:
        return jsonify(error=f"status must be All or one of {list(APPLICATION_STATUSES)}"), 400
    q = (request.args.get("q") or "").strip()
    sid = (request.args.get("scholarship_id") or "").strip()
    db = get_db()
    rows = _filtered_rows(db, status, q, sid if sid.isdigit() else None)
    return jsonify([serialize(db, a) for a in rows])


@bp.get("/export")
@admin_required
def export_csv():
    """Export filtered applications as CSV for reports."""
    status = request.args.get("status", "All")
    if status != "All" and status not in APPLICATION_STATUSES:
        return jsonify(error=f"status must be All or one of {list(APPLICATION_STATUSES)}"), 400
    q = (request.args.get("q") or "").strip()
    sid = (request.args.get("scholarship_id") or "").strip()
    db = get_db()
    rows = _filtered_rows(db, status, q, sid if sid.isdigit() else None)
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["Application ID", "Student Name", "Student Email", "Category", "Percentage", "Family Income",
                "Scholarship", "Amount", "Match Score", "Status", "All Docs Verified", "Remarks", "Submitted At", "Last Updated"])
    for a in rows:
        item = serialize(db, a)
        st = item["student"]
        w.writerow([
            item["application_id"], _csv_safe(st["name"]), _csv_safe(st["email"]),
            _csv_safe(st.get("category") or ""), st.get("percentage") if st.get("percentage") is not None else "",
            st.get("family_income") if st.get("family_income") is not None else "",
            _csv_safe(item["scholarship"]), item["amount"] if item["amount"] is not None else "",
            item["match_score"], item["status"], "Yes" if item["all_documents_verified"] else "No",
            _csv_safe(item["remarks"]), item["submitted_at"] or "", item["last_updated"] or "",
        ])
    log_event(db, "applications_exported", "application", None,
              f"Exported {len(rows)} applications (status={status})", commit=True)
    return Response(
        buf.getvalue(),
        mimetype="text/csv",
        headers={"Content-Disposition": 'attachment; filename="applications_report.csv"'},
    )


@bp.get("/<int:app_id>")
@admin_required
def detail(app_id):
    """Full review sheet: profile, live eligibility re-check, documents, history."""
    db = get_db()
    a = db.execute(_SELECT + " WHERE a.id=?", (app_id,)).fetchone()
    if a is None:
        return jsonify(error="Application not found"), 404
    p, ac = load_profile(db, a["user_id"])
    s = db.execute("SELECT * FROM scholarships WHERE id=?", (a["scholarship_id"],)).fetchone()
    c = db.execute("SELECT * FROM eligibility_criteria WHERE scholarship_id=?", (s["id"],)).fetchone()
    ev = check_scholarship(s, c, p, ac)
    hist = db.execute("SELECT status, note, changed_by, changed_at FROM status_history "
                      "WHERE application_id=? ORDER BY id", (app_id,)).fetchall()
    blockers = approval_blockers(document_checklist(db, a["user_id"], a["scholarship_id"]))
    return jsonify(**serialize(db, a), personal_info=p, academic_info=ac,
                   eligibility={"eligible": ev["eligible"], "reasons": ev["reasons"]},
                   approval_blockers=blockers, history=[dict(h) for h in hist])


@bp.post("/<int:app_id>/review")
@admin_required
def start_review(app_id):
    db = get_db()
    a = db.execute(_SELECT + " WHERE a.id=?", (app_id,)).fetchone()
    if a is None:
        return jsonify(error="Application not found"), 404
    if a["status"] != "Submitted":
        return jsonify(error=f"Only 'Submitted' applications can move to review (now '{a['status']}')"), 400
    try:
        change_status(db, app_id, "Under Review", note="Admin started review", by=current_user_id())
    except TransitionError as e:
        db.rollback()
        return jsonify(error=str(e)), 400
    log_event(db, "application_review_started", "application", app_id,
              f"Started review for '{a['scholarship']}' (student #{a['user_id']})")
    notify_user(db, a["user_id"], "application_under_review",
                f"Application under review: {a['scholarship']}",
                "An administrator has started reviewing your application.", "#/applications")
    db.commit()
    return jsonify(message="Application is now under review", status="Under Review")


@bp.post("/<int:app_id>/decide")
@admin_required
def decide(app_id):
    """Body: {"decision": "approve" | "reject", "remarks": "..."}"""
    d = request.get_json(silent=True) or {}
    decision = (d.get("decision") or "").lower()
    remarks = (d.get("remarks") or "").strip()
    db = get_db()
    a = db.execute(_SELECT + " WHERE a.id=?", (app_id,)).fetchone()
    if a is None:
        return jsonify(error="Application not found"), 404
    if a["status"] in ("Approved", "Rejected"):
        return jsonify(error=f"Already {a['status'].lower()}; decision is final"), 400
    if a["status"] not in ("Submitted", "Under Review"):
        return jsonify(error=f"Cannot decide an application in status '{a['status']}'"), 400

    if decision == "approve":
        docs = doc_status_for(db, a)
        not_ok = {k: v for k, v in docs.items() if v != "Verified"}
        if not_ok:
            return jsonify(error="All required documents must be verified first",
                           documents_pending=not_ok,
                           blockers=approval_blockers(document_checklist(db, a["user_id"], a["scholarship_id"]))), 400
        new, note = "Approved", remarks or "Approved by admin"
    elif decision == "reject":
        if not remarks:
            return jsonify(error="A reason is required to reject an application"), 400
        new, note = "Rejected", remarks
    else:
        return jsonify(error="decision must be 'approve' or 'reject'"), 400
    try:
        change_status(db, app_id, new, note=note, by=current_user_id(), remarks=remarks)
    except TransitionError as e:
        db.rollback()
        return jsonify(error=str(e)), 409
    log_event(db, f"application_{new.lower()}", "application", app_id,
              f"{new} '{a['scholarship']}' for student #{a['user_id']}" + (f" ({remarks})" if remarks else ""))
    notify_user(
        db, a["user_id"], f"application_{new.lower()}",
        f"Application {new}: {a['scholarship']}",
        f"Your application was {new.lower()}." + (f" Remarks: {remarks}" if remarks else ""),
        "#/applications",
    )
    db.commit()
    a = db.execute(_SELECT + " WHERE a.id=?", (app_id,)).fetchone()
    return jsonify(message=f"Application {new.lower()}", application=serialize(db, a))
