"use strict";
/* Fund MyFuture - single-page frontend for the Flask scholarship API (no build step). */
const CATEGORIES = ["General", "OBC", "SC", "ST", "EWS", "Minority"];
const GENDERS = ["Male", "Female", "Other"];
const LEVELS = ["School", "Undergraduate", "Postgraduate", "Diploma", "PhD"];
const DOCS = [
  "marksheet", "income_certificate", "caste_certificate", "id_proof",
  "bonafide_certificate", "disability_certificate", "photo", "other",
];
const STATUSES = ["Submitted", "Under Review", "Approved", "Rejected", "Withdrawn"];
const DOC_STATUSES = ["All", "Pending", "Verified", "Rejected"];

const I18N = {
  ta: {
    "Recommended": "பரிந்துரைகள்",
    "Scholarships": "உதவித்தொகைகள்",
    "What-If": "என்ன-என்றால்",
    "My Applications": "என் விண்ணப்பங்கள்",
    "Documents": "ஆவணங்கள்",
    "Profile": "சுயவிவரம்",
    "Dashboard": "டாஷ்போர்டு",
    "Verify Documents": "ஆவண சரிபார்ப்பு",
    "Applications": "விண்ணப்பங்கள்",
    "Students": "மாணவர்கள்",
    "Admins": "நிர்வாகிகள்",
    "Logs": "பதிவுகள்",
    "Log out": "வெளியேறு",
    "Sign in": "உள்நுழைக",
    "Register": "பதிவு செய்க",
    "Forgot password": "கடவுச்சொல் மறந்ததா",
    "Change password": "கடவுச்சொல் மாற்று",
    "Notifications": "அறிவிப்புகள்",
    "Recommended for you": "உங்களுக்கு பரிந்துரைக்கப்பட்டவை",
    "Browse scholarships": "உதவித்தொகைகளைத் தேடுங்கள்",
    "My profile": "என் சுயவிவரம்",
    "My documents": "என் ஆவணங்கள்",
    "My applications": "என் விண்ணப்பங்கள்",
    "What-If Eligibility Checker": "தகுதி சரிபார்ப்பு சிமுலேட்டர்",
    "Closing soon — apply before deadline": "விரைவில் முடியும் — கடைசி தேதிக்குள் விண்ணப்பிக்கவும்",
    "Profile completeness": "சுயவிவர முழுமை",
    "Admin dashboard": "நிர்வாக டாஷ்போர்டு",
    "Export CSV": "CSV பதிவிறக்கம்",
    "Edit": "திருத்து",
    "Cancel": "ரத்து செய்",
    "Save": "சேமி",
    "Search": "தேடு",
    "Reset": "மீட்டமை",
    "Preview": "முன்னோட்டம்",
    "Download": "பதிவிறக்கம்",
    "Delete": "நீக்கு",
    "Verify": "சரிபார்",
    "Reject": "நிராகரி",
    "Re-open": "மீண்டும் திற",
    "Approve": "அனுமதி",
    "Open": "திற",
    "Track": "கண்காணி",
    "Close": "மூடு",
    "Submitted": "சமர்ப்பிக்கப்பட்டது",
    "Under Review": "ஆய்வில்",
    "Approved": "அங்கீகரிக்கப்பட்டது",
    "Rejected": "நிராகரிக்கப்பட்டது",
    "Withdrawn": "திரும்பப் பெறப்பட்டது",
    "Pending": "நிலுவையில்",
    "Verified": "சரிபார்க்கப்பட்டது",
  },
};

let lang = localStorage.getItem("sm_lang") || "en";
const t = key => (lang === "ta" && I18N.ta[key]) ? I18N.ta[key] : key;

const $ = s => document.querySelector(s);
let user = null;
let bookmarkSet = new Set();
let unreadNotifs = 0;

const schState = { q: "", sort: "score", eligibleOnly: false, savedOnly: false, closingSoon: false, minAmount: "" };
const adminAppState = { status: "Submitted", q: "", scholarship_id: "", sort: "score" };
const adminDocState = { status: "All", doc_type: "", q: "", sort: "priority" };
const adminSchState = { q: "", active: "all", sort: "newest" };
const adminStuState = { q: "", sort: "newest" };
const adminLogState = { q: "", action: "", role: "" };

/* ---------- helpers ---------- */
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const money = n => n == null ? "-" : "₹" + Number(n).toLocaleString("en-IN", { maximumFractionDigits: 0 });
const label = s => String(s || "").replace(/_/g, " ").replace(/^./, c => c.toUpperCase()).replace(/\bId\b/g, "ID");
const date = s => s ? new Date(s).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "-";
const datetime = s => s ? new Date(s).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "-";
const badge = (s, cls) => `<span class="badge b-${esc(String(cls || s).replace(/ /g, "_"))}">${esc(t(label(s)))}</span>`;
const opts = (list, sel, blank) => (blank ? `<option value="">${esc(blank)}</option>` : "") + list.map(o => `<option value="${esc(o)}" ${o === sel ? "selected" : ""}>${esc(o)}</option>`).join("");

function toast(msg, err) {
  const el = $("#toast");
  el.textContent = msg;
  el.className = "show" + (err ? " err" : "");
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { el.className = ""; }, 3400);
}

async function api(method, url, body, form) {
  const o = { method, credentials: "same-origin", headers: {} };
  if (form) o.body = form;
  else if (body !== undefined) {
    o.headers["Content-Type"] = "application/json";
    o.body = JSON.stringify(body);
  }
  let r;
  try {
    r = await fetch(url, o);
  } catch (e) {
    const x = new Error("Cannot reach the server. Is the Flask backend running?");
    x.status = 0;
    throw x;
  }
  let d = {};
  try {
    d = await r.json();
  } catch (e) {
    d = { error: r.ok ? "" : "Server returned " + r.status + " " + (r.statusText || "") + " for " + method + " " + url };
  }
  if (r.status === 401 && user && !url.includes("/change-password")) {
    user = null;
    location.hash = "#/login";
  }
  if (!r.ok) {
    const e = new Error(d.error || "Request failed");
    e.data = d;
    e.status = r.status;
    throw e;
  }
  return d;
}

const get = u => api("GET", u);
const post = (u, b) => api("POST", u, b || {});
const put = (u, b) => api("PUT", u, b);
const del = u => api("DELETE", u);

async function act(fn, okMsg) {
  try {
    const r = await fn();
    if (okMsg) toast(okMsg);
    return r;
  } catch (e) {
    toast(e.message + (e.data && e.data.blockers ? ": " + e.data.blockers.join("; ") : ""), true);
    return null;
  }
}

const view = html => { $("#app").innerHTML = html; };
function openModal(html, wide = false) {
  $("#modal-root").innerHTML = `<div class="overlay" data-act="closemodal"><div class="modal${wide ? " wide" : ""}" onclick="event.stopPropagation()">${html}</div></div>`;
}
const closeModal = () => { $("#modal-root").innerHTML = ""; };
const reasons = r => r && r.length ? `<ul class="reasons">${r.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : "";
const fixBox = fixes => fixes && fixes.length
  ? `<div class="fix-box"><b>What to fix:</b><ul class="reasons">${fixes.map(x => `<li>${esc(x)}</li>`).join("")}</ul></div>`
  : "";
const field = (id, lbl, val, type = "text", extra = "") => `<div><label for="${id}">${lbl}</label><input id="${id}" type="${type}" value="${esc(val ?? "")}" ${extra}></div>`;
const val = id => { const e = document.getElementById(id); return e ? e.value.trim() : ""; };
const checks = (name, list, sel) => `<div class="chips">${list.map(o => `<label class="chk"><input type="checkbox" name="${name}" value="${esc(o)}" ${sel.includes(o) ? "checked" : ""}>${esc(label(o))}</label>`).join("")}</div>`;
const picked = name => [...document.querySelectorAll(`input[name="${name}"]:checked`)].map(e => e.value);

function bookmarkBtn(sid) {
  const saved = bookmarkSet.has(Number(sid));
  return `<button class="icon-btn ${saved ? "saved" : ""}" data-act="bookmark" data-id="${sid}" title="${saved ? "Remove bookmark" : "Save scholarship"}">${saved ? "★ Saved" : "☆ Save"}</button>`;
}

/* ---------- branding & sidebar layout ---------- */
const BRAND = "Fund MyFuture";
const TAGLINE = "From Financial Hurdles to Future Builders.";
const logoImg = () => `<span class="logo-box"><img src="/static/logo.jpeg" width="1536" height="1024" alt="Fund MyFuture – Official Logo"></span>`;

const ICON = {
  home: '<path d="M3 11l9-8 9 8M5 10v10h14V10"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  sim: '<path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/>',
  app: '<path d="M9 11l3 3 8-8M20 12v7a2 2 0 01-2 2H6a2 2 0 01-2-2V5a2 2 0 012-2h9"/>',
  doc: '<path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8zM14 3v5h5"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  check: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  users: '<path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  logs: '<path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h8M8 9h2"/>',
};
const ico = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[n] || ICON.list}</svg>`;
const initials = n => String(n || "?").trim().split(/\s+/).slice(0, 2).map(w => w[0]).join("").toUpperCase();

function shell(active, body) {
  const st = [
    ["#/home", t("Recommended"), "home"],
    ["#/scholarships", t("Scholarships"), "list"],
    ["#/what-if", t("What-If"), "sim"],
    ["#/applications", t("My Applications"), "app"],
    ["#/documents", t("Documents"), "doc"],
    ["#/profile", t("Profile"), "user"],
  ];
  const ad = [
    ["#/admin", t("Dashboard"), "chart"],
    ["#/admin/scholarships", t("Scholarships"), "list"],
    ["#/admin/documents", t("Verify Documents"), "check"],
    ["#/admin/applications", t("Applications"), "app"],
    ["#/admin/students", t("Students"), "users"],
    ["#/admin/admins", t("Admins"), "shield"],
    ["#/admin/logs", t("Logs"), "logs"],
  ];
  const links = (user.role === "admin" ? ad : st)
    .map(([h, lbl, ic]) => `<a href="${h}" class="${active === h ? "on" : ""}" ${active === h ? 'aria-current="page"' : ""}>${ico(ic)}${esc(lbl)}</a>`)
    .join("");
  const bell = user.role === "student"
    ? `<button class="side-tool-btn" data-act="notifications" title="${esc(t("Notifications"))}">🔔${unreadNotifs > 0 ? `<span class="bell-count">${unreadNotifs}</span>` : ""}</button>`
    : "";
  view(`<div class="layout"><aside class="side">
    <a class="brandlogo" href="#/" aria-label="${BRAND} home">${logoImg()}</a>
    <nav aria-label="Main">${links}</nav>
    <span class="sp"></span>
    <div class="side-tools">
      <button class="side-tool-btn" data-act="togglelang" title="Switch language">${lang === "ta" ? "EN" : "தமிழ்"}</button>
      ${bell}
      <button class="side-tool-btn" data-act="changepw" title="${esc(t("Change password"))}">🔑 Password</button>
    </div>
    <div class="me">
      <span class="av">${esc(initials(user.name))}</span>
      <div><b>${esc(user.name)}</b><small>${esc(user.role)}</small></div>
      <a href="#" data-act="logout">${esc(t("Log out"))}</a>
    </div>
  </aside><main>${body}<footer class="site-foot"><b>${BRAND}</b> &middot; ${TAGLINE} &copy; ${new Date().getFullYear()}</footer></main></div>`);
  window.scrollTo(0, 0);
}

async function refreshMeta() {
  if (!user) return;
  try {
    if (user.role === "student") {
      const [n, b] = await Promise.all([get("/api/notifications"), get("/api/bookmarks")]);
      unreadNotifs = n.unread_count || 0;
      bookmarkSet = new Set(b.map(x => Number(x.scholarship_id)));
    } else {
      unreadNotifs = 0;
      bookmarkSet = new Set();
    }
  } catch (e) {}
}

