# Security Specification & Payload-First TDD

## 1. Data Invariants
1. **PII Isolation**: User `email` is stored exclusively inside `/users/{userId}` and readable only by the owning user or verified admin (`chandra.oms@gmail.com` with `email_verified == true` or existing `/classRoles/{uid}` with `role == 'admin'`).
2. **No Self-Assigned Privileges**: Students cannot create or modify their own role in `/classRoles/{userId}` to become `cr` or `admin`. Only the verified Admin can assign `cr` or `admin` roles.
3. **CR Broadcast Integrity**: Only verified `cr` or `admin` users can create, update, pin, or delete official `/announcements/{announcementId}` documents.
4. **Shared Academic Calendar Integrity**: Only verified `cr` or `admin` users can modify `/classConfig`, `/subjects`, `/scheduleSlots`, and `/cancellations` (mass bunk events).
5. **Personal Attendance Isolation**: A student can only read, list, create, update, or delete their own `/users/{userId}/attendance/{recordId}`, `/subjectBaselines/{subjectId}`, and `/meta/{metaId}` documents.
6. **Mass Bunk Validity**: Cancellation events must have a valid `YYYY-MM-DD` date, bounded string fields, allowed `reason` enum, and `createdAt == request.time`.
7. **Server Timestamps & Strict Keys**: Every write validates exact required/allowed keys (`hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update) and enforces `request.time` timestamps.

## 2. The "Dirty Dozen" Attack Payloads
1. **Self-Promote to CR**: Student creates `/classRoles/{ownUid}` with `{ role: "cr", ... }` -> DENIED.
2. **Spoofed Admin Email**: Attacker with `email: "chandra.oms@gmail.com"` and `email_verified: false` attempts admin write -> DENIED.
3. **Shadow Field Injection on Announcement**: CR creates announcement with extra field `{ isOfficialOverride: true }` -> DENIED.
4. **Student Posts Official Announcement**: Regular student attempts `create` on `/announcements/a1` -> DENIED.
5. **Cross-User Attendance Read**: Student A attempts `get` or `list` on `/users/studentB/attendance` -> DENIED.
6. **Cross-User PII Read**: Student A attempts `get` on `/users/studentB` to steal email -> DENIED.
7. **ID Poisoning**: Attacker writes to `/subjects/<200-char-junk-id>` -> DENIED by `isValidId()`.
8. **Fake Author UID in Chat**: Student A creates `/chatMessages/m1` with `authorId: "studentB"` -> DENIED.
9. **Client-Spoofed Timestamp**: CR creates cancellation with `createdAt: Timestamp(2020-01-01)` -> DENIED (`!= request.time`).
10. **Invalid Attendance Status**: Student writes `{ status: "mass_bunk_hack" }` to personal attendance -> DENIED (only `"present"` or `"absent"`).
11. **Value Poisoning on Subject Update**: CR updates subject `name` to a 5000-char string -> DENIED by `isValidSubject()`.
12. **Orphan Schedule Slot**: CR creates `/scheduleSlots/s1` referencing a non-existent `subjectId` -> DENIED by `exists()`.
