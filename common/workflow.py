"""Application life-cycle + document checklist logic shared by modules 10-12."""
from datetime import datetime, timezone


def now_iso():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


# allowed status transitions (who may trigger them is enforced by the routes)
TRANSITIONS = {
    "Submitted": {"Under Review", "Approved", "Rejected", "Withdrawn"},
    "Under Review": {"Approved", "Rejected", "Withdrawn"},
    "Approved": set(),
    "Rejected": set(),
    "Withdrawn": set(),
}
ACTIVE_STATUSES = ("Submitted", "Under Review")
FINAL_STATUSES = ("Approved", "Rejected", "Withdrawn")


class TransitionError(Exception):
    pass


def change_status(db, app_id, new_status, note="", by=None, remarks=None, match_score=None):
    """Move an application to `new_status`, validating the transition and writing history.
    Does NOT commit - the caller commits so related changes stay atomic."""
    row = db.execute("SELECT status FROM applications WHERE id=?", (app_id,)).fetchone()
    if row is None:
        raise TransitionError("Application not found")
    old = row["status"]
    if new_status not in TRANSITIONS.get(old, set()):
        raise TransitionError(f"Cannot move an application from '{old}' to '{new_status}'")
    now = now_iso()
    sets, vals = ["status=?", "updated_at=?"], [new_status, now]
    if remarks is not None:
        sets.append("remarks=?")
        vals.append(remarks)
    if match_score is not None:
        sets.append("match_score=?")
        vals.append(match_score)
    # the "AND status=?" guard stops two concurrent requests both applying a decision
    cur = db.execute(f"UPDATE applications SET {', '.join(sets)} WHERE id=? AND status=?",
                     vals + [app_id, old])
    if cur.rowcount == 0:
        raise TransitionError("Application was changed by someone else; reload and retry")
    db.execute("INSERT INTO status_history(application_id,status,note,changed_by,changed_at) VALUES (?,?,?,?,?)",
               (app_id, new_status, note, by, now))


def create_application(db, uid, sid, score, note="Application submitted by student"):
    """Insert an application straight into 'Submitted' with its first history row. Caller commits."""
    now = now_iso()
    aid = db.execute("INSERT INTO applications(user_id,scholarship_id,status,match_score,created_at,submitted_at,updated_at) "
                     "VALUES (?,?,'Submitted',?,?,?,?)", (uid, sid, score, now, now, now)).lastrowid
    db.execute("INSERT INTO status_history(application_id,status,note,changed_by,changed_at) VALUES (?,?,?,?,?)",
               (aid, "Submitted", note, uid, now))
    return aid


def reapply_application(db, app_id, uid, score, note="Re-applied by student (1/1 re-apply chance used)"):
    """Allow one re-application on a previously Withdrawn application. Caller commits."""
    now = now_iso()
    cur = db.execute(
        """UPDATE applications
           SET status='Submitted', reapply_count=reapply_count+1, match_score=?,
               remarks=NULL, submitted_at=?, updated_at=?
           WHERE id=? AND user_id=? AND status='Withdrawn' AND reapply_count < 1""",
        (score, now, now, app_id, uid),
    )
    if cur.rowcount == 0:
        raise TransitionError("Cannot re-apply for this application")
    db.execute("INSERT INTO status_history(application_id,status,note,changed_by,changed_at) VALUES (?,?,?,?,?)",
               (app_id, "Submitted", note, uid, now))
    return app_id


def can_delete_document(db, uid, doc_row):
    """Return (allowed, reason_if_blocked) for deleting a student's document."""
    if doc_row["status"] == "Verified":
        return False, "Verified documents cannot be deleted; upload a replacement instead"
    in_use = db.execute(
        """SELECT 1 FROM applications a JOIN scholarship_documents sd ON sd.scholarship_id=a.scholarship_id
           WHERE a.user_id=? AND sd.doc_type=? AND a.status IN (?,?) LIMIT 1""",
        (uid, doc_row["doc_type"], *ACTIVE_STATUSES)).fetchone()
    if in_use:
        return False, "Document is part of an application under consideration; upload a replacement instead of deleting it"
    return True, None


def document_checklist(db, uid, sid):
    """Required documents of a scholarship, with this student's upload state for each."""
    rows = db.execute(
        """SELECT sd.doc_type, d.id AS document_id, d.status, d.remarks
           FROM scholarship_documents sd
           LEFT JOIN documents d ON d.user_id=? AND d.doc_type=sd.doc_type
           WHERE sd.scholarship_id=? ORDER BY sd.doc_type""", (uid, sid)).fetchall()
    return [{"doc_type": r["doc_type"], "uploaded": r["document_id"] is not None,
             "document_id": r["document_id"], "status": r["status"], "remarks": r["remarks"]}
            for r in rows]


def submission_blockers(checklist):
    """What stops a student submitting: missing or rejected required documents."""
    out = []
    for item in checklist:
        if not item["uploaded"]:
            out.append(f"Upload required document: {item['doc_type']}")
        elif item["status"] == "Rejected":
            out.append(f"Document '{item['doc_type']}' was rejected ({item['remarks'] or 'no reason given'}); upload a new one")
    return out


def approval_blockers(checklist):
    """What stops an admin approving: every required document must be Verified."""
    return [f"Document '{i['doc_type']}' is {i['status'] or 'not uploaded'}, must be Verified"
            for i in checklist if i["status"] != "Verified"]