/* ---------- auth + forgot/change password ---------- */
function authPage(mode) {
  const reg = mode === "register";
  const forgot = mode === "forgot";
  let formHtml = "";
  if (forgot) {
    formHtml = `
      <form id="forgotReqForm">
        ${field("f_email", "Registered email", "", "email")}
        <div id="autherr" class="alert a-bad" style="display:none;margin-top:12px" role="alert"></div>
        <div id="demoCodeBox" class="alert a-info" style="display:none;margin-top:12px"></div>
        <button class="btn p" style="width:100%;margin-top:14px">Send 6-digit reset code</button>
      </form>
      <form id="forgotResetForm" style="display:none;margin-top:14px;border-top:1px solid var(--line);padding-top:12px">
        ${field("f_code", "6-digit reset code", "")}
        ${field("f_pw", "New password (min 8 characters)", "", "password")}
        ${field("f_pw2", "Confirm new password", "", "password")}
        <div id="reseterr" class="alert a-bad" style="display:none;margin-top:12px" role="alert"></div>
        <button class="btn ok" style="width:100%;margin-top:12px">Reset password</button>
      </form>`;
  } else {
    formHtml = `
      <form id="authform">
        ${reg ? field("a_name", "Full name", "") : ""}
        ${field("a_email", "Email", "", "email")}
        ${field("a_pw", "Password (min 8 characters)", "", "password")}
        ${reg ? field("a_pw2", "Confirm password", "", "password") : ""}
        <div id="autherr" class="alert a-bad" style="display:none;margin-top:12px" role="alert"></div>
        <button class="btn p" style="width:100%;margin-top:16px">${reg ? "Create account" : esc(t("Sign in"))}</button>
      </form>`;
  }

  view(`<div class="auth-wrap">
    <section class="auth-art">
      <svg class="doodles" viewBox="0 0 800 900" preserveAspectRatio="xMidYMid slice" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <g transform="translate(560 60) scale(1.6)"><path d="M40 8L4 24l36 16 36-16z"/><path d="M18 31v16c0 5 10 9 22 9s22-4 22-9V31"/><path d="M76 24v22"/></g>
        <g transform="translate(40 660) scale(1.5)"><path d="M6 14c14-6 28-6 40 2 12-8 26-8 40-2v52c-14-6-28-6-40 2-12-8-26-8-40-2z"/><path d="M46 16v52"/></g>
        <g transform="translate(600 480) scale(1.4)"><path d="M30 6a22 22 0 0 0-12 40v10h24V46A22 22 0 0 0 30 6z"/><path d="M20 64h20M23 72h14"/></g>
        <g transform="translate(60 70) rotate(-35 40 40) scale(1.3)"><path d="M10 54L50 14l12 12-40 40-16 4z"/><path d="M44 20l12 12"/></g>
        <g transform="translate(520 720) scale(1.3)"><ellipse cx="50" cy="50" rx="46" ry="16"/><ellipse cx="50" cy="50" rx="46" ry="16" transform="rotate(60 50 50)"/><ellipse cx="50" cy="50" rx="46" ry="16" transform="rotate(120 50 50)"/><circle cx="50" cy="50" r="4"/></g>
        <g transform="translate(270 770) scale(1.2)"><circle cx="40" cy="40" r="36"/><circle cx="40" cy="40" r="28"/><path d="M28 28h24M28 36h24M28 28h10a8 8 0 010 16H28l18 16"/></g>
        <g transform="translate(300 40)"><path d="M10 40h56M10 22h56M10 58h56M22 10v56M44 10v56" stroke-dasharray="2 8"/></g>
        <text x="610" y="330" font-size="34" fill="currentColor" stroke="none" font-family="Outfit,sans-serif">E = mc²</text>
        <text x="90" y="440" font-size="42" fill="currentColor" stroke="none" font-family="Outfit,sans-serif">∑ π √x</text>
        <text x="300" y="880" font-size="28" fill="currentColor" stroke="none" font-family="Outfit,sans-serif">A+  ✓  2027</text>
      </svg>
      <div class="logo-card">${logoImg()}</div>
      <div class="glass">
        <h1>From Financial Hurdles<span>to Future Builders.</span></h1>
        <p>Build your profile once. ${BRAND} matches you with scholarships you qualify for, lists the documents to upload, and tracks every application until the decision.</p>
        <div class="pills"><span>Eligibility check</span><span>What-If simulator</span><span>Application tracking</span></div>
      </div>
      <p class="tag">${BRAND} &middot; Scholarship eligibility and application management</p>
    </section>
    <section class="auth-form">
      <div class="auth card">
        <div class="spread">
          <h2>${forgot ? esc(t("Forgot password")) : reg ? "Create your account" : "Welcome back"}</h2>
          <button class="btn sm" data-act="togglelang">${lang === "ta" ? "English" : "தமிழ்"}</button>
        </div>
        <p class="sub">${forgot ? "Reset your password using a 6-digit recovery code." : reg ? "Start matching with scholarships in minutes." : "Sign in to see your matches and applications."}</p>
        <div class="tabs">
          <a href="#/login" class="${!reg && !forgot ? "on" : ""}">${esc(t("Sign in"))}</a>
          <a href="#/register" class="${reg ? "on" : ""}">${esc(t("Register"))}</a>
          <a href="#/forgot" class="${forgot ? "on" : ""}">${esc(t("Forgot password"))}</a>
        </div>
        ${formHtml}
      </div>
      <p class="auth-foot"><b>${BRAND}</b> &middot; ${TAGLINE}</p>
    </section>
  </div>`);

  if (forgot) {
    $("#forgotReqForm").onsubmit = async e => {
      e.preventDefault();
      const box = $("#autherr"); box.style.display = "none";
      const demo = $("#demoCodeBox"); demo.style.display = "none";
      try {
        const res = await post("/api/forgot-password/request", { email: val("f_email") });
        toast(res.message);
        if (res.demo_reset_code) {
          demo.innerHTML = `<b>Local Inbox Preview:</b> Your reset code is <b>${esc(res.demo_reset_code)}</b> (expires in 15 min).`;
          demo.style.display = "block";
        }
        $("#forgotResetForm").style.display = "block";
      } catch (err) {
        box.textContent = err.message;
        box.style.display = "block";
      }
    };
    $("#forgotResetForm").onsubmit = async e => {
      e.preventDefault();
      const box = $("#reseterr"); box.style.display = "none";
      try {
        if ($("#f_pw").value !== $("#f_pw2").value) throw new Error("Passwords do not match");
        await post("/api/forgot-password/reset", {
          email: val("f_email"), code: val("f_code"), new_password: $("#f_pw").value,
        });
        toast("Password reset successful! Sign in with your new password.");
        location.hash = "#/login";
      } catch (err) {
        box.textContent = err.message;
        box.style.display = "block";
      }
    };
    return;
  }

  $("#authform").onsubmit = async e => {
    e.preventDefault();
    const box = $("#autherr"); box.style.display = "none";
    try {
      if (reg) {
        if ($("#a_pw").value !== $("#a_pw2").value) throw new Error("Passwords do not match");
        await post("/api/register", { name: val("a_name"), email: val("a_email"), password: $("#a_pw").value });
      }
      await post("/api/login", { email: val("a_email"), password: $("#a_pw").value });
      await loadUser();
      await refreshMeta();
      location.hash = user.role === "admin" ? "#/admin" : (reg ? "#/profile" : "#/home");
    } catch (err) {
      box.textContent = err.message;
      box.style.display = "block";
    }
  };
}

function openChangePasswordModal() {
  openModal(`<div class="spread"><h2>🔑 ${esc(t("Change password"))}</h2><button class="btn sm" data-act="closemodal">${esc(t("Close"))}</button></div>
    <form id="cpForm">
      ${field("cp_cur", "Current password", "", "password")}
      ${field("cp_new", "New password (min 8 characters)", "", "password")}
      ${field("cp_cnf", "Confirm new password", "", "password")}
      <div id="cp_err" class="alert a-bad" style="display:none;margin-top:10px"></div>
      <div class="row" style="margin-top:14px">
        <button class="btn p">Update password</button>
        <button type="button" class="btn" data-act="closemodal">${esc(t("Cancel"))}</button>
      </div>
    </form>`);
  $("#cpForm").onsubmit = async e => {
    e.preventDefault();
    const box = $("#cp_err"); box.style.display = "none";
    try {
      await post("/api/change-password", {
        current_password: $("#cp_cur").value,
        new_password: $("#cp_new").value,
        confirm_password: $("#cp_cnf").value,
      });
      closeModal();
      toast("Password updated successfully");
    } catch (err) {
      box.textContent = err.message;
      box.style.display = "block";
    }
  };
}

async function openNotificationsModal() {
  const data = await get("/api/notifications");
  unreadNotifs = data.unread_count || 0;
  const list = data.notifications || [];
  openModal(`<div class="spread"><h2>🔔 ${esc(t("Notifications"))}</h2>
    <div class="row">${unreadNotifs ? `<button class="btn sm" data-act="readallnotif">Mark all read</button>` : ""}
    <button class="btn sm" data-act="closemodal">${esc(t("Close"))}</button></div></div>
    <div style="margin-top:10px">${list.length ? list.map(n => `
      <div class="notif-item ${n.is_read ? "" : "unread"}" data-act="opennotif" data-id="${n.id}" data-link="${esc(n.link || "")}">
        <div class="spread"><b>${esc(n.title)}</b><span class="muted">${datetime(n.created_at)}</span></div>
        <div class="muted" style="margin-top:3px">${esc(n.message)}</div>
      </div>`).join("") : '<div class="empty">No notifications yet.</div>'}</div>`);
}

async function loadUser() {
  try { user = await get("/api/me"); } catch (e) { user = null; }
}

/* ---------- student: recommendations / home ---------- */
async function pageHome(sort = "match") {
  await refreshMeta();
  const [rec, sum, docs, allMatches] = await Promise.all([
    get("/api/matching/recommendations"),
    get("/api/applications/summary"),
    get("/api/recommendations"),
    get("/api/matching/all"),
  ]);
  const by = sum.by_status || {};
  const list = [...docs].sort((a, b) =>
    sort === "amount" ? (b.amount || 0) - (a.amount || 0)
      : sort === "deadline" ? (a.days_left ?? 9e9) - (b.days_left ?? 9e9)
        : b.match_score - a.match_score
  );
  const total = docs.reduce((acc, d) => acc + (+d.amount || 0), 0);
  const comp = rec.completeness || { percent: rec.profile_complete ? 100 : 0, filled: 0, total: 7, missing_fields: rec.missing_profile_fields || [] };

  const closingSoon = allMatches.filter(m => {
    if (!m.deadline) return false;
    if (m.application_status && m.application_status !== "Withdrawn") return false;
    const dl = Math.ceil((new Date(m.deadline) - new Date(new Date().toDateString())) / 86400000);
    m._days_left = dl;
    return dl >= 0 && dl <= 14;
  }).sort((a, b) => a._days_left - b._days_left);

  const deadlineStrip = closingSoon.length ? `
    <div class="deadline-strip">
      <div class="spread"><b>⏰ ${esc(t("Closing soon — apply before deadline"))}</b><span class="muted">${closingSoon.length} scholarship${closingSoon.length === 1 ? "" : "s"}</span></div>
      <div class="deadline-list">${closingSoon.map(c => `
        <div class="deadline-pill">
          <div class="spread"><b>${esc(c.name)}</b><span class="badge b-bad">${c._days_left === 0 ? "Today!" : `${c._days_left}d left`}</span></div>
          <div class="muted">${money(c.amount)} · ${date(c.deadline)}</div>
          <div class="row" style="margin-top:4px">
            ${c.eligible ? badge("Eligible", "ok") : badge("Check fixes", "warn")}
            <a class="btn sm p" href="#/scholarship/${c.scholarship_id}">View</a>
          </div>
        </div>`).join("")}
      </div>
    </div>` : "";

  const cards = list.map(s => {
    const dc = s.days_left != null && s.days_left < 0 ? "late" : s.closing_soon ? "soon" : "";
    return `<article class="card sch ${s.closing_soon ? "soon" : ""}">
      <div class="sch-top">
        <div class="amt">${money(s.amount)}<small>per award</small></div>
        <div class="row">${bookmarkBtn(s.scholarship_id)}<div class="ring" style="--p:${+s.match_score || 0}" role="img" aria-label="${s.match_score}% match"><b>${s.match_score}%</b></div></div>
      </div>
      <h3>${esc(s.name)}</h3>
      <div class="muted">${esc(s.provider || "")}</div>
      <div class="dl ${dc}"><i></i>Closes ${date(s.deadline)}${s.days_left != null ? ` &middot; <b>${s.days_left} days left</b>` : ""}</div>
      <div class="chips" style="margin-top:6px">${(s.required_docs || []).map(d => `<span class="chip">${esc(label(d))}</span>`).join("") || '<span class="muted">No documents required</span>'}</div>
      <div class="foot"><span class="muted">${(s.required_docs || []).length} document${(s.required_docs || []).length === 1 ? "" : "s"} needed</span><a class="btn p sm" href="#/scholarship/${s.scholarship_id}">View and apply</a></div>
    </article>`;
  }).join("");

  const savedList = allMatches.filter(m => bookmarkSet.has(m.scholarship_id));
  const savedSection = savedList.length ? `<div class="card" style="margin-top:18px">
    <div class="spread"><h2>★ Saved scholarships (${savedList.length})</h2><a href="#/scholarships" class="muted">Manage in Browse</a></div>
    <div class="grid g2">${savedList.map(s => `<div style="border:1px solid var(--line);border-radius:12px;padding:10px 12px">
      <div class="spread"><b><a href="#/scholarship/${s.scholarship_id}">${esc(s.name)}</a></b>${bookmarkBtn(s.scholarship_id)}</div>
      <div class="muted">${money(s.amount)} · Deadline ${date(s.deadline)} · ${s.application_status ? badge(s.application_status) : badge(s.status, s.status)}</div>
    </div>`).join("")}</div></div>` : "";

  const need = rec.needs_profile_info.length ? `<div class="card" style="margin-top:18px"><h2>Complete your profile to unlock ${rec.needs_profile_info.length} more</h2>
   ${rec.needs_profile_info.map(n => `<div style="margin:8px 0;padding-bottom:8px;border-bottom:1px solid var(--line)"><b><a href="#/scholarship/${n.scholarship_id}">${esc(n.name)}</a></b>${fixBox(n.fixes)}</div>`).join("")}</div>` : "";

  const tab = (k, lbl) => `<a class="${sort === k ? "on" : ""}" data-act="sortrec" data-id="${k}">${lbl}</a>`;
  shell("#/home", `<div class="hero">
    <div>
      <h1>Hello, ${esc(user.name.split(" ")[0])}</h1>
      <p>${docs.length} of ${rec.total_open_scholarships} open scholarship${rec.total_open_scholarships === 1 ? "" : "s"} match your profile. Start with the highest match.</p>
      <div style="margin-top:12px"><a class="btn sm" style="background:rgba(255,255,255,.16);color:#fff;border-color:rgba(255,255,255,.3)" href="#/what-if">🔮 Try What-If Simulator</a></div>
    </div>
    <div class="big">${money(total)}<small>available across your matches</small></div>
  </div>
  <div class="card">
    <div class="spread">
      <div><b>${esc(t("Profile completeness"))}: ${comp.percent}%</b> <span class="muted">(${comp.filled}/${comp.total} core matching fields)</span></div>
      <a class="btn sm ${comp.percent < 100 ? "p" : ""}" href="#/profile">${comp.percent < 100 ? "Complete profile" : "View profile"}</a>
    </div>
    <div class="bar ${comp.percent === 100 ? "ok" : "warn"}" style="margin:8px 0"><i style="width:${comp.percent}%"></i></div>
    ${comp.missing_fields.length ? `<div class="muted">Missing: <b>${comp.missing_fields.map(esc).join(", ")}</b></div>` : `<div class="muted">All core matching fields are filled.</div>`}
  </div>
  ${deadlineStrip}
  <div class="grid g4">${[
    ["Total", sum.total, ""],
    ["In progress", (by["Submitted"] || 0) + (by["Under Review"] || 0), "s-warn"],
    ["Approved", by["Approved"] || 0, "s-ok"],
    ["Rejected", by["Rejected"] || 0, "s-bad"],
  ].map(([k, v, c]) => `<div class="card stat ${c}"><b>${v}</b><span>${k} applications</span></div>`).join("")}</div>
  <div class="sec"><h2>${esc(t("Recommended for you"))}</h2><div class="seg" role="tablist" aria-label="Sort">${tab("match", "Best match")}${tab("amount", "Highest amount")}${tab("deadline", "Closing soon")}</div></div>
  ${docs.length ? `<div class="grid gc">${cards}</div>` : `<div class="card empty">No new matches right now. Update your marks, income and category in <a href="#/profile">your profile</a> or try the <a href="#/what-if">What-If Simulator</a>.</div>`}
  ${savedSection}
  ${need}`);
}

