# FundMyFuture — Scholarship Eligibility & Recommendation Platform

**FundMyFuture** is a full-stack web application designed to help students discover scholarships, check their eligibility, receive personalized scholarship recommendations, upload required documents, and track their applications.

The platform provides a centralized scholarship management system with separate Student and Admin portals, automated eligibility verification, document validation, and application tracking.

Built using **Python Flask, SQLite, REST APIs, HTML, CSS, and JavaScript**.

---

## 🚀 Project Overview

FundMyFuture simplifies the scholarship application process by connecting students with suitable scholarship opportunities based on their academic performance, personal information, financial background, and eligibility criteria.

The application consists of:
- A Student Portal for scholarship discovery and applications.
- An Admin Portal for scholarship and application management.
- A Flask REST API backend.
- An SQLite database for data storage and management.
- 17 independent functional modules implemented using Flask Blueprints.

---

## ⚙️ Technology Stack

| Component | Technologies |
|---|---|
| Backend | Python, Flask |
| Frontend | HTML, CSS, JavaScript |
| Database | SQLite |
| Architecture | REST API, Flask Blueprints |
| Authentication | Session-based authentication |
| Document Management | PDF, PNG, JPG uploads |

---

## 📥 Installation & Setup

### 1. Clone the Repository

```bash
git clone https://github.com/Vathsan-29/infinix-Techtrio-project.git
cd infinix-Techtrio-project
```

### 2. Install Dependencies

```bash
pip install -r requirements.txt
```

### 3. Initialize the Database

```bash
python seed.py
```

This initializes the SQLite database, creates the required tables, generates a default administrator account, and inserts sample scholarship data.

**Default Admin Credentials:**
- Email: `admin@example.com`
- Password: `Admin@12345`

Change the default password after signing in.

### 4. Run the Application

```bash
python app.py
```

### 5. Access the Application

Open your browser:

```text
http://127.0.0.1:5000/app
```

---

## ✨ Key Features

### 🎓 Student Portal
- Student registration and secure login.
- Forgot Password and Change Password functionality.
- Personal and academic profile management.
- Profile completeness indicator.
- Personalized scholarship recommendations.
- Automated scholarship eligibility checking.
- Scholarship search, filtering, and sorting.
- Scholarship bookmarking and saved scholarships.
- Eligibility gap analysis.
- Interactive What-If eligibility simulator.
- Scholarship deadline reminders.
- Document upload, preview, and deletion.
- Application submission and tracking.
- Application withdrawal and one-time reapplication.
- In-app notifications.
- English and Tamil language support.

### 🛡️ Admin Portal
- Admin authentication and dashboard.
- Scholarship creation, editing, and management.
- Scholarship eligibility criteria configuration.
- Required document management.
- Student directory and profile inspection.
- Document verification and rejection.
- Application review and approval management.
- Application status tracking.
- CSV export functionality.
- Admin account management.
- Database activity logs.
- Application statistics and dashboard charts.

---

## 🧩 Project Architecture

The application is organized into 17 independent functional modules using Flask Blueprints.

| No. | Module | Description |
|---|---|---|
| 1 | Student Registration | Student account creation |
| 2 | Login & Passwords | Authentication and password recovery |
| 3 | Personal Information | Personal profile management |
| 4 | Academic Information | Academic details management |
| 5 | Scholarship Listing | Scholarship browsing and filtering |
| 6 | Scholarship Administration | Scholarship management |
| 7 | Eligibility Criteria Setup | Eligibility configuration |
| 8 | Eligibility Verification | Student eligibility validation |
| 9 | Scholarship Matching | Personalized scholarship matching |
| 10 | Recommendation Display | Scholarship recommendations |
| 11 | Document Upload | Student document management |
| 12 | Document Verification | Admin document verification |
| 13 | Application Submission | Scholarship application submission |
| 14 | Application Tracking | Application progress tracking |
| 15 | Application Approval | Admin application review |
| 16 | Admin Dashboard | Administrative analytics |
| 17 | Notifications & Management | Notifications, bookmarks, users, and logs |

---

## 🗄️ Database Management

FundMyFuture uses **SQLite** as its database.

The database includes 14 tables supporting:
- Student accounts and profiles.
- Academic information.
- Scholarship records.
- Eligibility criteria.
- Scholarship applications.
- Uploaded documents.
- Document verification.
- Application status history.
- Notifications.
- Bookmarks.
- Password reset records.
- Admin activity logs.

---

## 🔐 Security & Validation

- Session-based user authentication.
- Role-based access for students and administrators.
- Password management and recovery.
- File type validation using file signatures.
- Maximum document upload size of 2 MB.
- Randomized uploaded file names.
- Verification restrictions for protected documents.
- Application approval validation.
- Audit logging for important system activities.

**Production Security:** Configure a secure `SECRET_KEY` using environment variables. Never commit passwords, API keys, or sensitive credentials to GitHub.

---

## 🧪 Testing

### Smoke Test

```bash
python test_flow.py
```

### Full Integration Test Suite

```bash
python -m unittest discover -s tests -v
```

### Create an Admin Account

```bash
flask --app app create-admin
```

---

## 🎯 Project Objective

The primary objective of **FundMyFuture** is to make scholarship discovery and application management easier, faster, and more accessible for students.

By combining automated eligibility verification, personalized scholarship recommendations, document management, and application tracking, the platform provides a streamlined scholarship management experience for both students and administrators.

---

## 👥 Project Information

**Project Name:** FundMyFuture

**Project Category:** Full-Stack Web Application

**Domain:** Education & Scholarship Management

**Repository:** https://github.com/Vathsan-29/infinix-Techtrio-project

---

*FundMyFuture — Empowering Students. Connecting Opportunities. Building Futures.*
