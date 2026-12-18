<<<<<<< HEAD
# ScholarMatch — Scholarship Eligibility & Recommendation Platform

Flask + SQLite full-stack web application (REST API + single-page frontend in `static/`).
Each of the 17 modules is a Flask Blueprint in `modules/`, and shared persistence, auth, eligibility, workflow, and audit-logging helpers live in `common/`.

---

## Quick Start (Step-by-Step)

### 1. Clone and open the project
```bash
git clone <your-repo-url>
cd scholarship_platform
```

### 2. Install dependencies
```bash
pip install -r requirements.txt
```

### 3. Initialize the database & seed sample data
```bash
python seed.py
```
This creates `scholarship.db` (all 14 tables), a default admin account, and 3 sample scholarships:
- **Admin login:** `admin@example.com` / `Admin@12345` *(change it after signing in)*

### 4. Start the server
```bash
python app.py
```

### 5. Open the app in your browser
Open:
```text
http://127.0.0.1:5000/app
```
> Use one host consistently (`127.0.0.1` or `localhost`, not both) so your browser sends the Flask session cookie on every request.

---

## Running Tests & Admin CLI

```bash
# Quick smoke test
python test_flow.py

# Full integration test suite (33 tests)
python -m unittest discover -s tests -v

# Create another admin account from CLI (or create one from Admin -> Admins in the UI)
flask --app app create-admin
```

---

## Key Features

### Student Portal
- **Auth & Account Recovery:** Register, Sign in, **Change Password**, and **Forgot Password** (6-digit reset code with 15-minute expiry).
- **Profile & Completeness Bar:** Read-only profile view with **Edit / Cancel** toggles and a live profile completeness bar.
- **Recommendations & Deadline Strip:** Ranked scholarship matches, **Closing soon (≤14 days)** reminder strip, and **Saved / Bookmarked** scholarships.
- **Eligibility Gaps ("What to fix") & What-If Simulator:** Clear explanation of why a scholarship is not eligible, plus an interactive **What-If** checker (`/what-if`) to test hypothetical marks, income, category, or education level.
- **Browse with Filters & Sort:** Search by keyword, filter by **Eligible only**, **Saved only**, **Closing soon**, **Min amount**, and sort by score, amount, deadline, or name.
- **Documents & Preview:** Upload PDF/PNG/JPG (2 MB max, magic-byte checked), inline **Preview** modal, and **Delete** automatically hidden on Verified or in-use documents.
- **Applications & 1 Re-apply Chance:** Track step-by-step progress timeline, withdraw active applications, and **re-apply once** after withdrawal.
- **Notification Bell & Bilingual UI:** In-app notification bell for document and application updates, plus an **English / தமிழ்** language toggle.

### Admin Portal
- **Dashboard & Charts:** KPI tiles, pure-SVG Application Status Donut Chart, Document Verification Pipeline, and per-scholarship application/funding bars.
- **Scholarships Management:** Create/Edit pre-filled modal (details, eligibility criteria, required docs), search, filter, and sort.
- **All-Documents Verification:** Filter across `All`, `Pending`, `Verified`, `Rejected`, search, inline PDF/image **Preview** modal, **Verify**, **Reject** (with mandatory reason), and **Re-open** decisions.
- **Application Review & CSV Export:** Search, filter, sort, **Export CSV** (`/api/approval/export`), and preview/verify/reject documents directly inside the application review sheet.
- **Student & Admin Management:** Searchable student directory with full profile inspection, plus Admin List and in-app **Create Admin** form.
- **Database Activity Logs (`activity_logs`):** Every significant user/admin/system action stored in SQLite with search, action/role filters, and CSV export.

---

## Modules Reference

