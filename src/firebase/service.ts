import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import type {
  AdminRequest,
  AdminRequestStatus,
  AdminUserRecord,
  Announcement,
  AttendanceRecord,
  AttendanceStatus,
  CalendarEvent,
  CancellationEvent,
  ChatMessage,
  ChecklistTask,
  ClassConfig,
  ClassMemberRole,
  CrAllowlistEntry,
  ExtraClassSession,
  PersonalTimeBlock,
  Poll,
  PollVote,
  ScheduleSlot,
  Subject,
  SubjectBaseline,
  SubjectResource,
  UserRole,
  WorkspaceAllowlistEntry,
} from '../types/domain';
import {
  BOOTSTRAPPED_ADMIN_EMAILS,
  db,
  handleFirestoreError,
  OperationType,
} from './client';
import { DEFAULT_SLOTS, DEFAULT_SUBJECTS, buildSeedSemesterDates } from '../data/seedData';

function toMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

export function emailToCrAllowId(email: string): string {
  return `cr_${email.trim().toLowerCase().replace(/[^a-z0-9]/g, '_')}`.slice(0, 128);
}

export function emailToWorkspaceAllowId(email: string): string {
  return `ws_${email.trim().toLowerCase().replace(/[^a-z0-9]/g, '_')}`.slice(0, 128);
}