/* ---------- student: browse + detail ---------- */
async function pageScholarships() {
  await refreshMeta();
  const [list, all] = await Promise.all([get("/api/scholarships"), get("/api/matching/all")]);
  const m = {};
  all.forEach(a => { m[a.scholarship_id] = a; });
  const nowDate = new Date(new Date().toDateString());

  let items = list.map(s => {
    const a = m[s.id] || {};
    const dl = s.deadline ? Math.ceil((new Date(s.deadline) - nowDate) / 86400000) : null;
    return { ...s, match: a, days_left: dl };
  });

  if (schState.q) {
    const ql = schState.q.toLowerCase();
    items = items.filter(s =>
      (s.name || "").toLowerCase().includes(ql) ||
      (s.provider || "").toLowerCase().includes(ql) ||
      (s.description || "").toLowerCase().includes(ql)
    );
  }
  if (schState.eligibleOnly) items = items.filter(s => s.match.eligible);
  if (schState.savedOnly) items = items.filter(s => bookmarkSet.has(s.id));
  if (schState.closingSoon) items = items.filter(s => s.days_left !== null && s.days_left <= 14);
  if (schState.minAmount !== "") {
    const minA = Number(schState.minAmount);
    if (!Number.isNaN(minA)) items = items.filter(s => (s.amount || 0) >= minA);
  }

  items.sort((a, b) => {
    if (schState.sort === "amount_desc") return (b.amount || 0) - (a.amount || 0);
    if (schState.sort === "amount_asc") return (a.amount || 0) - (b.amount || 0);
    if (schState.sort === "deadline") return (a.deadline || "9999-12-31").localeCompare(b.deadline || "9999-12-31");
    if (schState.sort === "name") return (a.name || "").localeCompare(b.name || "");
    if (Boolean(b.match.eligible) !== Boolean(a.match.eligible)) return b.match.eligible ? 1 : -1;
    if ((b.match.score || 0) !== (a.match.score || 0)) return (b.match.score || 0) - (a.match.score || 0);
    return (a.deadline || "9999-12-31").localeCompare(b.deadline || "9999-12-31");
  });

  const rows = items.map(s => {
    const a = s.match;
    const fixes = !a.eligible && a.fixes && a.fixes.length
      ? `<div class="muted" style="margin-top:4px;font-size:.82rem">💡 ${esc(a.fixes[0])}${a.fixes.length > 1 ? ` (+${a.fixes.length - 1} more)` : ""}</div>`
      : "";
    return `<tr>
      <td><a href="#/scholarship/${s.id}"><b>${esc(s.name)}</b></a><div class="muted">${esc(s.provider || "")}</div>${fixes}</td>
      <td><b>${money(s.amount)}</b></td>
      <td>${date(s.deadline)}${s.days_left !== null && s.days_left <= 14 ? `<div>${badge(`${s.days_left}d left`, "warn")}</div>` : ""}</td>
      <td>${a.application_status ? badge(a.application_status) : badge(a.status || "unknown", a.status)}${a.eligible && !a.application_status ? ` <span class="score">${a.score}%</span>` : ""}
      ${a.can_reapply ? ` <span class="badge b-info">1 re-apply left</span>` : ""}</td>
      <td class="right" style="white-space:nowrap">${bookmarkBtn(s.id)} <a class="btn sm p" href="#/scholarship/${s.id}">View</a></td>
    </tr>`;
  }).join("");

  shell("#/scholarships", `<div class="spread"><h1>${esc(t("Browse scholarships"))}</h1><a class="btn sm" href="#/what-if">🔮 What-If Simulator</a></div>
  <div class="card">
    <form id="sform" class="filter-bar">
      <input id="q" class="grow" placeholder="Search by name, provider or description" value="${esc(schState.q)}">
      <input id="s_minamt" type="number" min="0" placeholder="Min ₹ amount" value="${esc(schState.minAmount)}" style="width:135px">
      <select id="s_sort" style="width:180px">
        <option value="score" ${schState.sort === "score" ? "selected" : ""}>Sort: Best match</option>
        <option value="amount_desc" ${schState.sort === "amount_desc" ? "selected" : ""}>Sort: Amount high → low</option>
        <option value="amount_asc" ${schState.sort === "amount_asc" ? "selected" : ""}>Sort: Amount low → high</option>
        <option value="deadline" ${schState.sort === "deadline" ? "selected" : ""}>Sort: Nearest deadline</option>
        <option value="name" ${schState.sort === "name" ? "selected" : ""}>Sort: Name A–Z</option>
      </select>
      <button class="btn p">${esc(t("Search"))}</button>
      <button type="button" class="btn" id="s_reset">${esc(t("Reset"))}</button>
    </form>
    <div class="row" style="margin-top:8px">
      <label class="chk"><input type="checkbox" id="f_elig" ${schState.eligibleOnly ? "checked" : ""}>Eligible only</label>
      <label class="chk"><input type="checkbox" id="f_saved" ${schState.savedOnly ? "checked" : ""}>Saved only (${bookmarkSet.size})</label>
      <label class="chk"><input type="checkbox" id="f_soon" ${schState.closingSoon ? "checked" : ""}>Closing within 14 days</label>
    </div>
  </div>
  <div class="card tw">${items.length ? `<table><tr><th>Scholarship &amp; Eligibility Hint</th><th>Amount</th><th>Deadline</th><th>Your status</th><th></th></tr>${rows}</table>` : '<div class="empty">No scholarships match your filters.</div>'}</div>`);

  const syncAndDraw = () => {
    schState.q = val("q");
    schState.minAmount = val("s_minamt");
    schState.sort = $("#s_sort").value;
    schState.eligibleOnly = $("#f_elig").checked;
    schState.savedOnly = $("#f_saved").checked;
    schState.closingSoon = $("#f_soon").checked;
    pageScholarships();
  };
  $("#sform").onsubmit = e => { e.preventDefault(); syncAndDraw(); };
  ["#s_sort", "#f_elig", "#f_saved", "#f_soon"].forEach(sel => { $(sel).onchange = syncAndDraw; });
  $("#s_reset").onclick = () => {
    Object.assign(schState, { q: "", sort: "score", eligibleOnly: false, savedOnly: false, closingSoon: false, minAmount: "" });
    pageScholarships();
  };
}

