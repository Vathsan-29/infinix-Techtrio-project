"""The single eligibility + matching engine.

Used by Module 8 (eligibility verification), Module 9 (matching) and
Module 11 (application submission) so every part of the platform applies
exactly the same rules.
"""
from datetime import date

# profile fields needed to evaluate scholarships: (label, section, key)
PROFILE_FIELDS = (
    ("date of birth", "personal", "dob"),
    ("gender", "personal", "gender"),
    ("category", "personal", "category"),
    ("state", "personal", "state"),
    ("family income", "personal", "family_income"),
    ("education level", "academic", "education_level"),
    ("academic percentage", "academic", "percentage"),
)


def csv_list(v):
    return [x.strip().lower() for x in v.split(",") if x.strip()] if v else []


def calc_age(dob, today=None):
    if not dob:
        return None
    try:
        b = date.fromisoformat(dob)
    except ValueError:
        return None
    t = today or date.today()
    return t.year - b.year - ((t.month, t.day) < (b.month, b.day))


def load_profile(db, uid):
    p = db.execute("SELECT * FROM personal_info WHERE user_id=?", (uid,)).fetchone()
    a = db.execute("SELECT * FROM academic_info WHERE user_id=?", (uid,)).fetchone()
    return (dict(p) if p else {}), (dict(a) if a else {})


def profile_missing(personal, academic):
    """Labels of profile fields that are still empty."""
    src = {"personal": personal or {}, "academic": academic or {}}
    return [label for label, sec, key in PROFILE_FIELDS if src[sec].get(key) in (None, "")]


def profile_completeness(personal, academic):
    """Return completeness summary across required matching fields and optional details."""
    missing = profile_missing(personal, academic)
    total = len(PROFILE_FIELDS)
    filled = total - len(missing)
    optional = (
        ("full name", (personal or {}).get("full_name")),
        ("phone", (personal or {}).get("phone")),
        ("institution", (academic or {}).get("institution")),
        ("course", (academic or {}).get("course")),
    )
    bonus_missing = [lbl for lbl, v in optional if v in (None, "")]
    return {
        "filled": filled,
        "total": total,
        "percent": round(filled / total * 100),
        "complete": not missing,
        "missing_fields": missing,
        "optional_missing": bonus_missing,
    }


def scholarship_open(s, today=None):
    """(is_open, reason) - a scholarship accepts applications only if active and not past deadline."""
    if not s["is_active"]:
        return False, "Scholarship is not currently active"
    if s["deadline"] and s["deadline"] < (today or date.today()).isoformat():
        return False, f"Deadline passed on {s['deadline']}"
    return True, None