export async function ensureUserDocsOnSignIn(
  user: User
): Promise<{
  role: UserRole;
  rollNo: string;
  displayName: string;
  branch: string;
  year: string;
  onboardingCompleted: boolean;
}> {
  const uid = user.uid;
  const email = (user.email ?? '').toLowerCase();
  const displayName = (user.displayName || email.split('@')[0] || 'Student').slice(0, 100);
  const isBootstrappedAdmin =
    user.emailVerified &&
    (BOOTSTRAPPED_ADMIN_EMAILS as readonly string[]).includes(email);

  let existingDisplayName = displayName;
  let existingRollNo = '';
  let existingBranch = '';
  let existingYear = '';
  let onboardingCompleted = isBootstrappedAdmin;

  const isTransientOffline = (err: unknown): boolean => {
    const msg = err instanceof Error ? err.message : String(err);
    return (
      msg.includes('the client is offline') ||
      msg.includes('unavailable') ||
      msg.includes('Could not reach Cloud Firestore backend')
    );
  };

  try {
    const userRef = doc(db, 'users', uid);
    let snap;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        snap = await getDoc(userRef);
        break;
      } catch (err) {
        if (isTransientOffline(err) && attempt < 2) {
          await new Promise((resolve) => setTimeout(resolve, 1200 * (attempt + 1)));
          continue;
        }
        throw err;
      }
    }
    if (!snap || !snap.exists()) {
      await setDoc(userRef, {
        uid,
        email: email.slice(0, 200),
        displayName,
        rollNo: '',
        branch: isBootstrappedAdmin ? 'Administration' : '',
        year: isBootstrappedAdmin ? 'Admin' : '',
        onboardingCompleted: isBootstrappedAdmin,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const data = snap.data();
      existingDisplayName = String(data.displayName || displayName).slice(0, 100);
      existingRollNo = String(data.rollNo ?? '');
      existingBranch = String(data.branch ?? '');
      existingYear = String(data.year ?? '');
      onboardingCompleted = Boolean(data.onboardingCompleted) || isBootstrappedAdmin;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
  }

  let isAllowlisted = false;
  if (!isBootstrappedAdmin && email) {
    try {
      const qAllow = query(
        collection(db, 'crAllowlist'),
        where('email', '==', email),
        limit(1)
      );
      const allowSnap = await getDocs(qAllow);
      isAllowlisted = !allowSnap.empty;
    } catch {
      isAllowlisted = false;
    }
  }

  let resolvedRole: UserRole = isBootstrappedAdmin
    ? 'admin'
    : isAllowlisted
    ? 'cr'
    : 'student';

  try {
    const roleRef = doc(db, 'classRoles', uid);
    const roleSnap = await getDoc(roleRef);
    if (!roleSnap.exists()) {
      await setDoc(roleRef, {
        uid,
        displayName: existingDisplayName,
        rollNo: existingRollNo,
        role: resolvedRole,
        assignedBy: uid,
        updatedAt: serverTimestamp(),
      });
    } else {
      const storedRole = roleSnap.data().role as UserRole;
      resolvedRole = isBootstrappedAdmin ? 'admin' : storedRole;
      if (isBootstrappedAdmin && storedRole !== 'admin') {
        await updateDoc(roleRef, {
          role: 'admin',
          assignedBy: uid,
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `classRoles/${uid}`);
  }

  // CRs and Admin never need to answer branch & year onboarding prompt
  if (resolvedRole === 'admin' || resolvedRole === 'cr') {
    onboardingCompleted = true;
  }

  return {
    role: resolvedRole,
    rollNo: existingRollNo,
    displayName: existingDisplayName,
    branch: existingBranch,
    year: existingYear,
    onboardingCompleted,
  };
}

export async function updateOwnOnboardingDoc(
  uid: string,
  displayName: string,
  rollNo: string,
  branch: string,
  year: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: displayName.slice(0, 100),
      rollNo: rollNo.slice(0, 32),
      branch: branch.slice(0, 80),
      year: year.slice(0, 32),
      onboardingCompleted: true,
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'classRoles', uid), {
      displayName: displayName.slice(0, 100),
      rollNo: rollNo.slice(0, 32),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function fetchClassSnapshot(uid: string) {
  let config: ClassConfig | null = null;
  let subjects: Subject[] = [];
  let slots: ScheduleSlot[] = [];
  let records: AttendanceRecord[] = [];
  let baselines: Record<string, SubjectBaseline> = {};
  let members: ClassMemberRole[] = [];
  let lastReadAnnouncementMs = 0;

  try {
    const cfgSnap = await getDoc(doc(db, 'classConfig', 'main'));
    if (cfgSnap.exists()) {
      const d = cfgSnap.data();
      config = {
        semesterName: d.semesterName,
        department: d.department,
        institute: d.institute,
        batchSize: d.batchSize,
        startDate: d.startDate,
        endDate: d.endDate,
        thresholdPercent: d.thresholdPercent,
        chatRetentionDays: typeof d.chatRetentionDays === 'number' ? d.chatRetentionDays : 7,
        updatedBy: d.updatedBy,
        updatedAtMs: toMs(d.updatedAt),
      };
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'classConfig/main');
  }

  try {
    const q = query(collection(db, 'subjects'), where('credits', '>=', 0), limit(50));
    const snap = await getDocs(q);
    subjects = snap.docs
      .map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          code: d.code,
          name: d.name,
          faculty: d.faculty,
          credits: d.credits,
          colorKey: d.colorKey,
          createdBy: d.createdBy,
        } as Subject;
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'subjects');
  }

  try {
    const q = query(
      collection(db, 'scheduleSlots'),
      where('dayOfWeek', '>=', 1),
      where('dayOfWeek', '<=', 6),
      limit(150)
    );
    const snap = await getDocs(q);
    slots = snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: docSnap.id,
        dayOfWeek: d.dayOfWeek,
        startTime: d.startTime,
        endTime: d.endTime,
        subjectId: d.subjectId,
        room: d.room,
        sessionType: d.sessionType,
        createdBy: d.createdBy,
      } as ScheduleSlot;
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'scheduleSlots');
  }

  try {
    const q = query(
      collection(db, 'users', uid, 'attendance'),
      where('userId', '==', uid),
      limit(500)
    );
    const snap = await getDocs(q);
    records = snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: docSnap.id,
        userId: d.userId,
        date: d.date,
        slotId: d.slotId,
        subjectId: d.subjectId,
        status: d.status,
        updatedAtMs: toMs(d.updatedAt),
      } as AttendanceRecord;
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `users/${uid}/attendance`);
  }

  try {
    const q = query(
      collection(db, 'users', uid, 'subjectBaselines'),
      where('userId', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    for (const docSnap of snap.docs) {
      const d = docSnap.data();
      baselines[docSnap.id] = {
        subjectId: d.subjectId,
        basePresent: d.basePresent,
        baseTotal: d.baseTotal,
      };
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `users/${uid}/subjectBaselines`);
  }

  try {
    const q = query(
      collection(db, 'classRoles'),
      where('role', 'in', ['admin', 'cr', 'student']),
      limit(150)
    );
    const snap = await getDocs(q);
    members = snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        uid: d.uid,
        displayName: d.displayName,
        rollNo: d.rollNo,
        role: d.role,
        assignedBy: d.assignedBy,
        updatedAtMs: toMs(d.updatedAt),
      } as ClassMemberRole;
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'classRoles');
  }

  try {
    const metaSnap = await getDoc(doc(db, 'users', uid, 'meta', 'prefs'));
    if (metaSnap.exists()) {
      lastReadAnnouncementMs = Number(metaSnap.data().lastReadAnnouncementMs ?? 0);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${uid}/meta/prefs`);
  }

  return { config, subjects, slots, records, baselines, members, lastReadAnnouncementMs };
}

export function subscribeAnnouncements(
  onData: (items: Announcement[]) => void
): Unsubscribe {
  const path = 'announcements';
  const q = query(
    collection(db, path),
    where('authorRole', 'in', ['admin', 'cr']),
    limit(60)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((docSnap) => {
          const d = docSnap.data();
          return {
            id: docSnap.id,
            title: d.title,
            body: d.body,
            priority: d.priority,
            category: d.category,
            pinned: Boolean(d.pinned),
            authorId: d.authorId,
            authorName: d.authorName,
            authorRole: d.authorRole,
            createdAtMs: toMs(d.createdAt),
            updatedAtMs: toMs(d.updatedAt),
          } as Announcement;
        })
        .sort((a, b) => {
          if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
          return b.createdAtMs - a.createdAtMs;
        });
      onData(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function subscribeChatMessages(
  onData: (items: ChatMessage[]) => void
): Unsubscribe {
  const path = 'chatMessages';
  const q = query(
    collection(db, path),
    where('authorRole', 'in', ['admin', 'cr', 'student']),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((docSnap) => {
          const d = docSnap.data();
          return {
            id: docSnap.id,
            body: d.body,
            authorId: d.authorId,
            authorName: d.authorName,
            authorRole: d.authorRole,
            pinned: Boolean(d.pinned),
            createdAtMs: toMs(d.createdAt),
          } as ChatMessage;
        })
        .sort((a, b) => a.createdAtMs - b.createdAtMs);
      onData(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function subscribeCancellations(
  onData: (items: CancellationEvent[]) => void
): Unsubscribe {
  const path = 'cancellations';
  const q = query(
    collection(db, path),
    where('reason', 'in', [
      'Mass Bunk',
      'Faculty Cancelled',
      'Institute Holiday',
      'Event / Exam',
    ]),
    limit(150)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((docSnap) => {
          const d = docSnap.data();
          return {
            id: docSnap.id,
            date: d.date,
            scope: d.scope,
            slotId: d.slotId,
            subjectId: d.subjectId,
            reason: d.reason,
            note: d.note,
            createdBy: d.createdBy,
            createdByName: d.createdByName,
            createdAtMs: toMs(d.createdAt),
          } as CancellationEvent;
        })
        .sort((a, b) => b.date.localeCompare(a.date));
      onData(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function initializeCloudDefaults(uid: string): Promise<void> {
  const { startDate, endDate } = buildSeedSemesterDates();
  try {
    await setDoc(doc(db, 'classConfig', 'main'), {
      semesterName: 'Semester II (Spring 2027)',
      department: 'Chemical Engineering · 1st Year',
      institute: 'NIT Raipur',
      batchSize: 80,
      startDate,
      endDate,
      thresholdPercent: 75,
      chatRetentionDays: 7,
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    });
    for (const s of DEFAULT_SUBJECTS) {
      const ref = doc(db, 'subjects', s.id);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        await updateDoc(ref, {
          code: s.code,
          name: s.name,
          faculty: s.faculty,
          credits: s.credits,
          colorKey: s.colorKey,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          code: s.code,
          name: s.name,
          faculty: s.faculty,
          credits: s.credits,
          colorKey: s.colorKey,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }
    for (const slot of DEFAULT_SLOTS) {
      const ref = doc(db, 'scheduleSlots', slot.id);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        await updateDoc(ref, {
          dayOfWeek: slot.dayOfWeek,
          startTime: slot.startTime,
          endTime: slot.endTime,
          subjectId: slot.subjectId,
          room: slot.room,
          sessionType: slot.sessionType,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          dayOfWeek: slot.dayOfWeek,
          startTime: slot.startTime,
          endTime: slot.endTime,
          subjectId: slot.subjectId,
          room: slot.room,
          sessionType: slot.sessionType,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'classConfig/main');
  }
}

export async function addDefaultLabsToCloud(uid: string): Promise<number> {
  const defaultLabs = DEFAULT_SUBJECTS.filter((s) => s.id.endsWith('-lab'));
  const defaultLabSlots = DEFAULT_SLOTS.filter((slot) => slot.sessionType === 'Lab');
  let added = 0;
  try {
    for (const s of defaultLabs) {
      const ref = doc(db, 'subjects', s.id);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          code: s.code,
          name: s.name,
          faculty: s.faculty,
          credits: s.credits,
          colorKey: s.colorKey,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        added += 1;
      }
    }
    for (const slot of defaultLabSlots) {
      const ref = doc(db, 'scheduleSlots', slot.id);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          dayOfWeek: slot.dayOfWeek,
          startTime: slot.startTime,
          endTime: slot.endTime,
          subjectId: slot.subjectId,
          room: slot.room,
          sessionType: slot.sessionType,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'subjects');
  }
  return added;
}

export async function saveAttendanceMark(
  uid: string,
  date: string,
  slotId: string,
  subjectId: string,
  status: AttendanceStatus | null
): Promise<void> {
  const recordId = `${date}_${slotId}`;
  const path = `users/${uid}/attendance/${recordId}`;
  const ref = doc(db, 'users', uid, 'attendance', recordId);
  try {
    if (status === null) {
      await deleteDoc(ref);
      return;
    }
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, { status, updatedAt: serverTimestamp() });
    } else {
      await setDoc(ref, {
        userId: uid,
        date,
        slotId,
        subjectId,
        status,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function saveAttendanceMarksBatch(
  uid: string,
  items: Array<{
    date: string;
    slotId: string;
    subjectId: string;
    status: AttendanceStatus;
  }>
): Promise<void> {
  if (items.length === 0) return;
  const CHUNK_SIZE = 400;
  try {
    for (let i = 0; i < items.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      const chunk = items.slice(i, i + CHUNK_SIZE);
      for (const item of chunk) {
        const recordId = `${item.date}_${item.slotId}`;
        const ref = doc(db, 'users', uid, 'attendance', recordId);
        batch.set(ref, {
          userId: uid,
          date: item.date,
          slotId: item.slotId,
          subjectId: item.subjectId,
          status: item.status,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/attendance`);
  }
}