async function pageScholarship(id) {
  await refreshMeta();
  const [d, chk, rd, cl] = await Promise.all([
    get("/api/scholarships/" + id),
    get("/api/eligibility/check/" + id),
    get("/api/applications/" + id + "/readiness"),
    get("/api/documents/checklist/" + id),
  ]);
  const s = d.scholarship, c = d.criteria;
  const crit = c ? [
    c.min_percentage != null && `Minimum ${c.min_percentage}% marks`,
    c.max_family_income != null && `Family income up to ${money(c.max_family_income)}`,
    (c.min_age != null || c.max_age != null) && `Age ${c.min_age ?? "any"} to ${c.max_age ?? "any"}`,
    c.allowed_categories && `Category: ${c.allowed_categories.split(",").join(", ")}`,
    c.allowed_genders && `Gender: ${c.allowed_genders}`,
    c.allowed_levels && `Level: ${c.allowed_levels.split(",").join(", ")}`,
    c.allowed_states && `State: ${c.allowed_states}`,
    c.requires_disability && "Only for students with disability",
  ].filter(Boolean) : [];

  let applyBlock = "";
  if (rd.already_applied) {
    const msg = rd.reapply_used && rd.application_status === "Withdrawn"
      ? "You withdrew this application and have already used your 1 re-apply chance."
      : `Application status: <b>${esc(rd.application_status || "Submitted")}</b>.`;
    applyBlock = `<div class="alert a-info">${msg} <a href="#/applications">Track it</a></div>`;
  } else if (rd.can_submit) {
    const banner = rd.can_reapply
      ? `<div class="alert a-warn">You previously withdrew this application. You have <b>1 final chance to re-apply</b>.</div>`
      : `<div class="alert a-ok">You are ready to apply.</div>`;
    applyBlock = `${banner}<button class="btn p" data-act="apply" data-id="${id}">${rd.can_reapply ? "Re-apply (1 chance left)" : "Submit application"}</button>`;
  } else {
    applyBlock = `<div class="alert a-warn">You can't submit yet.</div>
      ${reasons(!rd.open || !rd.eligible ? rd.reasons : [])}
      ${rd.missing_documents.length ? reasons(rd.missing_documents.map(x => "Upload/replace: " + label(x))) : ""}
      <button class="btn" disabled>${rd.can_reapply ? "Re-apply (1 chance left)" : "Submit application"}</button>`;
  }

  shell("#/scholarships", `<a href="#/scholarships">&larr; All scholarships</a>
  <div class="card" style="margin-top:10px">
    <div class="spread">
      <div><h1>${esc(s.name)}</h1><div class="muted">${esc(s.provider || "")}</div></div>
      <div class="right">
        <div class="row" style="justify-content:flex-end">${bookmarkBtn(id)}<div style="font-size:1.5rem;font-weight:700">${money(s.amount)}</div></div>
        <div class="muted">Deadline ${date(s.deadline)}${rd.days_left != null ? ` (${rd.days_left} days left)` : ""}</div>
      </div>
    </div>
    <p>${esc(s.description || "")}</p>
  </div>
  <div class="grid g2">
    <div class="card"><h2>Eligibility criteria</h2>${crit.length ? `<ul class="reasons">${crit.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : "<p class='muted'>Open to all students.</p>"}</div>
    <div class="card"><h2>Your eligibility ${badge(chk.status, chk.status)}</h2>
      ${chk.eligible ? `<div class="muted">Match score</div><div class="bar ok"><i style="width:${chk.score}%"></i></div><b>${chk.score}%</b>` : ""}
      ${reasons(chk.reasons)}
      ${!chk.eligible ? fixBox(chk.fixes) : ""}
      ${chk.status === "incomplete_profile" ? '<p style="margin-top:8px"><a class="btn sm p" href="#/profile">Complete your profile</a></p>' : ""}
    </div>
  </div>
  <div class="card"><h2>Required documents</h2>${cl.length ? `<table><tr><th>Document</th><th>Status</th><th></th></tr>${cl.map(i => `<tr>
    <td>${label(i.doc_type)}</td>
    <td>${badge(i.uploaded ? i.status : "Missing")}${i.remarks ? `<div class="muted">${esc(i.remarks)}</div>` : ""}</td>
    <td class="right">${!i.uploaded || i.status === "Rejected" ? '<a class="btn sm p" href="#/documents">Upload</a>' : ""}</td></tr>`).join("")}</table>` : '<p class="muted">No documents required.</p>'}</div>
  <div class="card"><h2>Apply</h2>${applyBlock}</div>`);
}

/* ---------- student: what-if checker ---------- */
async function pageWhatIf() {
  const [p, a] = await Promise.all([get("/api/profile/personal"), get("/api/profile/academic")]);
  const calcAge = dob => {
    if (!dob) return "";
    const b = new Date(dob), n = new Date();
    let age = n.getFullYear() - b.getFullYear();
    if (n.getMonth() < b.getMonth() || (n.getMonth() === b.getMonth() && n.getDate() < b.getDate())) age--;
    return age;
  };
  shell("#/what-if", `<h1>🔮 ${esc(t("What-If Eligibility Checker"))}</h1>
  <p class="muted">Test hypothetical changes to your marks, family income, category or education level without changing your saved profile.</p>
  <div class="card">
    <form id="wiForm">
      <div class="form2">
        <div>
          <label for="wi_pct">Percentage / Marks (%): <b id="wi_pct_lbl">${esc(a.percentage ?? 75)}%</b></label>
          <input id="wi_pct_range" type="range" min="0" max="100" step="0.5" value="${esc(a.percentage ?? 75)}">
          <input id="wi_pct" type="number" min="0" max="100" step="0.1" value="${esc(a.percentage ?? "")}">
        </div>
        <div>
          <label for="wi_inc">Annual family income (₹)</label>
          <input id="wi_inc" type="number" min="0" step="10000" value="${esc(p.family_income ?? "")}">
        </div>
        <div><label>Education level</label><select id="wi_lvl">${opts(LEVELS, a.education_level, "Keep current")}</select></div>
        <div><label>Category</label><select id="wi_cat">${opts(CATEGORIES, p.category, "Keep current")}</select></div>
        <div><label>Gender</label><select id="wi_gen">${opts(GENDERS, p.gender, "Keep current")}</select></div>
        ${field("wi_age", "Age (years)", calcAge(p.dob), "number", 'min="5" max="80"')}
        ${field("wi_state", "State", p.state)}
        <div style="display:flex;align-items:flex-end;padding-bottom:6px"><label class="chk"><input type="checkbox" id="wi_dis" ${p.has_disability ? "checked" : ""}>Has disability</label></div>
      </div>
      <div class="row" style="margin-top:14px">
        <button class="btn p">Run What-If Check</button>
        <button type="button" class="btn" id="wi_reset">Reset to my saved profile</button>
      </div>
    </form>
  </div>
  <div id="wi_out"></div>`);

  const runSim = async () => {
    const body = {
      percentage: val("wi_pct"),
      family_income: val("wi_inc"),
      education_level: val("wi_lvl"),
      category: val("wi_cat"),
      gender: val("wi_gen"),
      age: val("wi_age"),
      state: val("wi_state"),
      has_disability: $("#wi_dis").checked,
    };
    const r = await act(() => post("/api/matching/what-if", body));
    if (!r) return;
    $("#wi_out").innerHTML = `
      <div class="grid g4" style="margin-bottom:16px">
        <div class="card stat"><b>${r.current_eligible_count}</b><span>Currently eligible</span></div>
        <div class="card stat"><b>${r.simulated_eligible_count}</b><span>Simulated eligible</span></div>
        <div class="card stat s-ok"><b style="color:var(--ok)">+${r.newly_unlocked.length}</b><span>Newly unlocked</span></div>
        <div class="card stat s-bad"><b style="color:var(--bad)">-${r.lost_eligibility.length}</b><span>Would lose</span></div>
      </div>
      ${r.newly_unlocked.length ? `<div class="card"><h2>🎉 Newly Unlocked Scholarships (${r.newly_unlocked.length})</h2>
        <div class="grid g2">${r.newly_unlocked.map(x => `<div style="border:1px solid #a7f3d0;background:var(--lgreen);border-radius:12px;padding:12px">
          <div class="spread"><b><a href="#/scholarship/${x.scholarship_id}">${esc(x.name)}</a></b><span class="score">${x.after_score}%</span></div>
          <div class="muted">${esc(x.provider || "")} · ${money(x.amount)} · Deadline ${date(x.deadline)}</div>
        </div>`).join("")}</div></div>` : ""}
      <div class="card tw"><h2>All Open Scholarships Comparison</h2>
        <table><tr><th>Scholarship</th><th>Amount</th><th>Change</th><th>Simulated Status</th><th>Score / Fixes</th></tr>
        ${r.results.map(x => `<tr>
          <td><a href="#/scholarship/${x.scholarship_id}"><b>${esc(x.name)}</b></a><div class="muted">${esc(x.provider || "")}</div></td>
          <td>${money(x.amount)}</td>
          <td>${x.delta === "unlocked" ? badge("Unlocked", "unlocked") : x.delta === "lost" ? badge("Lost", "lost") : '<span class="muted">No change</span>'}</td>
          <td>${badge(x.after_status, x.after_status)}</td>
          <td>${x.after_eligible ? `<span class="score">${x.after_score}%</span>` : fixBox(x.fixes)}</td>
        </tr>`).join("")}</table>
      </div>`;
  };

  $("#wi_pct_range").oninput = () => {
    $("#wi_pct").value = $("#wi_pct_range").value;
    $("#wi_pct_lbl").textContent = $("#wi_pct_range").value + "%";
  };
  $("#wi_pct").oninput = () => {
    if ($("#wi_pct").value !== "") {
      $("#wi_pct_range").value = $("#wi_pct").value;
      $("#wi_pct_lbl").textContent = $("#wi_pct").value + "%";
    }
  };
  $("#wiForm").onsubmit = e => { e.preventDefault(); runSim(); };
  $("#wi_reset").onclick = () => pageWhatIf();
  runSim();
}

/* ---------- student: profile (read-only + Edit + Cancel + completeness bar) ---------- */
let editPersonal = false;
let editAcademic = false;

async function pageProfile() {
  const [p, a, rec] = await Promise.all([
    get("/api/profile/personal"),
    get("/api/profile/academic"),
    get("/api/matching/recommendations"),
  ]);
  const comp = rec.completeness || { percent: rec.profile_complete ? 100 : 0, filled: 0, total: 7, missing_fields: rec.missing_profile_fields || [] };

  const personalBody = editPersonal ? `
    <form id="pform"><div class="form2">
      ${field("p_full", "Full name", p.full_name || user.name)}
      ${field("p_dob", "Date of birth", p.dob, "date")}
      <div><label>Gender</label><select id="p_gender">${opts(GENDERS, p.gender, "Select")}</select></div>
      <div><label>Category</label><select id="p_cat">${opts(CATEGORIES, p.category, "Select")}</select></div>
      ${field("p_phone", "Phone", p.phone)}
      ${field("p_state", "State", p.state)}
      ${field("p_inc", "Annual family income (₹)", p.family_income, "number", 'min="0"')}
    </div>
    <label>Address</label><textarea id="p_addr" rows="2">${esc(p.address || "")}</textarea>
    <label class="chk"><input type="checkbox" id="p_dis" ${p.has_disability ? "checked" : ""}>I have a disability</label>
    <div class="row" style="margin-top:10px">
      <button class="btn p">${esc(t("Save"))} personal info</button>
      <button type="button" class="btn" id="p_cancel">${esc(t("Cancel"))}</button>
    </div></form>` : `
    <div class="kv-grid">
      <div class="kv"><div class="k">Full name</div><div class="v">${esc(p.full_name || user.name || "-")}</div></div>
      <div class="kv"><div class="k">Date of birth</div><div class="v">${date(p.dob)}</div></div>
      <div class="kv"><div class="k">Gender</div><div class="v">${esc(p.gender || "-")}</div></div>
      <div class="kv"><div class="k">Category</div><div class="v">${esc(p.category || "-")}</div></div>
      <div class="kv"><div class="k">Phone</div><div class="v">${esc(p.phone || "-")}</div></div>
      <div class="kv"><div class="k">State</div><div class="v">${esc(p.state || "-")}</div></div>
      <div class="kv"><div class="k">Family income</div><div class="v">${money(p.family_income)}</div></div>
      <div class="kv"><div class="k">Disability</div><div class="v">${p.has_disability ? "Yes" : "No"}</div></div>
      <div class="kv" style="grid-column:1/-1"><div class="k">Address</div><div class="v">${esc(p.address || "-")}</div></div>
    </div>`;

  const academicBody = editAcademic ? `
    <form id="aform"><div class="form2">
      <div><label>Education level</label><select id="a_lvl">${opts(LEVELS, a.education_level, "Select")}</select></div>
      ${field("a_inst", "Institution", a.institution)}
      ${field("a_course", "Course", a.course)}
      ${field("a_year", "Current year", a.current_year, "number", 'min="1"')}
      ${field("a_pct", "Percentage / marks (%)", a.percentage, "number", 'min="0" max="100" step="0.01"')}
    </div>
    <div class="row" style="margin-top:12px">
      <button class="btn p">${esc(t("Save"))} academic info</button>
      <button type="button" class="btn" id="a_cancel">${esc(t("Cancel"))}</button>
    </div></form>` : `
    <div class="kv-grid">
      <div class="kv"><div class="k">Education level</div><div class="v">${esc(a.education_level || "-")}</div></div>
      <div class="kv"><div class="k">Institution</div><div class="v">${esc(a.institution || "-")}</div></div>
      <div class="kv"><div class="k">Course</div><div class="v">${esc(a.course || "-")}</div></div>
      <div class="kv"><div class="k">Current year</div><div class="v">${esc(a.current_year ?? "-")}</div></div>
      <div class="kv"><div class="k">Percentage</div><div class="v">${a.percentage != null ? `${a.percentage}%` : "-"}</div></div>
    </div>`;

  shell("#/profile", `<div class="spread"><div><h1>${esc(t("My profile"))}</h1><p class="muted">These details drive eligibility checking and recommendations.</p></div>
    <button class="btn" data-act="changepw">🔑 ${esc(t("Change password"))}</button></div>
  <div class="card">
    <div class="spread"><b>${esc(t("Profile completeness"))}: ${comp.percent}%</b><span class="muted">${comp.filled} of ${comp.total} core fields filled</span></div>
    <div class="bar ${comp.percent === 100 ? "ok" : "warn"}" style="margin:8px 0"><i style="width:${comp.percent}%"></i></div>
    ${comp.missing_fields.length ? `<div class="muted">Missing for eligibility: <b>${comp.missing_fields.map(esc).join(", ")}</b></div>` : '<div class="muted">Profile ready for accurate scholarship matching!</div>'}
  </div>
  <div class="card">
    <div class="spread" style="margin-bottom:10px"><h2>Personal information</h2>${editPersonal ? "" : `<button class="btn sm" id="p_edit">✏️ ${esc(t("Edit"))}</button>`}</div>
    ${personalBody}
  </div>
  <div class="card">
    <div class="spread" style="margin-bottom:10px"><h2>Academic information</h2>${editAcademic ? "" : `<button class="btn sm" id="a_edit">✏️ ${esc(t("Edit"))}</button>`}</div>
    ${academicBody}
  </div>`);

  if (!editPersonal) {
    $("#p_edit").onclick = () => { editPersonal = true; pageProfile(); };
  } else {
    $("#p_cancel").onclick = () => { editPersonal = false; pageProfile(); };
    $("#pform").onsubmit = async e => {
      e.preventDefault();
      const ok = await act(() => put("/api/profile/personal", {
        full_name: val("p_full"), dob: val("p_dob"), gender: val("p_gender"), category: val("p_cat"),
        phone: val("p_phone"), state: val("p_state"), family_income: val("p_inc"),
        address: $("#p_addr").value, has_disability: $("#p_dis").checked,
      }), "Personal info saved");
      if (ok) { editPersonal = false; pageProfile(); }
    };
  }

  if (!editAcademic) {
    $("#a_edit").onclick = () => { editAcademic = true; pageProfile(); };
  } else {
    $("#a_cancel").onclick = () => { editAcademic = false; pageProfile(); };
    $("#aform").onsubmit = async e => {
      e.preventDefault();
      const ok = await act(() => put("/api/profile/academic", {
        education_level: val("a_lvl"), institution: val("a_inst"), course: val("a_course"),
        current_year: val("a_year"), percentage: val("a_pct"),
      }), "Academic info saved");
      if (ok) { editAcademic = false; pageProfile(); }
    };
  }
}

/* ---------- student: documents (preview + hide Delete when non-deletable) ---------- */
function renderPreviewBody(url, filename, mimeType) {
  const isPdf = (mimeType && mimeType.includes("pdf")) || (filename || "").toLowerCase().endsWith(".pdf");
  if (isPdf) return `<iframe class="preview-frame" src="${esc(url)}"></iframe>`;
  return `<img class="preview-img" src="${esc(url)}" alt="${esc(filename)}">`;
}

async function pageDocuments() {
  const docs = await get("/api/documents");
  shell("#/documents", `<h1>${esc(t("My documents"))}</h1>
  <p class="muted">PDF, PNG or JPG, up to 2 MB. Uploading the same type again replaces the old file and resets it to Pending.</p>
  <div class="card"><h2>Upload a document</h2>
    <form id="uform" class="row">
      <select id="u_type" style="max-width:240px">${DOCS.map(d => `<option value="${d}">${esc(label(d))}</option>`).join("")}</select>
      <input type="file" id="u_file" accept=".pdf,.png,.jpg,.jpeg" style="flex:1;min-width:200px">
      <button class="btn p">Upload</button>
    </form>
  </div>
  <div class="card tw">${docs.length ? `<table>
    <tr><th>Type</th><th>File</th><th>Status</th><th>Uploaded</th><th></th></tr>
    ${docs.map(d => `<tr>
      <td><b>${esc(label(d.doc_type))}</b></td>
      <td>${esc(d.filename)}</td>
      <td>${badge(d.status)}${d.remarks ? `<div class="muted">${esc(d.remarks)}</div>` : ""}</td>
      <td>${date(d.uploaded_at)}</td>
      <td class="right" style="white-space:nowrap">
        <button class="btn sm" data-act="previewowndoc" data-id="${d.id}" data-name="${esc(d.filename)}" data-mime="${esc(d.mime_type || "")}">${esc(t("Preview"))}</button>
        <a class="btn sm" href="/api/documents/${d.id}/download">${esc(t("Download"))}</a>
        ${d.can_delete
          ? `<button class="btn sm bad" data-act="deldoc" data-id="${d.id}">${esc(t("Delete"))}</button>`
          : `<span class="badge" title="${esc(d.delete_blocked_reason || "Cannot delete")}">🔒 ${d.status === "Verified" ? "Verified" : "In use"}</span>`}
      </td>
    </tr>`).join("")}</table>` : '<div class="empty">No documents uploaded yet.</div>'}</div>`);

  $("#uform").onsubmit = async e => {
    e.preventDefault();
    const f = $("#u_file").files[0];
    if (!f) return toast("Choose a file first", true);
    if (f.size > 2 * 1024 * 1024) return toast("File exceeds the 2 MB limit", true);
    const fd = new FormData();
    fd.append("doc_type", val("u_type"));
    fd.append("file", f);
    if (await act(() => api("POST", "/api/documents", undefined, fd), "Uploaded - awaiting verification")) pageDocuments();
  };
}

/* ---------- student: applications ---------- */
async function pageApplications() {
  const apps = await get("/api/applications");
  shell("#/applications", `<h1>${esc(t("My applications"))}</h1>
  <div class="card tw">${apps.length ? `<table>
    <tr><th>Scholarship</th><th>Amount</th><th>Status</th><th>Submitted</th><th>Updated</th><th></th></tr>
    ${apps.map(a => `<tr>
      <td><b><a href="#/scholarship/${a.scholarship_id}">${esc(a.scholarship)}</a></b>
        ${a.reapply_count ? `<span class="badge b-info">Re-applied</span>` : ""}
        ${a.remarks ? `<div class="muted">${esc(a.remarks)}</div>` : ""}</td>
      <td>${money(a.amount)}</td>
      <td>${badge(a.status)}</td>
      <td>${date(a.submitted_at)}</td>
      <td>${date(a.last_updated)}</td>
      <td class="right"><button class="btn sm p" data-act="trackapp" data-id="${a.application_id}">${esc(t("Track"))}</button></td>
    </tr>`).join("")}</table>`
    : '<div class="empty">You have not applied yet. See your <a href="#/home">recommendations</a>.</div>'}</div>`);
}

async function trackApp(id) {
  const a = await get("/api/applications/" + id);
  const steps = a.progress.map(p => `<div class="${p.done ? (p.outcome === "Rejected" ? "bad" : "done") : ""}">${p.stage === "Decision" && p.outcome ? esc(t(p.outcome)) : esc(t(p.stage))}</div>`).join("");
  const canWithdraw = ["Submitted", "Under Review"].includes(a.status);
  const withdrawNote = a.reapply_count >= 1
    ? `<div class="alert a-warn" style="margin-top:10px">Note: You already used your 1 re-apply chance. Withdrawing again is permanent for this scholarship.</div>`
    : `<div class="muted" style="margin-top:10px">If you withdraw, you will still have <b>1 chance to re-apply</b> before the deadline.</div>`;
  openModal(`<div class="spread"><h2>${esc(a.scholarship)}</h2><button class="btn sm" data-act="closemodal">${esc(t("Close"))}</button></div>
   <div>${badge(a.status)} · ${money(a.amount)} · ${a.match_score}% match</div>
   <div class="steps">${steps}</div>
   ${a.remarks ? `<div class="alert a-info">${esc(a.remarks)}</div>` : ""}
   <h3>Timeline</h3>
   <ul class="timeline">${a.timeline.map(x => `<li><b>${esc(x.status)}</b> <span class="muted">${datetime(x.at)}</span><div class="muted">${esc(x.note || "")}</div></li>`).join("")}</ul>
   ${canWithdraw ? `${withdrawNote}<label>Reason for withdrawing (optional)</label><input id="w_reason"><button class="btn bad" style="margin-top:10px" data-act="withdraw" data-id="${id}" data-reapplied="${a.reapply_count || 0}">Withdraw application</button>` : ""}`);
}

/* ---------- admin: dashboard + SVG charts ---------- */
function renderDonutChart(entries) {
  const total = entries.reduce((s, e) => s + e.value, 0);
  if (!total) return '<div class="empty">No applications yet.</div>';
  const r = 54, cx = 70, cy = 70, circ = 2 * Math.PI * r;
  let offset = 0;
  const circles = entries.filter(e => e.value > 0).map(e => {
    const len = (e.value / total) * circ;
    const el = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${e.color}" stroke-width="22" stroke-dasharray="${len.toFixed(2)} ${(circ - len).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 ${cx} ${cy})"></circle>`;
    offset += len;
    return el;
  }).join("");
  return `<div class="chart-wrap">
    <svg width="140" height="140" viewBox="0 0 140 140" aria-label="Applications breakdown">
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#dfeafb" stroke-width="22"></circle>
      ${circles}
      <text x="${cx}" y="${cy - 2}" text-anchor="middle" font-size="20" font-weight="700" fill="#07366B">${total}</text>
      <text x="${cx}" y="${cy + 15}" text-anchor="middle" font-size="11" fill="#587091">Total</text>
    </svg>
    <div class="legend">${entries.map(e => `
      <div class="legend-row">
        <span><span class="dot" style="background:${e.color}"></span>${esc(t(e.label))}</span>
        <b>${e.value} (${Math.round(e.value / total * 100)}%)</b>
      </div>`).join("")}</div>
  </div>`;
}

