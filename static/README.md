# ScholarMatch Frontend

Plain HTML/CSS/JS single-page app (no build step). It talks to the Flask backend through `/api/...`.

## Option A: served by the backend (simplest)
Copy this folder's files into the backend's `static/` folder, run `python app.py`, open http://127.0.0.1:5000/app
(for this option, change the two links in index.html back to `/static/style.css` and `/static/app.js`).

## Option B: run separately
1. Start the backend: `python seed.py && python app.py` (port 5000).
2. In this folder: `python serve.py` then open http://127.0.0.1:8000
   serve.py hosts the files and forwards `/api/*` to the backend, so login cookies work.
Admin login: admin@example.com / Admin@12345