| # | Module | File | Key endpoints |
|---|--------|------|---------------|
| 1 | Student Registration | `m1_registration.py` | `POST /api/register` |
| 2 | Login & Passwords | `m2_login.py` | `POST /api/login`, `/api/logout`, `GET /api/me`, `POST /api/change-password`, `/api/forgot-password/request`, `/api/forgot-password/reset` |
| 3 | Personal Information | `m3_personal_info.py` | `GET/PUT /api/profile/personal` |
| 4 | Academic Information | `m4_academic_info.py` | `GET/PUT /api/profile/academic` |
| 5 | Scholarship Listing | `m5_scholarship_listing.py` | `GET /api/scholarships?q=&sort=&min_amount=&closing_soon=`, `/api/scholarships/<id>` |
| 6 | Scholarship Administration | `m6_scholarship_admin.py` | `GET/POST /api/admin/scholarships`, `PUT/DELETE .../<id>` |
| 7 | Eligibility Criteria Setup | `m7_eligibility_criteria.py` | `GET/PUT/DELETE /api/admin/scholarships/<id>/criteria` |
| 8 | Eligibility Verification | `m8_eligibility_verification.py` | `GET /api/eligibility/check/<id>`, `/api/eligibility/recommendations` |
| 9 | Scholarship Matching | `m9_matching.py` | `GET /api/matching/all`, `/recommendations`, `/check/<id>`, `POST /api/matching/what-if` |
| 10 | Recommendation Display | `m10_recommendation.py` | `GET /api/recommendations`, page `GET /recommendations` |
| 11 | Document Upload | `m11_document_upload.py` | `POST/GET /api/documents`, `GET .../<id>/view`, `.../<id>/download`, `DELETE /api/documents/<id>`, `GET /api/documents/checklist/<sid>` |
| 12 | Document Verification | `m12_document_verification.py` | `GET /api/verification/pending`, `/all`, `/student/<id>`, `/<id>/file`, `POST /api/verification/<id>`; `GET/PUT /api/admin/scholarships/<id>/required-documents` |
| 13 | Application Submission | `m13_application_submission.py` | `POST /api/applications/<scholarship_id>/submit`, `GET .../<scholarship_id>/readiness` |
| 14 | Application Tracking | `m14_application_tracking.py` | `GET /api/applications`, `/api/applications/<application_id>`, `/summary`, `POST .../<application_id>/withdraw` |
| 15 | Application Approval | `m15_application_approval.py` | `GET /api/approval/queue`, `/api/approval/export`, `/api/approval/<id>`, `POST .../review`, `.../decide` |
| 16 | Admin Dashboard | `m16_admin_dashboard.py` | `GET /api/admin/dashboard`, page `GET /admin/dashboard` |
| 17 | Notifications, Bookmarks, Users & Logs | `m17_extras.py` | `/api/notifications*`, `/api/bookmarks*`, `/api/admin/students*`, `/api/admin/admins`, `/api/admin/logs*` |

Note the two id types under `/api/applications`: `<scholarship_id>/submit` and `/readiness` take a **scholarship** id;
`/<application_id>` and `/withdraw` take an **application** id.

---

## Database & Business Rules
- **SQLite (`scholarship.db`):** Automatically initialized/migrated on app startup via `init_db()` in `common/db.py` (14 tables including `activity_logs`, `notifications`, `password_resets`, and `bookmarks`).
- **Application life-cycle:** `Submitted -> Under Review -> Approved | Rejected`; `Withdrawn` by the student until a decision. Students have **1 chance to re-apply** after withdrawing (`reapply_count`). Every change is stored in `status_history`.
- **Eligibility:** Every criterion must pass **and** no needed profile field may be missing (missing data is reported, never treated as a pass).
- **Approval:** Requires every required document to be **Verified**; rejection requires a reason; `Approved` / `Rejected` are final.
- **Documents:** PDF/PNG/JPG, 2 MB max, file signature checked, stored under a random name in `uploads/<user_id>/`. Re-uploading replaces the file and resets status to `Pending`. Verified documents and documents in active applications cannot be deleted.
- **Scholarships:** Scholarships with existing applications cannot be deleted (set `is_active` to false instead).
- **Security note:** Set `SECRET_KEY` via environment variable in production (`LOCAL_DEMO_RESET=0` disables returning `demo_reset_code` in forgot-password responses when an external mail service is wired).
=======
# infinix-Techtrio-project
>>>>>>> 2b9eb36320bdb376f8e753a6359e855525c945b4