export async function restoreAttendanceMarksBatch(
  uid: string,
  items: Array<{
    date: string;
    slotId: string;
    subjectId: string;
    status: AttendanceStatus | null;
  }>
): Promise<void> {
  if (items.length === 0) return;
  const CHUNK_SIZE = 400;
  try {
    for (let i = 0; i < items.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      const chunk = items.slice(i, i + CHUNK_SIZE);
      for (const item of chunk) {
        const recordId = `${item.date}_${item.slotId}`;
        const ref = doc(db, 'users', uid, 'attendance', recordId);
        if (item.status === null) {
          batch.delete(ref);
        } else {
          batch.set(ref, {
            userId: uid,
            date: item.date,
            slotId: item.slotId,
            subjectId: item.subjectId,
            status: item.status,
            updatedAt: serverTimestamp(),
          });
        }
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/attendance`);
  }
}

export async function saveSubjectBaseline(
  uid: string,
  subjectId: string,
  basePresent: number,
  baseTotal: number
): Promise<void> {
  const path = `users/${uid}/subjectBaselines/${subjectId}`;
  const ref = doc(db, 'users', uid, 'subjectBaselines', subjectId);
  const safeTotal = Math.max(0, Math.min(500, Math.round(baseTotal)));
  const safePresent = Math.max(0, Math.min(safeTotal, Math.round(basePresent)));
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        basePresent: safePresent,
        baseTotal: safeTotal,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        userId: uid,
        subjectId,
        basePresent: safePresent,
        baseTotal: safeTotal,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function saveClassConfig(uid: string, config: ClassConfig): Promise<void> {
  try {
    const retention =
      typeof config.chatRetentionDays === 'number'
        ? Math.max(0, Math.min(365, Math.round(config.chatRetentionDays)))
        : 7;
    const ref = doc(db, 'classConfig', 'main');
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const existing = snap.data();
      const patch: Record<string, unknown> = {
        semesterName: config.semesterName.slice(0, 100),
        department: config.department.slice(0, 120),
        institute: config.institute.slice(0, 120),
        batchSize: Math.max(1, Math.min(500, Math.round(config.batchSize))),
        startDate: config.startDate,
        endDate: config.endDate,
        thresholdPercent: Math.max(50, Math.min(95, Math.round(config.thresholdPercent))),
        updatedBy: uid,
        updatedAt: serverTimestamp(),
      };
      if (existing.chatRetentionDays !== retention) {
        patch.chatRetentionDays = retention;
      }
      await updateDoc(ref, patch);
    } else {
      await setDoc(ref, {
        semesterName: config.semesterName.slice(0, 100),
        department: config.department.slice(0, 120),
        institute: config.institute.slice(0, 120),
        batchSize: Math.max(1, Math.min(500, Math.round(config.batchSize))),
        startDate: config.startDate,
        endDate: config.endDate,
        thresholdPercent: Math.max(50, Math.min(95, Math.round(config.thresholdPercent))),
        chatRetentionDays: retention,
        updatedBy: uid,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'classConfig/main');
  }
}

export async function saveChatRetentionDays(
  uid: string,
  days: number
): Promise<void> {
  const safeDays = Math.max(0, Math.min(365, Math.round(days)));
  const ref = doc(db, 'classConfig', 'main');
  try {
    await updateDoc(ref, {
      chatRetentionDays: safeDays,
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'classConfig/main');
  }
}

export async function saveSubjectDoc(uid: string, subject: Subject): Promise<void> {
  const path = `subjects/${subject.id}`;
  const ref = doc(db, 'subjects', subject.id);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        code: subject.code.slice(0, 20),
        name: subject.name.slice(0, 120),
        faculty: subject.faculty.slice(0, 100),
        credits: Math.max(0, Math.min(10, Number(subject.credits))),
        colorKey: subject.colorKey,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        code: subject.code.slice(0, 20),
        name: subject.name.slice(0, 120),
        faculty: subject.faculty.slice(0, 100),
        credits: Math.max(0, Math.min(10, Number(subject.credits))),
        colorKey: subject.colorKey,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteSubjectDoc(subjectId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'subjects', subjectId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `subjects/${subjectId}`);
  }
}

export async function saveScheduleSlotDoc(uid: string, slot: ScheduleSlot): Promise<void> {
  const path = `scheduleSlots/${slot.id}`;
  const ref = doc(db, 'scheduleSlots', slot.id);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        dayOfWeek: slot.dayOfWeek,
        startTime: slot.startTime,
        endTime: slot.endTime,
        subjectId: slot.subjectId,
        room: slot.room.slice(0, 40),
        sessionType: slot.sessionType,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        dayOfWeek: slot.dayOfWeek,
        startTime: slot.startTime,
        endTime: slot.endTime,
        subjectId: slot.subjectId,
        room: slot.room.slice(0, 40),
        sessionType: slot.sessionType,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteScheduleSlotDoc(slotId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'scheduleSlots', slotId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `scheduleSlots/${slotId}`);
  }
}

export async function saveCancellationDoc(
  event: Omit<CancellationEvent, 'createdAtMs'>
): Promise<void> {
  const path = `cancellations/${event.id}`;
  try {
    await setDoc(doc(db, 'cancellations', event.id), {
      date: event.date,
      scope: event.scope,
      slotId: event.slotId.slice(0, 128),
      subjectId: event.subjectId.slice(0, 128),
      reason: event.reason,
      note: event.note.slice(0, 300),
      createdBy: event.createdBy,
      createdByName: event.createdByName.slice(0, 100),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteCancellationDoc(cancelId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'cancellations', cancelId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `cancellations/${cancelId}`);
  }
}

export function subscribeExtraClasses(
  onData: (items: ExtraClassSession[]) => void
): Unsubscribe {
  const path = 'extraClasses';
  const q = query(
    collection(db, path),
    where('sessionType', 'in', ['Lecture', 'Tutorial', 'Lab']),
    limit(150)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((docSnap) => {
          const d = docSnap.data();
          return {
            id: docSnap.id,
            date: d.date,
            startTime: d.startTime,
            endTime: d.endTime,
            subjectId: d.subjectId,
            room: d.room,
            sessionType: d.sessionType,
            note: d.note,
            createdBy: d.createdBy,
            createdByName: d.createdByName,
            createdAtMs: toMs(d.createdAt),
          } as ExtraClassSession;
        })
        .sort((a, b) => b.date.localeCompare(a.date));
      onData(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function saveExtraClassDoc(
  ex: Omit<ExtraClassSession, 'createdAtMs'>
): Promise<void> {
  const path = `extraClasses/${ex.id}`;
  try {
    await setDoc(doc(db, 'extraClasses', ex.id), {
      date: ex.date,
      startTime: ex.startTime,
      endTime: ex.endTime,
      subjectId: ex.subjectId,
      room: ex.room.slice(0, 40),
      sessionType: ex.sessionType,
      note: ex.note.slice(0, 240),
      createdBy: ex.createdBy,
      createdByName: ex.createdByName.slice(0, 100),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteExtraClassDoc(extraId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'extraClasses', extraId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `extraClasses/${extraId}`);
  }
}

export async function saveAnnouncementDoc(
  ann: Omit<Announcement, 'createdAtMs' | 'updatedAtMs'>
): Promise<void> {
  const path = `announcements/${ann.id}`;
  try {
    await setDoc(doc(db, 'announcements', ann.id), {
      title: ann.title.slice(0, 140),
      body: ann.body.slice(0, 2000),
      priority: ann.priority,
      category: ann.category,
      pinned: ann.pinned,
      authorId: ann.authorId,
      authorName: ann.authorName.slice(0, 100),
      authorRole: ann.authorRole,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function togglePinAnnouncementDoc(id: string, pinned: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'announcements', id), {
      pinned,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `announcements/${id}`);
  }
}

export async function deleteAnnouncementDoc(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'announcements', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `announcements/${id}`);
  }
}

export async function saveChatMessageDoc(
  msg: Omit<ChatMessage, 'createdAtMs'>
): Promise<void> {
  const path = `chatMessages/${msg.id}`;
  try {
    await setDoc(doc(db, 'chatMessages', msg.id), {
      body: msg.body.slice(0, 1000),
      authorId: msg.authorId,
      authorName: msg.authorName.slice(0, 100),
      authorRole: msg.authorRole,
      pinned: Boolean(msg.pinned),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function togglePinChatMessageDoc(id: string, pinned: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'chatMessages', id), { pinned });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `chatMessages/${id}`);
  }
}

export async function deleteChatMessageDoc(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'chatMessages', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `chatMessages/${id}`);
  }
}

export async function updateMemberRoleDoc(
  adminUid: string,
  target: ClassMemberRole,
  newRole: UserRole
): Promise<void> {
  try {
    await updateDoc(doc(db, 'classRoles', target.uid), {
      role: newRole,
      assignedBy: adminUid,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `classRoles/${target.uid}`);
  }
}

export async function updateOwnProfileDoc(
  uid: string,
  displayName: string,
  rollNo: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: displayName.slice(0, 100),
      rollNo: rollNo.slice(0, 32),
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'classRoles', uid), {
      displayName: displayName.slice(0, 100),
      rollNo: rollNo.slice(0, 32),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function saveLastReadAnnouncement(
  uid: string,
  ms: number
): Promise<void> {
  const path = `users/${uid}/meta/prefs`;
  const ref = doc(db, 'users', uid, 'meta', 'prefs');
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        lastReadAnnouncementMs: ms,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        userId: uid,
        lastReadAnnouncementMs: ms,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// -------- Polls --------

export function subscribePolls(onData: (items: Poll[]) => void): Unsubscribe {
  const path = 'polls';
  const q = query(
    collection(db, path),
    where('allowMultiple', 'in', [true, false]),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((docSnap) => {
          const d = docSnap.data();
          return {
            id: docSnap.id,
            question: d.question,
            options: Array.isArray(d.options) ? d.options.map(String) : [],
            allowMultiple: Boolean(d.allowMultiple),
            closed: Boolean(d.closed),
            authorId: d.authorId,
            authorName: d.authorName,
            linkedMassBunk: d.linkedMassBunk ?? null,
            appliedCancellationId: d.appliedCancellationId || undefined,
            createdAtMs: toMs(d.createdAt),
          } as Poll;
        })
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onData(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function fetchVotesForPoll(pollId: string): Promise<PollVote[]> {
  const path = `polls/${pollId}/votes`;
  try {
    const q = query(
      collection(db, 'polls', pollId, 'votes'),
      where('pollId', '==', pollId),
      limit(150)
    );
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        pollId: d.pollId,
        userId: d.userId,
        selectedIndexes: Array.isArray(d.selectedIndexes)
          ? d.selectedIndexes.map((n: unknown) => Number(n))
          : [],
        updatedAtMs: toMs(d.updatedAt),
      } as PollVote;
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
    return [];
  }
}

export async function savePollDoc(
  poll: Omit<Poll, 'createdAtMs'>
): Promise<void> {
  const path = `polls/${poll.id}`;
  try {
    const payload: Record<string, unknown> = {
      question: poll.question.slice(0, 240),
      options: poll.options.slice(0, 6).map((o) => o.trim().slice(0, 100)),
      allowMultiple: Boolean(poll.allowMultiple),
      closed: Boolean(poll.closed),
      authorId: poll.authorId,
      authorName: poll.authorName.slice(0, 100),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (poll.linkedMassBunk) {
      payload.linkedMassBunk = {
        subjectId: poll.linkedMassBunk.subjectId,
        date: poll.linkedMassBunk.date,
        slotId: poll.linkedMassBunk.slotId,
        label: poll.linkedMassBunk.label.slice(0, 120),
      };
    }
    await setDoc(doc(db, 'polls', poll.id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function togglePollClosedDoc(
  pollId: string,
  closed: boolean,
  appliedCancellationId?: string
): Promise<void> {
  try {
    const patch: Record<string, unknown> = {
      closed,
      updatedAt: serverTimestamp(),
    };
    if (appliedCancellationId) {
      patch.appliedCancellationId = appliedCancellationId;
    }
    await updateDoc(doc(db, 'polls', pollId), patch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `polls/${pollId}`);
  }
}

export async function deletePollDoc(pollId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'polls', pollId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `polls/${pollId}`);
  }
}

export async function savePollVoteDoc(
  pollId: string,
  uid: string,
  selectedIndexes: number[]
): Promise<void> {
  const path = `polls/${pollId}/votes/${uid}`;
  const ref = doc(db, 'polls', pollId, 'votes', uid);
  const safeIndexes = Array.from(new Set(selectedIndexes))
    .filter((n) => Number.isInteger(n) && n >= 0 && n <= 5)
    .slice(0, 6);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        selectedIndexes: safeIndexes,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        pollId,
        userId: uid,
        selectedIndexes: safeIndexes,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// -------- Calendar Events (Shared Class + Personal) --------

export async function fetchCalendarEvents(uid: string): Promise<CalendarEvent[]> {
  const combined: CalendarEvent[] = [];

  try {
    const qShared = query(
      collection(db, 'calendarEvents'),
      where('kind', 'in', ['exam', 'assignment', 'holiday', 'fest', 'academic']),
      limit(150)
    );
    const snap = await getDocs(qShared);
    for (const docSnap of snap.docs) {
      const d = docSnap.data();
      combined.push({
        id: docSnap.id,
        title: d.title,
        startDate: d.startDate,
        endDate: d.endDate,
        kind: d.kind,
        subjectId: d.subjectId,
        description: d.description,
        scope: 'class',
        ownerId: d.ownerId,
        source: 'user',
        createdAtMs: toMs(d.createdAt),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'calendarEvents');
  }

  try {
    const qPersonal = query(
      collection(db, 'users', uid, 'personalEvents'),
      where('ownerId', '==', uid),
      limit(100)
    );
    const snap = await getDocs(qPersonal);
    for (const docSnap of snap.docs) {
      const d = docSnap.data();
      combined.push({
        id: docSnap.id,
        title: d.title,
        startDate: d.startDate,
        endDate: d.endDate,
        kind: d.kind,
        subjectId: d.subjectId,
        description: d.description,
        scope: 'personal',
        ownerId: d.ownerId,
        source: 'user',
        createdAtMs: toMs(d.createdAt),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `users/${uid}/personalEvents`);
  }

  return combined;
}

export async function saveCalendarEventDoc(
  uid: string,
  ev: Omit<CalendarEvent, 'createdAtMs'>
): Promise<void> {
  const colPath =
    ev.scope === 'class' ? 'calendarEvents' : `users/${uid}/personalEvents`;
  const ref =
    ev.scope === 'class'
      ? doc(db, 'calendarEvents', ev.id)
      : doc(db, 'users', uid, 'personalEvents', ev.id);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        title: ev.title.slice(0, 140),
        startDate: ev.startDate,
        endDate: ev.endDate >= ev.startDate ? ev.endDate : ev.startDate,
        kind: ev.kind,
        subjectId: ev.subjectId.slice(0, 128),
        description: ev.description.slice(0, 500),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        title: ev.title.slice(0, 140),
        startDate: ev.startDate,
        endDate: ev.endDate >= ev.startDate ? ev.endDate : ev.startDate,
        kind: ev.kind,
        subjectId: ev.subjectId.slice(0, 128),
        description: ev.description.slice(0, 500),
        ownerId: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${colPath}/${ev.id}`);
  }
}

export async function deleteCalendarEventDoc(
  uid: string,
  eventId: string,
  scope: 'class' | 'personal'
): Promise<void> {
  const path =
    scope === 'class'
      ? `calendarEvents/${eventId}`
      : `users/${uid}/personalEvents/${eventId}`;
  const ref =
    scope === 'class'
      ? doc(db, 'calendarEvents', eventId)
      : doc(db, 'users', uid, 'personalEvents', eventId);
  try {
    await deleteDoc(ref);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// -------- Personal Checklist Tasks --------

export async function fetchChecklistTasks(uid: string): Promise<ChecklistTask[]> {
  const path = `users/${uid}/tasks`;
  try {
    const q = query(
      collection(db, 'users', uid, 'tasks'),
      where('userId', '==', uid),
      limit(150)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          title: d.title,
          subjectId: d.subjectId,
          dueDate: d.dueDate,
          scheduledTime: typeof d.scheduledTime === 'string' ? d.scheduledTime : '',
          endTime: typeof d.endTime === 'string' ? d.endTime : '',
          completed: Boolean(d.completed),
          priority: d.priority,
          createdAtMs: toMs(d.createdAt),
        } as ChecklistTask;
      })
      .sort((a, b) => Number(a.completed) - Number(b.completed) || b.createdAtMs - a.createdAtMs);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
    return [];
  }
}

export async function saveChecklistTaskDoc(
  uid: string,
  task: Omit<ChecklistTask, 'createdAtMs'>,
  isExisting = false
): Promise<void> {
  const path = `users/${uid}/tasks/${task.id}`;
  const ref = doc(db, 'users', uid, 'tasks', task.id);
  const scheduledTime = task.scheduledTime?.trim() || '';
  const endTime = task.endTime?.trim() || '';
  try {
    if (isExisting) {
      await updateDoc(ref, {
        title: task.title.slice(0, 180),
        subjectId: task.subjectId.slice(0, 128),
        dueDate: task.dueDate,
        scheduledTime,
        endTime,
        completed: Boolean(task.completed),
        priority: task.priority,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        userId: uid,
        title: task.title.slice(0, 180),
        subjectId: task.subjectId.slice(0, 128),
        dueDate: task.dueDate,
        scheduledTime,
        endTime,
        completed: Boolean(task.completed),
        priority: task.priority,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteChecklistTaskDoc(uid: string, taskId: string): Promise<void> {
  const path = `users/${uid}/tasks/${taskId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'tasks', taskId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// -------- Personal Time Blocks (Schedule) --------

export async function fetchPersonalBlocks(uid: string): Promise<PersonalTimeBlock[]> {
  const path = `users/${uid}/personalBlocks`;
  try {
    const q = query(
      collection(db, 'users', uid, 'personalBlocks'),
      where('userId', '==', uid),
      limit(200)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          userId: d.userId,
          title: d.title,
          date: d.date,
          startTime: d.startTime,
          endTime: d.endTime,
          note: String(d.note ?? ''),
          colorIndex: Number(d.colorIndex ?? 0),
          createdAtMs: toMs(d.createdAt),
        } as PersonalTimeBlock;
      })
      .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
    return [];
  }
}

export async function savePersonalBlockDoc(
  uid: string,
  block: Omit<PersonalTimeBlock, 'createdAtMs'>,
  isExisting = false
): Promise<void> {
  const path = `users/${uid}/personalBlocks/${block.id}`;
  const ref = doc(db, 'users', uid, 'personalBlocks', block.id);
  const safeColor = Math.max(0, Math.min(4, Math.round(block.colorIndex || 0)));
  try {
    if (isExisting) {
      await updateDoc(ref, {
        title: block.title.trim().slice(0, 120),
        date: block.date,
        startTime: block.startTime,
        endTime: block.endTime,
        note: block.note.trim().slice(0, 400),
        colorIndex: safeColor,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        userId: uid,
        title: block.title.trim().slice(0, 120),
        date: block.date,
        startTime: block.startTime,
        endTime: block.endTime,
        note: block.note.trim().slice(0, 400),
        colorIndex: safeColor,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deletePersonalBlockDoc(uid: string, blockId: string): Promise<void> {
  const path = `users/${uid}/personalBlocks/${blockId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'personalBlocks', blockId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// -------- Subject Document Space (Vault Metadata + Links) --------

export async function fetchSubjectResources(): Promise<SubjectResource[]> {
  const path = 'subjectResources';
  try {
    const q = query(
      collection(db, path),
      where('category', 'in', [
        'Class Notes',
        'PYQ',
        'Extra Materials',
        'Links',
        'Images & Videos',
      ]),
      limit(200)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          subjectId: d.subjectId,
          category: d.category,
          title: d.title,
          url: d.url,
          notes: d.notes,
          addedBy: d.addedBy,
          addedByName: d.addedByName,
          createdAtMs: toMs(d.createdAt),
        } as SubjectResource;
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
    return [];
  }
}

export async function saveSubjectResourceDoc(
  uid: string,
  res: Omit<SubjectResource, 'createdAtMs'>
): Promise<void> {
  const path = `subjectResources/${res.id}`;
  try {
    await setDoc(doc(db, 'subjectResources', res.id), {
      subjectId: res.subjectId,
      category: res.category,
      title: res.title.slice(0, 140),
      url: res.url.trim().slice(0, 1000),
      notes: res.notes.slice(0, 500),
      addedBy: uid,
      addedByName: res.addedByName.slice(0, 100),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteSubjectResourceDoc(resourceId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'subjectResources', resourceId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `subjectResources/${resourceId}`);
  }
}

// -------- Pre-authorized CR Email Allowlist (Admin only) --------

export async function fetchCrAllowlist(): Promise<CrAllowlistEntry[]> {
  const path = 'crAllowlist';
  try {
    const q = query(collection(db, path), limit(25));
    const snap = await getDocs(q);
    return snap.docs
      .map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          email: d.email,
          label: d.label,
          addedBy: d.addedBy,
          createdAtMs: toMs(d.createdAt),
        } as CrAllowlistEntry;
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
    return [];
  }
}

export async function saveCrAllowlistDoc(
  adminUid: string,
  email: string,
  label: string
): Promise<CrAllowlistEntry> {
  const normalized = email.trim().toLowerCase().slice(0, 200);
  const id = emailToCrAllowId(normalized);
  const path = `crAllowlist/${id}`;
  try {
    await setDoc(doc(db, 'crAllowlist', id), {
      email: normalized,
      label: label.trim().slice(0, 80),
      addedBy: adminUid,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
  return {
    id,
    email: normalized,
    label: label.trim().slice(0, 80),
    addedBy: adminUid,
    createdAtMs: Date.now(),
  };
}

export async function deleteCrAllowlistDoc(allowId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'crAllowlist', allowId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `crAllowlist/${allowId}`);
  }
}

// -------- Google Calendar & Tasks Access Allowlist (Admin only) --------

export function subscribeOwnWorkspaceAccess(
  email: string,
  onChange: (allowed: boolean) => void
): Unsubscribe {
  const normalized = email.trim().toLowerCase();
  if (!normalized) {
    onChange(false);
    return () => {};
  }
  const q = query(
    collection(db, 'workspaceAllowlist'),
    where('email', '==', normalized),
    limit(1)
  );
  return onSnapshot(
    q,
    (snap) => onChange(!snap.empty),
    () => onChange(false)
  );
}

export async function fetchWorkspaceAllowlist(): Promise<WorkspaceAllowlistEntry[]> {
  const path = 'workspaceAllowlist';
  try {
    const q = query(collection(db, path), limit(200));
    const snap = await getDocs(q);
    return snap.docs
      .map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          email: String(d.email ?? ''),
          label: String(d.label ?? ''),
          addedBy: String(d.addedBy ?? ''),
          createdAtMs: toMs(d.createdAt),
        } as WorkspaceAllowlistEntry;
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
    return [];
  }
}

export async function saveWorkspaceAllowlistDoc(
  adminUid: string,
  email: string,
  label: string
): Promise<WorkspaceAllowlistEntry> {
  const normalized = email.trim().toLowerCase().slice(0, 200);
  const safeLabel = label.trim().slice(0, 80);
  const id = emailToWorkspaceAllowId(normalized);
  const path = `workspaceAllowlist/${id}`;
  try {
    await setDoc(doc(db, 'workspaceAllowlist', id), {
      email: normalized,
      label: safeLabel,
      addedBy: adminUid,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
  return {
    id,
    email: normalized,
    label: safeLabel,
    addedBy: adminUid,
    createdAtMs: Date.now(),
  };
}

export async function deleteWorkspaceAllowlistDoc(allowId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'workspaceAllowlist', allowId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `workspaceAllowlist/${allowId}`);
  }
}

export async function fetchAllUsersForAdmin(): Promise<AdminUserRecord[]> {
  const path = 'users';
  try {
    const q = query(collection(db, path), limit(200));
    const snap = await getDocs(q);
    return snap.docs
      .map((docSnap) => {
        const d = docSnap.data();
        return {
          uid: String(d.uid ?? docSnap.id),
          email: String(d.email ?? '').toLowerCase(),
          displayName: String(d.displayName ?? 'Student'),
          rollNo: String(d.rollNo ?? ''),
          branch: String(d.branch ?? ''),
          year: String(d.year ?? ''),
          onboardingCompleted: Boolean(d.onboardingCompleted),
        } as AdminUserRecord;
      })
      .sort((a, b) => a.displayName.localeCompare(b.displayName));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
    return [];
  }
}

// -------- Request to Admin Inbox --------

export function subscribeAdminRequests(
  isAdminUser: boolean,
  uid: string,
  onData: (items: AdminRequest[]) => void
): Unsubscribe {
  const path = 'adminRequests';
  const q = isAdminUser
    ? query(collection(db, path), limit(100))
    : query(collection(db, path), where('authorId', '==', uid), limit(50));

  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((docSnap) => {
          const d = docSnap.data();
          return {
            id: docSnap.id,
            authorId: d.authorId,
            authorEmail: d.authorEmail,
            authorName: d.authorName,
            authorRole: d.authorRole,
            branch: d.branch,
            year: d.year,
            category: d.category,
            subject: d.subject,
            message: d.message,
            status: d.status,
            adminReply: d.adminReply,
            createdAtMs: toMs(d.createdAt),
            updatedAtMs: toMs(d.updatedAt),
          } as AdminRequest;
        })
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onData(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function saveAdminRequestDoc(
  req: Omit<AdminRequest, 'createdAtMs' | 'updatedAtMs'>
): Promise<void> {
  const path = `adminRequests/${req.id}`;
  try {
    await setDoc(doc(db, 'adminRequests', req.id), {
      authorId: req.authorId,
      authorEmail: req.authorEmail.trim().toLowerCase().slice(0, 200),
      authorName: req.authorName.slice(0, 100),
      authorRole: req.authorRole,
      branch: req.branch.slice(0, 80),
      year: req.year.slice(0, 32),
      category: req.category,
      subject: req.subject.slice(0, 140),
      message: req.message.slice(0, 2000),
      status: 'open',
      adminReply: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateAdminRequestDoc(
  requestId: string,
  status: AdminRequestStatus,
  adminReply: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'adminRequests', requestId), {
      status,
      adminReply: adminReply.trim().slice(0, 1000),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `adminRequests/${requestId}`);
  }
}

export async function deleteAdminRequestDoc(requestId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'adminRequests', requestId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `adminRequests/${requestId}`);
  }
}

export function subscribeClassConfig(
  onData: (config: ClassConfig | null) => void
): Unsubscribe {
  const path = 'classConfig/main';
  return onSnapshot(
    doc(db, 'classConfig', 'main'),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const d = snap.data();
      onData({
        semesterName: d.semesterName,
        department: d.department,
        institute: d.institute,
        batchSize: d.batchSize,
        startDate: d.startDate,
        endDate: d.endDate,
        thresholdPercent: d.thresholdPercent,
        chatRetentionDays: typeof d.chatRetentionDays === 'number' ? d.chatRetentionDays : 7,
        updatedBy: d.updatedBy,
        updatedAtMs: toMs(d.updatedAt),
      });
    },
    (error) => handleFirestoreError(error, OperationType.GET, path)
  );
}

export function subscribeSubjects(onData: (items: Subject[]) => void): Unsubscribe {
  const path = 'subjects';
  const q = query(collection(db, path), where('credits', '>=', 0), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((docSnap) => {
          const d = docSnap.data();
          return {
            id: docSnap.id,
            code: d.code,
            name: d.name,
            faculty: d.faculty,
            credits: d.credits,
            colorKey: d.colorKey,
            createdBy: d.createdBy,
          } as Subject;
        })
        .sort((a, b) => a.name.localeCompare(b.name));
      onData(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function subscribeScheduleSlots(
  onData: (items: ScheduleSlot[]) => void
): Unsubscribe {
  const path = 'scheduleSlots';
  const q = query(
    collection(db, path),
    where('dayOfWeek', '>=', 1),
    where('dayOfWeek', '<=', 6),
    limit(150)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          dayOfWeek: d.dayOfWeek,
          startTime: d.startTime,
          endTime: d.endTime,
          subjectId: d.subjectId,
          room: d.room,
          sessionType: d.sessionType,
          createdBy: d.createdBy,
        } as ScheduleSlot;
      });
      onData(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function subscribeSubjectResources(
  onData: (items: SubjectResource[]) => void
): Unsubscribe {
  const path = 'subjectResources';
  const q = query(
    collection(db, path),
    where('category', 'in', [
      'Class Notes',
      'PYQ',
      'Extra Materials',
      'Links',
      'Images & Videos',
    ]),
    limit(200)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((docSnap) => {
          const d = docSnap.data();
          return {
            id: docSnap.id,
            subjectId: d.subjectId,
            category: d.category,
            title: d.title,
            url: d.url,
            notes: d.notes,
            addedBy: d.addedBy,
            addedByName: d.addedByName,
            createdAtMs: toMs(d.createdAt),
          } as SubjectResource;
        })
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onData(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}