async function pageAdmin() {
  const d = await get("/api/admin/dashboard");
  const t0 = d.totals, pw = d.pending_work;
  const max = Math.max(1, ...d.applications_per_scholarship.map(x => x.applications));
  const docStats = d.documents_by_status || { Pending: pw.documents_to_verify, Verified: 0, Rejected: 0 };
  const docTotal = Math.max(1, docStats.Pending + docStats.Verified + docStats.Rejected);

  const statusChart = renderDonutChart([
    { label: "Submitted", value: d.applications_by_status.Submitted || 0, color: "#07366B" },
    { label: "Under Review", value: d.applications_by_status["Under Review"] || 0, color: "#F5A900" },
    { label: "Approved", value: d.applications_by_status.Approved || 0, color: "#10B981" },
    { label: "Rejected", value: d.applications_by_status.Rejected || 0, color: "#b4233a" },
    { label: "Withdrawn", value: d.applications_by_status.Withdrawn || 0, color: "#587091" },
  ]);

  shell("#/admin", `<div class="spread"><h1>${esc(t("Admin dashboard"))}</h1>
    <div class="row"><a class="btn sm" href="#/admin/students">Students</a><a class="btn sm" href="#/admin/logs">Activity Logs (${t0.logs ?? 0})</a></div></div>
  <div class="grid g4" style="margin:14px 0">${[
    ["Students", t0.students, ""],
    ["Admins", t0.admins ?? 1, ""],
    ["Active scholarships", t0.active_scholarships, "s-ok"],
    ["Applications", t0.applications, ""],
    ["Amount approved", money(t0.amount_approved), "s-ok"],
    ["Approval rate", d.approval_rate_percent == null ? "-" : d.approval_rate_percent + "%", "s-ok"],
    ["Documents to verify", pw.documents_to_verify, "s-warn"],
    ["Audit log entries", t0.logs ?? 0, ""],
  ].map(([k, v, cls]) => `<div class="card stat ${cls}"><b>${v}</b><span>${esc(k)}</span></div>`).join("")}</div>
  ${pw.documents_to_verify || pw.applications_to_review ? `<div class="alert a-warn">Waiting for you: <a href="#/admin/documents">${pw.documents_to_verify} document(s)</a> · <a href="#/admin/applications">${pw.applications_to_review} new + ${pw.applications_awaiting_decision} under review</a></div>` : ""}
  <div class="grid g2">
    <div class="card"><h2>Application Status Breakdown</h2>${statusChart}</div>
    <div class="card"><h2>Document Verification Pipeline</h2>
      ${[
        ["Verified", docStats.Verified || 0, "ok"],
        ["Pending", docStats.Pending || 0, "warn"],
        ["Rejected", docStats.Rejected || 0, ""],
      ].map(([lbl, cnt, cls]) => `<div style="margin:10px 0">
        <div class="spread"><span>${badge(lbl)}</span><b>${cnt}</b></div>
        <div class="bar ${cls}" style="margin-top:4px"><i style="width:${cnt / docTotal * 100}%;${lbl === "Rejected" ? "background:var(--bad)" : ""}"></i></div>
      </div>`).join("")}
      <div style="margin-top:12px"><a class="btn sm" href="#/admin/documents">Open all documents &rarr;</a></div>
    </div>
  </div>
  <div class="grid g2" style="margin-top:16px">
    <div class="card"><h2>Applications &amp; Funding per Scholarship</h2>${d.applications_per_scholarship.map(r => `<div style="margin:10px 0">
      <div class="spread"><span>${esc(r.scholarship)}</span><span><b>${r.applications}</b> apps · <span class="muted">${money(r.approved_amount || 0)} approved</span></span></div>
      <div class="bar" style="margin-top:4px"><i style="width:${r.applications / max * 100}%"></i></div></div>`).join("") || '<p class="muted">No scholarships.</p>'}</div>
    <div class="card"><h2>Closing within 14 days</h2>${d.closing_soon.length ? d.closing_soon.map(c => `<div class="spread" style="margin:8px 0"><span>${esc(c.scholarship)}</span><span class="badge b-warn">${date(c.deadline)}</span></div>`).join("") : '<p class="muted">None.</p>'}</div>
  </div>`);
}

/* ---------- admin: scholarships (search, filter, sort) ---------- */
async function pageAdminScholarships() {
  let list = await get("/api/admin/scholarships");
  if (adminSchState.q) {
    const ql = adminSchState.q.toLowerCase();
    list = list.filter(s => (s.name || "").toLowerCase().includes(ql) || (s.provider || "").toLowerCase().includes(ql));
  }
  if (adminSchState.active === "active") list = list.filter(s => s.is_active);
  else if (adminSchState.active === "inactive") list = list.filter(s => !s.is_active);
  list.sort((a, b) => {
    if (adminSchState.sort === "name") return (a.name || "").localeCompare(b.name || "");
    if (adminSchState.sort === "amount") return (b.amount || 0) - (a.amount || 0);
    if (adminSchState.sort === "deadline") return (a.deadline || "9999-12-31").localeCompare(b.deadline || "9999-12-31");
    if (adminSchState.sort === "apps") return (b.application_count || 0) - (a.application_count || 0);
    return b.id - a.id;
  });

  shell("#/admin/scholarships", `<div class="spread"><h1>${esc(t("Scholarships"))}</h1><button class="btn p" data-act="newsch">+ New scholarship</button></div>
  <div class="card"><form id="asch_form" class="filter-bar">
    <input id="asch_q" class="grow" placeholder="Search name or provider" value="${esc(adminSchState.q)}">
    <select id="asch_act" style="width:140px">
      <option value="all" ${adminSchState.active === "all" ? "selected" : ""}>All statuses</option>
      <option value="active" ${adminSchState.active === "active" ? "selected" : ""}>Active only</option>
      <option value="inactive" ${adminSchState.active === "inactive" ? "selected" : ""}>Inactive only</option>
    </select>
    <select id="asch_sort" style="width:170px">
      <option value="newest" ${adminSchState.sort === "newest" ? "selected" : ""}>Sort: Newest</option>
      <option value="name" ${adminSchState.sort === "name" ? "selected" : ""}>Sort: Name A–Z</option>
      <option value="amount" ${adminSchState.sort === "amount" ? "selected" : ""}>Sort: Highest amount</option>
      <option value="deadline" ${adminSchState.sort === "deadline" ? "selected" : ""}>Sort: Deadline</option>
      <option value="apps" ${adminSchState.sort === "apps" ? "selected" : ""}>Sort: Most applications</option>
    </select>
    <button class="btn p">${esc(t("Search"))}</button>
    <button type="button" class="btn" id="asch_reset">${esc(t("Reset"))}</button>
  </form></div>
  <div class="card tw">${list.length ? `<table>
    <tr><th>Name</th><th>Amount</th><th>Deadline</th><th>Applications</th><th>Active</th><th></th></tr>
    ${list.map(s => `<tr>
      <td><b>${esc(s.name)}</b><div class="muted">${esc(s.provider || "")}</div></td>
      <td>${money(s.amount)}</td>
      <td>${date(s.deadline)}</td>
      <td>${s.application_count || 0}</td>
      <td>${s.is_active ? badge("Active", "ok") : badge("Inactive")}</td>
      <td class="right" style="white-space:nowrap">
        <button class="btn sm" data-act="editsch" data-id="${s.id}">${esc(t("Edit"))}</button>
        ${(s.application_count || 0) > 0
          ? `<span class="badge" title="Has applications; edit and uncheck Active instead">Has apps</span>`
          : `<button class="btn sm bad" data-act="delsch" data-id="${s.id}">${esc(t("Delete"))}</button>`}
      </td>
    </tr>`).join("")}</table>` : '<div class="empty">No scholarships match your filters.</div>'}</div>`);

  const sync = () => { adminSchState.q = val("asch_q"); adminSchState.active = $("#asch_act").value; adminSchState.sort = $("#asch_sort").value; pageAdminScholarships(); };
  $("#asch_form").onsubmit = e => { e.preventDefault(); sync(); };
  $("#asch_act").onchange = sync;
  $("#asch_sort").onchange = sync;
  $("#asch_reset").onclick = () => { Object.assign(adminSchState, { q: "", active: "all", sort: "newest" }); pageAdminScholarships(); };
}

