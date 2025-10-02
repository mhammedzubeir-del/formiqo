```markdown
# Formiqo — Local Demo Single-Page Application

This repository includes a single-page application (SPA) demo of an Order Management System (OMS) called "Formiqo". It is intentionally self-contained and uses the browser's Local Storage as its database. The goal is to showcase a broad set of features suitable for an OMS while keeping everything client-side for easy testing.

Important: This is a browser-only demo. No server components. All data is stored in your browser's Local Storage and will be lost if you clear site data.

## Included Files
- `index.html` — The main SPA page (Tailwind CSS via CDN). Contains UI layout and modal placeholders.
- `app.js` — The application logic (vanilla JavaScript). Handles auth, persistence, CRUD, document generation, multi-language, dashboard, and audit logging.
- `README.md` — This file.

## Features Implemented (Demo)
- Multi-user authentication with role-based access (Admin, Manager, User, Viewer).
- Password hashing in the browser using bcryptjs (demo-only; do not use for production).
- Session management with inactivity timeout (auto-logout).
- LocalStorage-backed persistence for users, customers, suppliers, materials, orders, settings, and audit logs.
- Dashboard with simple charts (Chart.js) and metrics.
- CRUD for customers, suppliers, materials, and orders (order creation wizard).
- Order lifecycle statuses (Inquiry → Quotation → Confirmed → ...).
- Document generation for Price Offers (Quotations) and Purchase Orders (printable).
- Multi-language toggle (English / Arabic) and automatic RTL support.
- Audit logging of user actions (stored in Local Storage).
- Demo seed data initialized on first load.

## How to Run
1. Open `index.html` in a modern browser (Chrome/Edge/Firefox/Safari).
2. Sign in using one of the demo users:
   - admin / admin123 (Admin)
   - manager / manager123 (Manager)
   - user / user123 (User)
   - viewer / view123 (Viewer)
3. Or continue as guest with limited access.

## Notes & Limitations
- This demo intentionally simplifies many complex enterprise features described in a full specification. The focus is on a functional, client-only prototype that demonstrates how modules and interactions could work.
- Security: bcryptjs runs in the browser for demo convenience—do not use this approach for production authentication.
- No server, no synchronization, no backups — everything lives in your browser's Local Storage.
- Document generation uses a simple printable HTML window; there is no PDF engine.

## Next Steps (Suggestions)
- Add import/export (JSON/CSV) utilities for data migration.
- Enhance document templates and add PDF generation (via a server or client-side library).
- Implement more granular permissions and admin user management UI.
- Replace demo auth with a proper server-backed authentication and encrypted storage.
- Add PWA capabilities (service worker) for offline sync.

Enjoy exploring the Formiqo local demo!
```