def evaluate(personal, academic, criteria):
    """Check one student's profile against one criteria row.

    Returns a dict:
      eligible  - bool
      status    - 'eligible' | 'not_eligible' | 'incomplete_profile'
      reasons   - human readable explanation (passed rules if eligible, otherwise failures + missing info)
    A student is eligible only if every rule passes AND no needed profile data is missing.
    """
    if not criteria:
        return {"eligible": True, "status": "eligible",
                "reasons": ["No restrictions: open to all students"], "fixes": []}
    c = dict(criteria)
    personal, academic = personal or {}, academic or {}
    passed, failed, missing, fixes = [], [], [], []

    def need(label, value):
        if value in (None, ""):
            missing.append(f"Please provide {label} in your profile")
            fixes.append(f"Add your {label} in Profile to evaluate this requirement")
            return False
        return True

    if c.get("min_percentage") is not None and need("academic percentage", academic.get("percentage")):
        ok = academic["percentage"] >= c["min_percentage"]
        (passed if ok else failed).append(
            f"Percentage {academic['percentage']:g}% {'meets' if ok else 'is below'} minimum {c['min_percentage']:g}%")
        if not ok:
            diff = c["min_percentage"] - academic["percentage"]
            fixes.append(f"Need {diff:g}% higher marks (current: {academic['percentage']:g}%, required: {c['min_percentage']:g}%)")

    if c.get("max_family_income") is not None and need("family income", personal.get("family_income")):
        ok = personal["family_income"] <= c["max_family_income"]
        (passed if ok else failed).append(
            f"Family income {personal['family_income']:.0f} {'is within' if ok else 'exceeds'} limit {c['max_family_income']:.0f}")
        if not ok:
            excess = personal["family_income"] - c["max_family_income"]
            fixes.append(f"Family income exceeds ceiling by ₹{excess:,.0f} (limit: ₹{c['max_family_income']:,.0f})")

    lo, hi = c.get("min_age"), c.get("max_age")
    if lo is not None or hi is not None:
        age = calc_age(personal.get("dob"))
        if need("a valid date of birth", age):
            ok = (lo is None or age >= lo) and (hi is None or age <= hi)
            (passed if ok else failed).append(
                f"Age {age} {'is within' if ok else 'is outside'} allowed range "
                f"{lo if lo is not None else '-'} to {hi if hi is not None else '-'}")
            if not ok:
                fixes.append(f"Requires age {lo if lo is not None else 'any'}–{hi if hi is not None else 'any'} (yours: {age})")

    for field, label, src in (("allowed_categories", "category", personal.get("category")),
                              ("allowed_genders", "gender", personal.get("gender")),
                              ("allowed_levels", "education level", academic.get("education_level")),
                              ("allowed_states", "state", personal.get("state"))):
        allowed = csv_list(c.get(field))
        if allowed and need(label, src):
            ok = src.strip().lower() in allowed
            (passed if ok else failed).append(
                f"{label.capitalize()} '{src}' {'is' if ok else 'is not'} in allowed list ({', '.join(allowed)})")
            if not ok:
                fixes.append(f"Open only to {label}: {c.get(field)} (yours: {src})")

    if c.get("requires_disability"):
        ok = bool(personal.get("has_disability"))
        (passed if ok else failed).append(
            "Disability requirement met" if ok else "Scholarship is only for students with disability")
        if not ok:
            fixes.append("Restricted to students with a registered disability")

    if failed:
        return {"eligible": False, "status": "not_eligible", "reasons": failed + missing, "fixes": fixes}
    if missing:
        return {"eligible": False, "status": "incomplete_profile", "reasons": missing, "fixes": fixes}
    return {"eligible": True, "status": "eligible", "reasons": passed or ["All criteria met"], "fixes": []}


def match_score(personal, academic, criteria):
    """0-100 score used to rank eligible scholarships (higher = better fit).

      40 pts  academic margin over the minimum (capped at +30 points);
              if there is no minimum, percentage/100 * 40
      30 pts  income headroom below the ceiling (15 if there is no ceiling)
      30 pts  how targeted the scholarship is: share of the 5 targeted rules
              (category, gender, level, state, disability) the scholarship sets
    """
    c = dict(criteria) if criteria else {}
    pct = (academic or {}).get("percentage") or 0
    min_pct = c.get("min_percentage")
    if min_pct is not None:
        academic_pts = min(max(pct - min_pct, 0.0), 30.0) / 30.0 * 40
    else:
        academic_pts = max(0.0, min(pct, 100.0)) / 100.0 * 40

    ceiling = c.get("max_family_income")
    if ceiling:
        income = (personal or {}).get("family_income") or 0
        income_pts = max(0.0, 1 - income / ceiling) * 30
    else:
        income_pts = 15

    targeted = sum(1 for f in ("allowed_categories", "allowed_genders",
                               "allowed_levels", "allowed_states") if csv_list(c.get(f)))
    targeted += 1 if c.get("requires_disability") else 0
    return round(academic_pts + income_pts + 30 * targeted / 5, 1)


def check_scholarship(s, criteria, personal, academic):
    """Full verdict for one scholarship: rules + whether it is open for applications."""
    ev = evaluate(personal, academic, criteria)
    is_open, why = scholarship_open(s)
    ev["open"] = is_open
    ev["can_apply"] = ev["eligible"] and is_open
    if not is_open:
        ev["reasons"] = [why] + ev["reasons"]
    ev["score"] = match_score(personal, academic, criteria) if ev["eligible"] else 0
    return ev


def _criteria_map(db):
    return {r["scholarship_id"]: r for r in db.execute("SELECT * FROM eligibility_criteria")}


def _application_map(db, uid):
    return {r["scholarship_id"]: r for r in db.execute(
        "SELECT id, scholarship_id, status, reapply_count FROM applications WHERE user_id=?", (uid,))}