async function schForm(id) {
  let s = { is_active: 1 }, c = {}, docs = [];
  if (id) {
    const all = await get("/api/admin/scholarships");
    s = all.find(x => x.id == id) || s;
    [c, docs] = await Promise.all([
      get(`/api/admin/scholarships/${id}/criteria`),
      get(`/api/admin/scholarships/${id}/required-documents`),
    ]);
  }
  const sp = l => (l || "").split(",").map(x => x.trim()).filter(Boolean);
  openModal(`<div class="spread"><h2>${id ? "Edit" : "New"} scholarship</h2><button class="btn sm" data-act="closemodal">${esc(t("Close"))}</button></div>
  <form id="schform">
   <div class="form2">${field("s_name", "Name *", s.name)}${field("s_prov", "Provider", s.provider)}${field("s_amt", "Amount (₹)", s.amount, "number", 'min="0"')}${field("s_dl", "Deadline", s.deadline, "date")}</div>
   <label>Description</label><textarea id="s_desc" rows="2">${esc(s.description || "")}</textarea>
   <label class="chk"><input type="checkbox" id="s_act" ${s.is_active ? "checked" : ""}>Active (visible to students)</label>
   <h3 style="margin-top:14px">Eligibility criteria <span class="muted">(leave blank for no restriction)</span></h3>
   <div class="form2">${field("c_pct", "Minimum percentage", c.min_percentage, "number", 'min="0" max="100" step="0.01"')}${field("c_inc", "Maximum family income (₹)", c.max_family_income, "number", 'min="0"')}
   ${field("c_amin", "Minimum age", c.min_age, "number", 'min="0"')}${field("c_amax", "Maximum age", c.max_age, "number", 'min="0"')}</div>
   <label>Categories</label>${checks("c_cat", CATEGORIES, sp(c.allowed_categories))}
   <label>Genders</label>${checks("c_gen", GENDERS, sp(c.allowed_genders))}
   <label>Education levels</label>${checks("c_lvl", LEVELS, sp(c.allowed_levels))}
   ${field("c_states", "Allowed states (comma separated)", c.allowed_states)}
   <label class="chk"><input type="checkbox" id="c_dis" ${c.requires_disability ? "checked" : ""}>Only for students with disability</label>
   <h3>Required documents</h3>${checks("c_docs", DOCS, docs)}
   <div class="row" style="margin-top:14px">
     <button class="btn p">Save scholarship</button>
     <button type="button" class="btn" data-act="closemodal">${esc(t("Cancel"))}</button>
   </div></form>`, true);

  $("#schform").onsubmit = async e => {
    e.preventDefault();
    const body = { name: val("s_name"), provider: val("s_prov"), amount: val("s_amt"), deadline: val("s_dl"), description: $("#s_desc").value, is_active: $("#s_act").checked };
    const r = await act(async () => {
      let sid = id;
      if (id) await put("/api/admin/scholarships/" + id, body);
      else sid = (await post("/api/admin/scholarships", body)).id;
      await put(`/api/admin/scholarships/${sid}/criteria`, {
        min_percentage: val("c_pct"), max_family_income: val("c_inc"), min_age: val("c_amin"), max_age: val("c_amax"),
        allowed_categories: picked("c_cat"), allowed_genders: picked("c_gen"), allowed_levels: picked("c_lvl"),
        allowed_states: val("c_states"), requires_disability: $("#c_dis").checked,
      });
      await put(`/api/admin/scholarships/${sid}/required-documents`, { doc_types: picked("c_docs") });
      return sid;
    }, "Scholarship saved");
    if (r) { closeModal(); pageAdminScholarships(); }
  };
}

/* ---------- admin: all documents view + preview + reopen ---------- */
function openAdminDocPreview(doc, onUpdated) {
  const url = `/api/verification/${doc.id}/file`;
  openModal(`<div class="spread"><div><h2>${esc(label(doc.doc_type))} — ${esc(doc.filename)}</h2>
    <div class="muted">${esc(doc.student || "")} ${doc.student_email ? `(${esc(doc.student_email)})` : ""} · ${badge(doc.status)}</div></div>
    <div class="row"><a class="btn sm" href="${url}" target="_blank" rel="noopener">Open tab</a><button class="btn sm" data-act="closemodal">${esc(t("Close"))}</button></div></div>
    ${doc.auto_check_problems && doc.auto_check_problems.length ? `<div class="alert a-bad" style="margin-top:8px">Auto-check: ${esc(doc.auto_check_problems.join("; "))}</div>` : ""}
    ${doc.remarks ? `<div class="alert a-info" style="margin-top:8px">Remarks: ${esc(doc.remarks)}</div>` : ""}
    <div style="margin:10px 0">${renderPreviewBody(url, doc.filename, doc.mime_type)}</div>
    <label for="pv_rem">Remarks (required when rejecting; optional when verifying/re-opening)</label>
    <input id="pv_rem" placeholder="Reason or verification note" value="${esc(doc.remarks || "")}">
    <div class="row" style="margin-top:10px">
      ${doc.status !== "Verified" ? `<button class="btn ok" id="pv_verify">${esc(t("Verify"))}</button>` : ""}
      ${doc.status !== "Rejected" ? `<button class="btn bad" id="pv_reject">${esc(t("Reject"))}</button>` : ""}
      ${doc.status !== "Pending" ? `<button class="btn warn" id="pv_reopen">${esc(t("Re-open"))}</button>` : ""}
    </div>`, true);

  const runAction = async action => {
    const res = await act(() => post(`/api/verification/${doc.id}`, { action, remarks: val("pv_rem") }), `Document ${action === "reopen" ? "re-opened" : action + "ed"}`);
    if (res) {
      closeModal();
      if (onUpdated) onUpdated();
    }
  };
  if ($("#pv_verify")) $("#pv_verify").onclick = () => runAction("verify");
  if ($("#pv_reject")) $("#pv_reject").onclick = () => runAction("reject");
  if ($("#pv_reopen")) $("#pv_reopen").onclick = () => runAction("reopen");
}

function openRejectDocModal(docId, onDone) {
  openModal(`<div class="spread"><h2>Reject document</h2><button class="btn sm" data-act="closemodal">${esc(t("Close"))}</button></div>
    <form id="rjForm">
      <label for="rj_rem">Rejection reason (shown to student) *</label>
      <textarea id="rj_rem" rows="3" placeholder="e.g. Blurry scan, name mismatch, expired certificate"></textarea>
      <div class="row" style="margin-top:12px">
        <button class="btn bad">Confirm reject</button>
        <button type="button" class="btn" data-act="closemodal">${esc(t("Cancel"))}</button>
      </div>
    </form>`);
  $("#rjForm").onsubmit = async e => {
    e.preventDefault();
    const res = await act(() => post(`/api/verification/${docId}`, { action: "reject", remarks: val("rj_rem") }), "Document rejected");
    if (res) { closeModal(); if (onDone) onDone(); }
  };
}

let cachedAdminDocs = [];
async function pageAdminDocs() {
  const all = await get("/api/verification/all");
  cachedAdminDocs = all;
  const counts = { All: all.length, Pending: 0, Verified: 0, Rejected: 0 };
  all.forEach(d => { counts[d.status] = (counts[d.status] || 0) + 1; });

  let list = all.filter(d => adminDocState.status === "All" || d.status === adminDocState.status);
  if (adminDocState.doc_type) list = list.filter(d => d.doc_type === adminDocState.doc_type);
  if (adminDocState.q) {
    const ql = adminDocState.q.toLowerCase();
    list = list.filter(d =>
      (d.student || "").toLowerCase().includes(ql) ||
      (d.student_email || "").toLowerCase().includes(ql) ||
      (d.filename || "").toLowerCase().includes(ql) ||
      (d.doc_type || "").toLowerCase().includes(ql)
    );
  }
  if (adminDocState.sort === "newest") list.sort((a, b) => (b.uploaded_at || "").localeCompare(a.uploaded_at || ""));
  else if (adminDocState.sort === "oldest") list.sort((a, b) => (a.uploaded_at || "").localeCompare(b.uploaded_at || ""));
  else if (adminDocState.sort === "student") list.sort((a, b) => (a.student || "").localeCompare(b.student || ""));

  shell("#/admin/documents", `<h1>${esc(t("Verify Documents"))}</h1>
  <div class="tabs">${DOC_STATUSES.map(s => `<a class="${s === adminDocState.status ? "on" : ""}" data-act="docfilter" data-id="${s}">${esc(t(s))} (${counts[s] ?? 0})</a>`).join("")}</div>
  <div class="card"><form id="adoc_form" class="filter-bar">
    <input id="adoc_q" class="grow" placeholder="Search student, email or filename" value="${esc(adminDocState.q)}">
    <select id="adoc_type" style="width:185px">${opts(DOCS, adminDocState.doc_type, "All document types")}</select>
    <select id="adoc_sort" style="width:165px">
      <option value="priority" ${adminDocState.sort === "priority" ? "selected" : ""}>Sort: Pending first</option>
      <option value="newest" ${adminDocState.sort === "newest" ? "selected" : ""}>Sort: Newest uploaded</option>
      <option value="oldest" ${adminDocState.sort === "oldest" ? "selected" : ""}>Sort: Oldest uploaded</option>
      <option value="student" ${adminDocState.sort === "student" ? "selected" : ""}>Sort: Student A–Z</option>
    </select>
    <button class="btn p">${esc(t("Search"))}</button>
    <button type="button" class="btn" id="adoc_reset">${esc(t("Reset"))}</button>
  </form></div>
  <div class="card tw">${list.length ? `<table>
    <tr><th>Student</th><th>Type</th><th>File</th><th>Status</th><th>Uploaded</th><th>Auto-check</th><th></th></tr>
    ${list.map(d => `<tr>
      <td><b>${esc(d.student)}</b><div class="muted">${esc(d.student_email || "")}</div></td>
      <td>${esc(label(d.doc_type))}</td>
      <td>${esc(d.filename)}</td>
      <td>${badge(d.status)}${d.remarks ? `<div class="muted">${esc(d.remarks)}</div>` : ""}${d.reviewed_at ? `<div class="muted" style="font-size:.76rem">Reviewed ${date(d.reviewed_at)}</div>` : ""}</td>
      <td>${date(d.uploaded_at)}</td>
      <td>${d.auto_check_problems.length ? `<span class="badge b-bad">${esc(d.auto_check_problems.join("; "))}</span>` : badge("Looks fine", "ok")}</td>
      <td class="right" style="white-space:nowrap">
        <button class="btn sm" data-act="previewadmindoc" data-id="${d.id}">${esc(t("Preview"))}</button>
        ${d.status === "Pending"
          ? `<button class="btn sm ok" data-act="verifydoc" data-id="${d.id}">${esc(t("Verify"))}</button> <button class="btn sm bad" data-act="rejectdoc" data-id="${d.id}">${esc(t("Reject"))}</button>`
          : `<button class="btn sm warn" data-act="reopendoc" data-id="${d.id}">${esc(t("Re-open"))}</button>`}
      </td>
    </tr>`).join("")}</table>` : '<div class="empty">No documents match this filter.</div>'}</div>`);

  const sync = () => { adminDocState.q = val("adoc_q"); adminDocState.doc_type = $("#adoc_type").value; adminDocState.sort = $("#adoc_sort").value; pageAdminDocs(); };
  $("#adoc_form").onsubmit = e => { e.preventDefault(); sync(); };
  $("#adoc_type").onchange = sync;
  $("#adoc_sort").onchange = sync;
  $("#adoc_reset").onclick = () => { Object.assign(adminDocState, { status: "All", doc_type: "", q: "", sort: "priority" }); pageAdminDocs(); };
}

