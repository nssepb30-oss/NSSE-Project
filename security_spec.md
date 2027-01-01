# Security Specification — Nawaz Sharif School Of Eminence Pindi Bhattian Girls Campus ERP

## 1. Data Invariants
1. All document IDs match `^[a-zA-Z0-9_\-]+$` and are bounded to 128 characters.
2. Every collection enforces strict `keys().hasAll(...)` and `keys().hasOnly(...)` on create, and explicit `affectedKeys().hasOnly(...)` or schema validation on update.
3. No plaintext passwords are ever stored or logged in Firestore or server memory. Passwords are salted and hashed with `scrypt` on the Express server.
4. Uploaded images in `media_assets` are strictly constrained to `image/jpeg`, `image/jpg`, or `image/png` with `dataUrl.size() <= 550000`.
5. `audit_logs` are append-only (no update/delete by non-admins).
6. Google Auth emails must be verified (`email_verified == true`). Admin privileges require verified allowlisted email (`nssepb30@gmail.com` or `nssepb@gmail.com`) or existence in `/admins/{uid}`.

## 2. The Dirty Dozen Test Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated read of `/students/s1`**: Rejected (no auth).
2. **Unverified email admin spoof** (`email: 'nssepb30@gmail.com'`, `email_verified: false`): Rejected (`isVerified()`).
3. **Shadow field on `/students/s1`** (`isVerified: true`): Rejected (`hasOnly()`).
4. **Oversized document ID** (200-char ID on `/classes/<id>`): Rejected (`isValidId()`).
5. **Invalid image MIME** (`mimeType: 'image/svg+xml'` on `/media_assets/a1`): Rejected (enum check).
6. **Oversized banner payload** (`dataUrl` > 550,000 bytes): Rejected (`size() <= 550000`).
7. **Invalid role enum on `/erp_users/u1`** (`role: 'superadmin'`): Rejected (enum check).
8. **Invalid gender enum on `/students/s1`** (`gender: 'X'`): Rejected (enum check).
9. **Out-of-bounds passing percentage** (`passingPercentage: 150` on `/settings/school`): Rejected (`0..100`).
10. **Negative obtained marks** (`obtainedMarks: -10` on `/marks/m1`): Rejected (`>= 0`).
11. **Invalid timetable period** (`periodNumber: 99` on `/timetables/t1`): Rejected (`1..12`).
12. **Tampering with audit logs** (update/delete on `/audit_logs/l1`): Rejected (`allow update, delete: if false`).