def match_all(db, uid):
    """Every currently open scholarship evaluated for this student.
    Eligible first, then by score (best first), then by nearest deadline."""
    personal, academic = load_profile(db, uid)
    criteria = _criteria_map(db)
    applied = _application_map(db, uid)
    today = date.today().isoformat()
    rows = db.execute(
        "SELECT * FROM scholarships WHERE is_active=1 AND (deadline IS NULL OR deadline>=?)",
        (today,)).fetchall()
    out = []
    for s in rows:
        ev = check_scholarship(s, criteria.get(s["id"]), personal, academic)
        app = applied.get(s["id"])
        out.append({
            "scholarship_id": s["id"], "name": s["name"], "provider": s["provider"],
            "amount": s["amount"], "deadline": s["deadline"],
            "eligible": ev["eligible"], "status": ev["status"],
            "score": ev["score"], "reasons": ev["reasons"], "fixes": ev["fixes"],
            "application_id": app["id"] if app else None,
            "application_status": app["status"] if app else None,
            "can_reapply": bool(app and app["status"] == "Withdrawn" and (app["reapply_count"] or 0) < 1),
        })
    out.sort(key=lambda r: (not r["eligible"], -r["score"], r["deadline"] or "9999-12-31"))
    return out


def recommend(db, uid):
    """Recommendations = eligible scholarships ranked by match score.
    Scholarships blocked only by missing profile data are listed separately so
    the student knows what to complete."""
    personal, academic = load_profile(db, uid)
    results = match_all(db, uid)
    comp = profile_completeness(personal, academic)
    return {
        "profile_complete": comp["complete"],
        "completeness": comp,
        "missing_profile_fields": comp["missing_fields"],
        "recommendations": [r for r in results if r["eligible"]],
        "needs_profile_info": [r for r in results if r["status"] == "incomplete_profile"],
        "total_open_scholarships": len(results),
    }


def simulate_what_if(db, uid, overrides):
    """Simulate eligibility changes if the student modifies marks, income, category, etc."""
    personal, academic = load_profile(db, uid)
    sim_p, sim_a = dict(personal), dict(academic)
    for key in ("gender", "category", "state", "dob"):
        if key in overrides and overrides[key] not in (None, ""):
            sim_p[key] = str(overrides[key]).strip()
    if "family_income" in overrides and overrides["family_income"] not in (None, ""):
        sim_p["family_income"] = float(overrides["family_income"])
    if "has_disability" in overrides and overrides["has_disability"] is not None:
        sim_p["has_disability"] = 1 if overrides["has_disability"] else 0
    if "age" in overrides and overrides["age"] not in (None, ""):
        age_val = int(overrides["age"])
        t = date.today()
        try:
            sim_p["dob"] = date(t.year - age_val, t.month, t.day).isoformat()
        except ValueError:
            sim_p["dob"] = date(t.year - age_val, t.month, 28).isoformat()
    if "education_level" in overrides and overrides["education_level"] not in (None, ""):
        sim_a["education_level"] = str(overrides["education_level"]).strip()
    if "percentage" in overrides and overrides["percentage"] not in (None, ""):
        sim_a["percentage"] = float(overrides["percentage"])

    criteria = _criteria_map(db)
    today = date.today().isoformat()
    rows = db.execute(
        "SELECT * FROM scholarships WHERE is_active=1 AND (deadline IS NULL OR deadline>=?)",
        (today,)).fetchall()
    all_results, unlocked, lost = [], [], []
    cur_ok = sim_ok = 0
    for s in rows:
        c = criteria.get(s["id"])
        before = check_scholarship(s, c, personal, academic)
        after = check_scholarship(s, c, sim_p, sim_a)
        if before["eligible"]:
            cur_ok += 1
        if after["eligible"]:
            sim_ok += 1
        delta = "unchanged"
        if not before["eligible"] and after["eligible"]:
            delta = "unlocked"
        elif before["eligible"] and not after["eligible"]:
            delta = "lost"
        item = {
            "scholarship_id": s["id"], "name": s["name"], "provider": s["provider"],
            "amount": s["amount"], "deadline": s["deadline"],
            "before_eligible": before["eligible"], "after_eligible": after["eligible"],
            "after_status": after["status"], "after_score": after["score"],
            "after_reasons": after["reasons"], "fixes": after["fixes"], "delta": delta,
        }
        all_results.append(item)
        if delta == "unlocked":
            unlocked.append(item)
        elif delta == "lost":
            lost.append(item)
    all_results.sort(key=lambda r: (r["delta"] != "unlocked", not r["after_eligible"], -r["after_score"]))
    return {
        "current_eligible_count": cur_ok,
        "simulated_eligible_count": sim_ok,
        "newly_unlocked": unlocked,
        "lost_eligibility": lost,
        "results": all_results,
    }