/* ---------- admin: applications ---------- */
async function pageAdminApps(statusOverride) {
  if (statusOverride) adminAppState.status = statusOverride;
  const [apps, schs] = await Promise.all([
    get("/api/approval/queue?status=" + encodeURIComponent(adminAppState.status)),
    get("/api/admin/scholarships"),
  ]);

  let list = apps.slice();
  if (adminAppState.scholarship_id) list = list.filter(a => String(a.scholarship_id) === String(adminAppState.scholarship_id));
  if (adminAppState.q) {
    const ql = adminAppState.q.toLowerCase();
    list = list.filter(a =>
      (a.student.name || "").toLowerCase().includes(ql) ||
      (a.student.email || "").toLowerCase().includes(ql) ||
      (a.scholarship || "").toLowerCase().includes(ql)
    );
  }
  list.sort((a, b) => {
    if (adminAppState.sort === "amount") return (b.amount || 0) - (a.amount || 0);
    if (adminAppState.sort === "newest") return (b.submitted_at || "").localeCompare(a.submitted_at || "");
    if (adminAppState.sort === "oldest") return (a.submitted_at || "").localeCompare(b.submitted_at || "");
    return (b.match_score || 0) - (a.match_score || 0);
  });

  const exportUrl = `/api/approval/export?status=${encodeURIComponent(adminAppState.status)}&scholarship_id=${encodeURIComponent(adminAppState.scholarship_id)}&q=${encodeURIComponent(adminAppState.q)}`;
  const tabs = ["All", ...STATUSES];

  shell("#/admin/applications", `<div class="spread"><h1>${esc(t("Applications"))}</h1>
    <a class="btn ok" href="${exportUrl}" download="applications_report.csv">⬇ ${esc(t("Export CSV"))}</a></div>
  <div class="tabs">${tabs.map(s => `<a class="${s === adminAppState.status ? "on" : ""}" data-act="queue" data-id="${s}">${esc(t(s))}</a>`).join("")}</div>
  <div class="card"><form id="aapp_form" class="filter-bar">
    <input id="aapp_q" class="grow" placeholder="Search student, email or scholarship" value="${esc(adminAppState.q)}">
    <select id="aapp_sch" style="width:210px"><option value="">All scholarships</option>${schs.map(s => `<option value="${s.id}" ${String(s.id) === String(adminAppState.scholarship_id) ? "selected" : ""}>${esc(s.name)}</option>`).join("")}</select>
    <select id="aapp_sort" style="width:170px">
      <option value="score" ${adminAppState.sort === "score" ? "selected" : ""}>Sort: Best match</option>
      <option value="amount" ${adminAppState.sort === "amount" ? "selected" : ""}>Sort: Highest amount</option>
      <option value="newest" ${adminAppState.sort === "newest" ? "selected" : ""}>Sort: Newest</option>
      <option value="oldest" ${adminAppState.sort === "oldest" ? "selected" : ""}>Sort: Oldest</option>
    </select>
    <button class="btn p">${esc(t("Search"))}</button>
    <button type="button" class="btn" id="aapp_reset">${esc(t("Reset"))}</button>
  </form></div>
  <div class="card tw">${list.length ? `<table>
    <tr><th>Student</th><th>Scholarship</th><th>Match</th><th>Documents</th><th>Status</th><th>Submitted</th><th></th></tr>
    ${list.map(a => `<tr>
      <td><b>${esc(a.student.name)}</b><div class="muted">${esc(a.student.email)}</div></td>
      <td>${esc(a.scholarship)}<div class="muted">${money(a.amount)}</div></td>
      <td><span class="score">${a.match_score}%</span></td>
      <td>${Object.entries(a.documents).map(([k, v]) => `<div>${esc(label(k))} ${badge(v)}</div>`).join("") || "-"}</td>
      <td>${badge(a.status)}${a.reapply_count ? `<div><span class="badge b-info">Re-applied</span></div>` : ""}</td>
      <td>${date(a.submitted_at)}</td>
      <td class="right"><button class="btn sm p" data-act="reviewapp" data-id="${a.application_id}">${esc(t("Open"))}</button></td>
    </tr>`).join("")}</table>` : `<div class="empty">No matching applications.</div>`}</div>`);

  const sync = () => { adminAppState.q = val("aapp_q"); adminAppState.scholarship_id = $("#aapp_sch").value; adminAppState.sort = $("#aapp_sort").value; pageAdminApps(); };
  $("#aapp_form").onsubmit = e => { e.preventDefault(); sync(); };
  $("#aapp_sch").onchange = sync;
  $("#aapp_sort").onchange = sync;
  $("#aapp_reset").onclick = () => { Object.assign(adminAppState, { q: "", scholarship_id: "", sort: "score" }); pageAdminApps(); };
}

async function adminAppDetail(id) {
  const a = await get("/api/approval/" + id);
  const p = a.personal_info || {}, ac = a.academic_info || {}, open = ["Submitted", "Under Review"].includes(a.status);
  const docDetails = a.document_details || [];

  const docsHtml = docDetails.length ? `<table><tr><th>Document</th><th>File</th><th>Status</th><th></th></tr>
    ${docDetails.map(d => `<tr>
      <td><b>${esc(label(d.doc_type))}</b></td>
      <td>${d.uploaded ? esc(d.filename) : '<span class="muted">Not uploaded</span>'}</td>
      <td>${badge(d.status)}${d.remarks ? `<div class="muted">${esc(d.remarks)}</div>` : ""}</td>
      <td class="right" style="white-space:nowrap">
        ${d.uploaded ? `<button class="btn sm" data-act="previewsheetdoc" data-docid="${d.document_id}" data-appid="${id}">${esc(t("Preview"))}</button> ` : ""}
        ${d.uploaded && d.status === "Pending" ? `<button class="btn sm ok" data-act="sheetverify" data-docid="${d.document_id}" data-appid="${id}">${esc(t("Verify"))}</button> <button class="btn sm bad" data-act="sheetreject" data-docid="${d.document_id}" data-appid="${id}">${esc(t("Reject"))}</button>` : ""}
        ${d.uploaded && d.status !== "Pending" ? `<button class="btn sm warn" data-act="sheetreopen" data-docid="${d.document_id}" data-appid="${id}">${esc(t("Re-open"))}</button>` : ""}
      </td>
    </tr>`).join("")}</table>` : '<span class="muted">No documents required.</span>';

  openModal(`<div class="spread"><h2>${esc(a.scholarship)}</h2><button class="btn sm" data-act="closemodal">${esc(t("Close"))}</button></div>
  <div>${badge(a.status)} · ${money(a.amount)} · <span class="score">${a.match_score}% match</span></div>
  <div class="grid g2" style="margin-top:12px">
    <div><h3>Student</h3><div><b>${esc(a.student.name)}</b><div class="muted">${esc(a.student.email)}</div>
      <div class="muted">Category: ${esc(p.category || "-")} · Gender: ${esc(p.gender || "-")} · State: ${esc(p.state || "-")}<br>Income: ${money(p.family_income)} · Disability: ${p.has_disability ? "Yes" : "No"}<br>
      ${esc(ac.education_level || "-")} · ${esc(ac.course || "-")} · ${ac.percentage ?? "-"}%</div></div></div>
    <div><h3>Eligibility re-check ${badge(a.eligibility.eligible ? "eligible" : "not_eligible")}</h3>${reasons(a.eligibility.reasons)}</div>
  </div>
  <h3 style="margin-top:12px">Documents</h3>${docsHtml}
  ${open && a.approval_blockers.length ? `<div class="alert a-warn" style="margin-top:10px"><b>Cannot approve yet:</b>${reasons(a.approval_blockers)}</div>` : ""}
  <h3 style="margin-top:12px">History</h3><ul class="timeline">${a.history.map(h => `<li><b>${esc(h.status)}</b> <span class="muted">${datetime(h.changed_at)}</span><div class="muted">${esc(h.note || "")}</div></li>`).join("")}</ul>
  ${open ? `<label>Remarks (required to reject)</label><textarea id="d_rem" rows="2"></textarea>
    <div id="d_err" class="alert a-bad" style="display:none;margin-top:8px"></div>
    <div class="row" style="margin-top:10px">
      ${a.status === "Submitted" ? `<button class="btn" data-act="startreview" data-id="${id}">Start review</button>` : ""}
      <button class="btn ok" data-act="decide" data-id="${id}" data-v="approve" ${a.approval_blockers.length ? "disabled" : ""}>${esc(t("Approve"))}</button>
      <button class="btn bad" data-act="decide" data-id="${id}" data-v="reject">${esc(t("Reject"))}</button>
    </div>`
    : `<div class="alert a-info" style="margin-top:10px">Decision is final. ${esc(a.remarks || "")}</div>`}`, true);
}

/* ---------- admin: students management ---------- */
async function pageAdminStudents() {
  let list = await get("/api/admin/students" + (adminStuState.q ? "?q=" + encodeURIComponent(adminStuState.q) : ""));
  list.sort((a, b) => {
    if (adminStuState.sort === "name") return (a.name || "").localeCompare(b.name || "");
    if (adminStuState.sort === "pct") return (b.profile_percent || 0) - (a.profile_percent || 0);
    if (adminStuState.sort === "apps") return (b.application_count || 0) - (a.application_count || 0);
    return b.id - a.id;
  });

  shell("#/admin/students", `<h1>${esc(t("Students"))} (${list.length})</h1>
  <div class="card"><form id="astu_form" class="filter-bar">
    <input id="astu_q" class="grow" placeholder="Search name, email, category or state" value="${esc(adminStuState.q)}">
    <select id="astu_sort" style="width:180px">
      <option value="newest" ${adminStuState.sort === "newest" ? "selected" : ""}>Sort: Newest joined</option>
      <option value="name" ${adminStuState.sort === "name" ? "selected" : ""}>Sort: Name A–Z</option>
      <option value="pct" ${adminStuState.sort === "pct" ? "selected" : ""}>Sort: Profile %</option>
      <option value="apps" ${adminStuState.sort === "apps" ? "selected" : ""}>Sort: Applications</option>
    </select>
    <button class="btn p">${esc(t("Search"))}</button>
    <button type="button" class="btn" id="astu_reset">${esc(t("Reset"))}</button>
  </form></div>
  <div class="card tw">${list.length ? `<table>
    <tr><th>Student</th><th>Category / State</th><th>Academic &amp; Income</th><th>Profile</th><th>Docs</th><th>Apps</th><th></th></tr>
    ${list.map(s => `<tr>
      <td><b>${esc(s.name)}</b><div class="muted">${esc(s.email)}</div></td>
      <td>${esc(s.category || "-")}<div class="muted">${esc(s.state || "-")}</div></td>
      <td>${esc(s.education_level || "-")} · ${s.percentage != null ? `${s.percentage}%` : "-"}<div class="muted">${money(s.family_income)}</div></td>
      <td><b>${s.profile_percent}%</b><div class="bar" style="width:80px;margin-top:4px"><i style="width:${s.profile_percent}%"></i></div></td>
      <td>${s.verified_docs}/${s.document_count} verified</td>
      <td>${s.application_count}</td>
      <td class="right"><button class="btn sm p" data-act="viewstudent" data-id="${s.id}">View profile</button></td>
    </tr>`).join("")}</table>` : '<div class="empty">No students found.</div>'}</div>`);

  const sync = () => { adminStuState.q = val("astu_q"); adminStuState.sort = $("#astu_sort").value; pageAdminStudents(); };
  $("#astu_form").onsubmit = e => { e.preventDefault(); sync(); };
  $("#astu_sort").onchange = sync;
  $("#astu_reset").onclick = () => { Object.assign(adminStuState, { q: "", sort: "newest" }); pageAdminStudents(); };
}

async function openStudentDetail(id) {
  const d = await get("/api/admin/students/" + id);
  const s = d.student, p = d.personal_info || {}, a = d.academic_info || {};
  openModal(`<div class="spread"><div><h2>${esc(s.name)}</h2><div class="muted">${esc(s.email)} · Joined ${date(s.created_at)}</div></div>
    <button class="btn sm" data-act="closemodal">${esc(t("Close"))}</button></div>
  <div style="margin:10px 0"><b>Profile completeness: ${d.completeness.percent}%</b><div class="bar ${d.completeness.percent === 100 ? "ok" : "warn"}" style="margin-top:4px"><i style="width:${d.completeness.percent}%"></i></div></div>
  <div class="grid g2">
    <div class="card"><h3>Personal</h3><div class="muted">DOB: ${date(p.dob)} · Gender: ${esc(p.gender || "-")}<br>Category: ${esc(p.category || "-")} · State: ${esc(p.state || "-")}<br>Income: ${money(p.family_income)} · Phone: ${esc(p.phone || "-")}<br>Disability: ${p.has_disability ? "Yes" : "No"}</div></div>
    <div class="card"><h3>Academic</h3><div class="muted">Level: ${esc(a.education_level || "-")}<br>Institution: ${esc(a.institution || "-")}<br>Course: ${esc(a.course || "-")} · Year: ${esc(a.current_year ?? "-")}<br>Percentage: ${a.percentage != null ? `${a.percentage}%` : "-"}</div></div>
  </div>
  <h3>Documents (${d.documents.length})</h3>
  ${d.documents.length ? `<table><tr><th>Type</th><th>File</th><th>Status</th><th></th></tr>${d.documents.map(doc => `<tr>
    <td>${esc(label(doc.doc_type))}</td><td>${esc(doc.filename)}</td><td>${badge(doc.status)}</td>
    <td class="right"><a class="btn sm" href="/api/verification/${doc.id}/file" target="_blank" rel="noopener">Open</a></td></tr>`).join("")}</table>` : '<p class="muted">No documents uploaded.</p>'}
  <h3 style="margin-top:12px">Applications (${d.applications.length})</h3>
  ${d.applications.length ? `<table><tr><th>Scholarship</th><th>Amount</th><th>Score</th><th>Status</th></tr>${d.applications.map(ap => `<tr>
    <td>${esc(ap.scholarship)}</td><td>${money(ap.amount)}</td><td>${ap.match_score}%</td><td>${badge(ap.status)}</td></tr>`).join("")}</table>` : '<p class="muted">No applications submitted.</p>'}
  <h3 style="margin-top:12px">Recent Activity Logs</h3>
  ${d.recent_logs.length ? `<ul class="timeline">${d.recent_logs.slice(0, 8).map(l => `<li><b>${esc(label(l.action))}</b> <span class="muted">${datetime(l.created_at)}</span><div class="muted">${esc(l.details || "")}</div></li>`).join("")}</ul>` : '<p class="muted">No logs recorded yet.</p>'}`, true);
}

/* ---------- admin: admin list + create admin ---------- */
async function pageAdminAdmins() {
  const admins = await get("/api/admin/admins");
  shell("#/admin/admins", `<div class="spread"><h1>${esc(t("Admins"))} (${admins.length})</h1>
    <button class="btn p" id="btn_new_admin">+ Create admin</button></div>
  <div class="card tw"><table>
    <tr><th>Name</th><th>Email</th><th>Created</th><th>Last Sign-in</th><th>Total Actions</th></tr>
    ${admins.map(a => `<tr>
      <td><b>${esc(a.name)}</b>${a.id === user.id ? ` <span class="badge b-info">You</span>` : ""}</td>
      <td>${esc(a.email)}</td>
      <td>${date(a.created_at)}</td>
      <td>${a.last_login ? datetime(a.last_login) : "-"}</td>
      <td>${a.actions_count}</td>
    </tr>`).join("")}
  </table></div>`);

  $("#btn_new_admin").onclick = () => {
    openModal(`<div class="spread"><h2>Create new admin account</h2><button class="btn sm" data-act="closemodal">${esc(t("Close"))}</button></div>
      <form id="naForm">
        ${field("na_name", "Full name", "")}
        ${field("na_email", "Email", "", "email")}
        ${field("na_pw", "Password (min 8 characters)", "", "password")}
        ${field("na_pw2", "Confirm password", "", "password")}
        <div id="na_err" class="alert a-bad" style="display:none;margin-top:10px"></div>
        <div class="row" style="margin-top:14px">
          <button class="btn p">Create admin</button>
          <button type="button" class="btn" data-act="closemodal">${esc(t("Cancel"))}</button>
        </div>
      </form>`);
    $("#naForm").onsubmit = async e => {
      e.preventDefault();
      const box = $("#na_err"); box.style.display = "none";
      try {
        if ($("#na_pw").value !== $("#na_pw2").value) throw new Error("Passwords do not match");
        await post("/api/admin/admins", { name: val("na_name"), email: val("na_email"), password: $("#na_pw").value });
        closeModal();
        toast("Admin account created");
        pageAdminAdmins();
      } catch (err) {
        box.textContent = err.message;
        box.style.display = "block";
      }
    };
  };
}

/* ---------- admin: activity logs ---------- */
async function pageAdminLogs() {
  const qs = new URLSearchParams();
  if (adminLogState.q) qs.set("q", adminLogState.q);
  if (adminLogState.action) qs.set("action", adminLogState.action);
  if (adminLogState.role) qs.set("role", adminLogState.role);
  const data = await get("/api/admin/logs?" + qs.toString());
  const exportUrl = "/api/admin/logs/export?" + qs.toString();

  shell("#/admin/logs", `<div class="spread"><h1>Activity Logs (${data.total})</h1>
    <a class="btn ok" href="${exportUrl}" download="activity_logs.csv">⬇ ${esc(t("Export CSV"))}</a></div>
  <div class="card"><form id="alog_form" class="filter-bar">
    <input id="alog_q" class="grow" placeholder="Search email, action or details" value="${esc(adminLogState.q)}">
    <select id="alog_act" style="width:200px">${opts(data.actions || [], adminLogState.action, "All actions")}</select>
    <select id="alog_role" style="width:140px">${opts(["student", "admin", "system"], adminLogState.role, "All roles")}</select>
    <button class="btn p">${esc(t("Search"))}</button>
    <button type="button" class="btn" id="alog_reset">${esc(t("Reset"))}</button>
  </form></div>
  <div class="card tw">${data.logs.length ? `<table>
    <tr><th>Timestamp</th><th>Actor</th><th>Action</th><th>Entity</th><th>Details</th></tr>
    ${data.logs.map(l => `<tr>
      <td style="white-space:nowrap">${datetime(l.created_at)}</td>
      <td>${esc(l.actor_email || "-")}${l.actor_role ? ` <div>${badge(l.actor_role)}</div>` : ""}</td>
      <td><code>${esc(l.action)}</code></td>
      <td>${l.entity_type ? `${esc(l.entity_type)}${l.entity_id ? ` #${l.entity_id}` : ""}` : "-"}</td>
      <td>${esc(l.details || "")}</td>
    </tr>`).join("")}</table>` : '<div class="empty">No logs match your filter.</div>'}</div>`);

  const sync = () => { adminLogState.q = val("alog_q"); adminLogState.action = $("#alog_act").value; adminLogState.role = $("#alog_role").value; pageAdminLogs(); };
  $("#alog_form").onsubmit = e => { e.preventDefault(); sync(); };
  $("#alog_act").onchange = sync;
  $("#alog_role").onchange = sync;
  $("#alog_reset").onclick = () => { Object.assign(adminLogState, { q: "", action: "", role: "" }); pageAdminLogs(); };
}

/* ---------- global events ---------- */
document.addEventListener("click", async e => {
  const el = e.target.closest("[data-act]");
  if (!el) return;
  const a = el.dataset.act, id = el.dataset.id;

  if (a === "closemodal") { if (el.classList.contains("overlay") && e.target !== el) return; closeModal(); return; }
  if (a === "togglelang") { lang = lang === "ta" ? "en" : "ta"; localStorage.setItem("sm_lang", lang); route(); return; }
  if (a === "changepw") { openChangePasswordModal(); return; }
  if (a === "notifications") { openNotificationsModal(); return; }
  if (a === "readallnotif") { await post("/api/notifications/read-all"); unreadNotifs = 0; openNotificationsModal(); return; }
  if (a === "opennotif") {
    await post(`/api/notifications/${id}/read`);
    closeModal();
    await refreshMeta();
    const lnk = el.dataset.link;
    if (lnk && lnk.startsWith("#/")) location.hash = lnk;
    else route();
    return;
  }
  if (a === "logout") { e.preventDefault(); await post("/api/logout"); user = null; bookmarkSet.clear(); unreadNotifs = 0; location.hash = "#/login"; return; }
  if (a === "sortrec") return pageHome(id);
  if (a === "bookmark") {
    const sid = Number(id);
    if (bookmarkSet.has(sid)) {
      if (await act(() => del("/api/bookmarks/" + sid), "Removed from saved")) { bookmarkSet.delete(sid); route(); }
    } else {
      if (await act(() => post("/api/bookmarks/" + sid), "Saved scholarship")) { bookmarkSet.add(sid); route(); }
    }
    return;
  }
  if (a === "apply") {
    if (!confirm("Submit your application?")) return;
    const r = await act(() => post(`/api/applications/${id}/submit`), "Application submitted!");
    if (r) location.hash = "#/applications"; else route();
    return;
  }
  if (a === "previewowndoc") {
    const url = `/api/documents/${id}/view`;
    openModal(`<div class="spread"><h2>${esc(el.dataset.name)}</h2><div class="row"><a class="btn sm" href="/api/documents/${id}/download">Download</a><button class="btn sm" data-act="closemodal">${esc(t("Close"))}</button></div></div>
      <div style="margin-top:10px">${renderPreviewBody(url, el.dataset.name, el.dataset.mime)}</div>`, true);
    return;
  }
  if (a === "deldoc") {
    if (confirm("Delete this document?") && await act(() => del("/api/documents/" + id), "Deleted")) pageDocuments();
    return;
  }
  if (a === "trackapp") return trackApp(id);
  if (a === "withdraw") {
    const msg = el.dataset.reapplied === "1"
      ? "You already used your re-apply chance. Withdrawing now is permanent. Continue?"
      : "Withdraw this application? You will have 1 chance to re-apply before the deadline.";
    if (!confirm(msg)) return;
    if (await act(() => post(`/api/applications/${id}/withdraw`, { reason: val("w_reason") }), "Application withdrawn")) { closeModal(); pageApplications(); }
    return;
  }
  if (a === "newsch") return schForm();
  if (a === "editsch") return schForm(id);
  if (a === "delsch") {
    if (!confirm("Delete this scholarship?")) return;
    if (await act(() => del("/api/admin/scholarships/" + id), "Scholarship deleted")) pageAdminScholarships();
    return;
  }
  if (a === "docfilter") { adminDocState.status = id; return pageAdminDocs(); }
  if (a === "previewadmindoc") {
    const doc = cachedAdminDocs.find(x => String(x.id) === String(id));
    if (doc) openAdminDocPreview(doc, () => pageAdminDocs());
    return;
  }
  if (a === "verifydoc") { if (await act(() => post("/api/verification/" + id, { action: "verify" }), "Document verified")) pageAdminDocs(); return; }
  if (a === "rejectdoc") { openRejectDocModal(id, () => pageAdminDocs()); return; }
  if (a === "reopendoc") { if (await act(() => post("/api/verification/" + id, { action: "reopen" }), "Document re-opened as Pending")) pageAdminDocs(); return; }

  if (a === "previewsheetdoc") {
    const docId = el.dataset.docid, appId = el.dataset.appid;
    const all = await get("/api/verification/all");
    const doc = all.find(x => String(x.id) === String(docId));
    if (doc) openAdminDocPreview(doc, () => { adminAppDetail(appId); pageAdminApps(); });
    return;
  }
  if (a === "sheetverify") {
    if (await act(() => post("/api/verification/" + el.dataset.docid, { action: "verify" }), "Document verified")) {
      adminAppDetail(el.dataset.appid); pageAdminApps();
    }
    return;
  }
  if (a === "sheetreject") {
    openRejectDocModal(el.dataset.docid, () => { adminAppDetail(el.dataset.appid); pageAdminApps(); });
    return;
  }
  if (a === "sheetreopen") {
    if (await act(() => post("/api/verification/" + el.dataset.docid, { action: "reopen" }), "Document re-opened")) {
      adminAppDetail(el.dataset.appid); pageAdminApps();
    }
    return;
  }

  if (a === "queue") return pageAdminApps(id);
  if (a === "reviewapp") return adminAppDetail(id);
  if (a === "startreview") {
    if (await act(() => post(`/api/approval/${id}/review`), "Review started")) { adminAppDetail(id); pageAdminApps(); }
    return;
  }
  if (a === "decide") {
    const v = el.dataset.v, rem = val("d_rem"), errEl = $("#d_err");
    if (v === "reject" && !rem) {
      if (errEl) { errEl.textContent = "Please enter a rejection reason in Remarks above."; errEl.style.display = "block"; }
      else toast("A reason is required to reject", true);
      return;
    }
    if (errEl) errEl.style.display = "none";
    if (await act(() => post(`/api/approval/${id}/decide`, { decision: v, remarks: rem }), v === "approve" ? "Application approved" : "Application rejected")) {
      closeModal();
      pageAdminApps();
    }
    return;
  }
  if (a === "viewstudent") return openStudentDetail(id);
});

/* ---------- router ---------- */
async function route() {
  closeModal();
  const h = location.hash || "#/";
  const [, p1, p2] = h.match(/^#\/([^/]*)\/?(.*)$/) || [];
  if (user === null) await loadUser();
  if (!user) {
    const m = p1 === "register" ? "register" : p1 === "forgot" ? "forgot" : "login";
    return authPage(m);
  }
  if (p1 === "login" || p1 === "register" || p1 === "forgot" || !p1) {
    return location.hash = user.role === "admin" ? "#/admin" : "#/home";
  }
  const adminOnly = p1 === "admin";
  if ((adminOnly && user.role !== "admin") || (!adminOnly && user.role === "admin")) {
    return location.hash = user.role === "admin" ? "#/admin" : "#/home";
  }
  try {
    if (p1 === "home") await pageHome();
    else if (p1 === "scholarships") await pageScholarships();
    else if (p1 === "scholarship") await pageScholarship(+p2);
    else if (p1 === "what-if") await pageWhatIf();
    else if (p1 === "profile") await pageProfile();
    else if (p1 === "documents") await pageDocuments();
    else if (p1 === "applications") await pageApplications();
    else if (p1 === "admin") {
      if (!p2) await pageAdmin();
      else if (p2 === "scholarships") await pageAdminScholarships();
      else if (p2 === "documents") await pageAdminDocs();
      else if (p2 === "applications") await pageAdminApps();
      else if (p2 === "students") await pageAdminStudents();
      else if (p2 === "admins") await pageAdminAdmins();
      else if (p2 === "logs") await pageAdminLogs();
      else location.hash = "#/admin";
    } else location.hash = user.role === "admin" ? "#/admin" : "#/home";
  } catch (err) {
    shell("", `<div class="card alert a-bad">${esc(err.message)}</div>`);
  }
}

window.addEventListener("hashchange", route);
route();
