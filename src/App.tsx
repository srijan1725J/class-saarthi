import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AnimatePresence,
  MotionConfig,
  motion,
  useMotionValue,
  useSpring,
} from 'framer-motion';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  Ban,
  Bell,
  Calendar,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  FolderOpen,
  LayoutDashboard,
  Lightbulb,
  MessageSquareText,
  Search,
  Settings,
  Timer,
} from 'lucide-react';
import type {
  AdminRequest,
  AdminRequestCategory,
  AdminRequestStatus,
  Announcement,
  AnnouncementCategory,
  AnnouncementPriority,
  AttendanceRecord,
  AttendanceStatus,
  CalendarEvent,
  CalendarEventKind,
  CancellationEvent,
  CancellationReason,
  CancellationScope,
  ChatMessage,
  ChecklistTask,
  ClassConfig,
  ClassMemberRole,
  CrAllowlistEntry,
  ExtraClassSession,
  GradeSelectionMap,
  LinkedMassBunkTarget,
  NavTab,
  NitGradeCode,
  Poll,
  PollVote,
  ResourceCategory,
  ScheduleSlot,
  StudyLogEntry,
  Subject,
  SubjectBaseline,
  SubjectResource,
  TaskPriority,
  UserRole,
} from './types/domain';
import {
  buildDailyOccurrences,
  computeOverallAttendance,
  computeSubjectAttendance,
  formatDateISO,
} from './utils/attendanceMath';
import {
  computeUpcomingDueAlerts,
  formatTimerSeconds,
} from './utils/studentTools';
import {
  buildEntitiesFromParsedSchedule,
  type ParsedScheduleResult,
} from './utils/scheduleParser';
import { NITRR_SPRING_2027_EVENTS } from './data/academicCalendar2027';
import { createSeedState } from './data/seedData';
import { auth, googleProvider } from './firebase/client';
import {
  deleteAdminRequestDoc,
  deleteAnnouncementDoc,
  deleteCalendarEventDoc,
  deleteCancellationDoc,
  deleteChatMessageDoc,
  deleteChecklistTaskDoc,
  deleteCrAllowlistDoc,
  deleteExtraClassDoc,
  deletePollDoc,
  deleteScheduleSlotDoc,
  deleteSubjectDoc,
  deleteSubjectResourceDoc,
  emailToCrAllowId,
  ensureUserDocsOnSignIn,
  fetchCalendarEvents,
  fetchChecklistTasks,
  fetchClassSnapshot,
  fetchCrAllowlist,
  fetchSubjectResources,
  fetchVotesForPoll,
  initializeCloudDefaults,
  saveAdminRequestDoc,
  saveAnnouncementDoc,
  saveAttendanceMark,
  saveCalendarEventDoc,
  saveCancellationDoc,
  saveChatMessageDoc,
  saveChecklistTaskDoc,
  saveClassConfig,
  saveCrAllowlistDoc,
  saveExtraClassDoc,
  saveLastReadAnnouncement,
  savePollDoc,
  savePollVoteDoc,
  saveScheduleSlotDoc,
  saveSubjectBaseline,
  saveSubjectDoc,
  saveSubjectResourceDoc,
  subscribeAdminRequests,
  subscribeAnnouncements,
  subscribeCancellations,
  subscribeChatMessages,
  subscribeExtraClasses,
  subscribePolls,
  togglePinAnnouncementDoc,
  togglePinChatMessageDoc,
  togglePollClosedDoc,
  updateAdminRequestDoc,
  updateMemberRoleDoc,
  updateOwnOnboardingDoc,
  updateOwnProfileDoc,
} from './firebase/service';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OverviewView } from './components/OverviewView';
import { StudySpaceView, type PomodoroMode } from './components/StudySpaceView';
import type { StudySceneId } from './components/AmbientBackdrop';
import { CalendarView } from './components/CalendarView';
import { AttendanceView } from './components/AttendanceView';
import { DocumentsView } from './components/DocumentsView';
import { ScheduleView } from './components/ScheduleView';
import { AnnouncementsView } from './components/AnnouncementsView';
import { SettingsView } from './components/SettingsView';
import { MassBunkModal } from './components/MassBunkModal';
import { SubjectModal } from './components/SubjectModal';
import { StudentOnboardingModal } from './components/StudentOnboardingModal';
import { FeatureRequestModal } from './components/FeatureRequestModal';
import { FloatingDock } from './components/FloatingDock';
import { CommandPalette } from './components/CommandPalette';

const LOCAL_STORAGE_KEY = 'chemdesk_nitrr_state_v3';
const POMODORO_KEY = 'chemdesk_pomodoro_v1';
const STUDY_LOGS_KEY = 'chemdesk_study_logs_v1';
const GRADES_KEY = 'chemdesk_grades_v1';
const BOOKMARKS_KEY = 'chemdesk_doc_bookmarks_v1';
const SCENE_KEY = 'chemdesk_scene_v1';
const PARTICLES_KEY = 'chemdesk_particles_v1';

interface LocalState {
  config: ClassConfig;
  subjects: Subject[];
  slots: ScheduleSlot[];
  extraClasses: ExtraClassSession[];
  cancellations: CancellationEvent[];
  records: AttendanceRecord[];
  baselines: Record<string, SubjectBaseline>;
  announcements: Announcement[];
  chatMessages: ChatMessage[];
  members: ClassMemberRole[];
  polls: Poll[];
  pollVotes: PollVote[];
  calendarEvents: CalendarEvent[];
  tasks: ChecklistTask[];
  resources: SubjectResource[];
  crAllowlist: CrAllowlistEntry[];
  adminRequests: AdminRequest[];
  studyLogs: StudyLogEntry[];
  lastReadAnnouncementMs: number;
  profileName: string;
  profileRollNo: string;
  profileBranch: string;
  profileYear: string;
  previewRole: UserRole;
}

function loadJsonStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw) as T;
  } catch {
    // Ignore parse errors
  }
  return fallback;
}

function loadInitialLocalState(): LocalState {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LocalState>;
      if (parsed.config && Array.isArray(parsed.subjects) && Array.isArray(parsed.slots)) {
        return {
          config: parsed.config,
          subjects: parsed.subjects,
          slots: parsed.slots,
          extraClasses: parsed.extraClasses ?? [],
          cancellations: parsed.cancellations ?? [],
          records: parsed.records ?? [],
          baselines: parsed.baselines ?? {},
          announcements: parsed.announcements ?? [],
          chatMessages: parsed.chatMessages ?? [],
          members: parsed.members ?? [],
          polls: parsed.polls ?? [],
          pollVotes: parsed.pollVotes ?? [],
          calendarEvents: parsed.calendarEvents ?? NITRR_SPRING_2027_EVENTS,
          tasks: parsed.tasks ?? [],
          resources: parsed.resources ?? [],
          crAllowlist: parsed.crAllowlist ?? [],
          adminRequests: parsed.adminRequests ?? [],
          studyLogs: parsed.studyLogs ?? [],
          lastReadAnnouncementMs: parsed.lastReadAnnouncementMs ?? 0,
          profileName: parsed.profileName ?? 'Om Chandra',
          profileRollNo: parsed.profileRollNo ?? '25114001',
          profileBranch: parsed.profileBranch ?? 'Chemical Engineering',
          profileYear: parsed.profileYear ?? '1st Year',
          previewRole: parsed.previewRole ?? 'admin',
        };
      }
    }
  } catch {
    // Fall through cleanly to seed state
  }
  const seed = createSeedState();
  return {
    config: seed.config,
    subjects: seed.subjects,
    slots: seed.slots,
    extraClasses: seed.extraClasses,
    cancellations: seed.cancellations,
    records: seed.records,
    baselines: {},
    announcements: seed.announcements,
    chatMessages: seed.chatMessages,
    members: seed.members,
    polls: seed.polls,
    pollVotes: seed.pollVotes,
    calendarEvents: seed.calendarEvents,
    tasks: seed.tasks,
    resources: seed.resources,
    crAllowlist: seed.crAllowlist,
    adminRequests: seed.adminRequests,
    studyLogs: seed.studyLogs,
    lastReadAnnouncementMs: Date.now() - 48 * 3600_000,
    profileName: 'Om Chandra',
    profileRollNo: '25114001',
    profileBranch: 'Chemical Engineering',
    profileYear: '1st Year',
    previewRole: 'admin',
  };
}

function loadPomodoroMeta(todayStr: string): {
  completedSessions: number;
  customMinutes: Record<PomodoroMode, number>;
} {
  try {
    const raw = localStorage.getItem(POMODORO_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as {
        date?: string;
        completedSessions?: number;
        customMinutes?: Record<PomodoroMode, number>;
      };
      return {
        completedSessions: parsed.date === todayStr ? Number(parsed.completedSessions ?? 0) : 0,
        customMinutes: parsed.customMinutes ?? { focus: 25, short: 5, long: 15 },
      };
    }
  } catch {
    // Ignore
  }
  return {
    completedSessions: 0,
    customMinutes: { focus: 25, short: 5, long: 15 },
  };
}

function playGentleChime() {
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(528, ctx.currentTime);
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.9);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.95);
  } catch {
    // Audio playback optional
  }
}

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Home', icon: LayoutDashboard },
  { id: 'study', label: 'Focus', icon: Timer },
  { id: 'calendar', label: 'Planner', icon: Calendar },
  { id: 'attendance', label: 'Attendance', icon: ClipboardCheck },
  { id: 'documents', label: 'Notes', icon: FolderOpen },
  { id: 'schedule', label: 'Timetable', icon: CalendarDays },
  { id: 'announcements', label: 'Class Feed', icon: MessageSquareText },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const NAV_TITLES: Record<NavTab, string> = {
  overview: 'Home',
  study: 'Focus Room',
  calendar: 'Study Planner',
  attendance: 'Attendance',
  documents: 'Notes & Papers',
  schedule: 'Timetable',
  announcements: 'Class Feed',
  settings: 'Settings',
};

function ChemDeskApp() {
  const initialLocal = useMemo(() => loadInitialLocalState(), []);
  const todayStr = useMemo(() => formatDateISO(new Date()), []);
  const initialPomo = useMemo(() => loadPomodoroMeta(todayStr), [todayStr]);

  // Auth & onboarding state
  const [authReady, setAuthReady] = useState(false);
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [cloudRole, setCloudRole] = useState<UserRole>('student');
  const [cloudLoading, setCloudLoading] = useState(false);
  const [hasCloudData, setHasCloudData] = useState(false);
  const [onboardingCompleted, setOnboardingCompleted] = useState(true);

  // Domain state
  const [config, setConfig] = useState<ClassConfig>(initialLocal.config);
  const [subjects, setSubjects] = useState<Subject[]>(initialLocal.subjects);
  const [slots, setSlots] = useState<ScheduleSlot[]>(initialLocal.slots);
  const [extraClasses, setExtraClasses] = useState<ExtraClassSession[]>(
    initialLocal.extraClasses
  );
  const [cancellations, setCancellations] = useState<CancellationEvent[]>(
    initialLocal.cancellations
  );
  const [records, setRecords] = useState<AttendanceRecord[]>(initialLocal.records);
  const [baselines, setBaselines] = useState<Record<string, SubjectBaseline>>(
    initialLocal.baselines
  );
  const [announcements, setAnnouncements] = useState<Announcement[]>(
    initialLocal.announcements
  );
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>(
    initialLocal.chatMessages
  );
  const [members, setMembers] = useState<ClassMemberRole[]>(initialLocal.members);
  const [polls, setPolls] = useState<Poll[]>(initialLocal.polls);
  const [pollVotes, setPollVotes] = useState<PollVote[]>(initialLocal.pollVotes);
  const [customEvents, setCustomEvents] = useState<CalendarEvent[]>(
    initialLocal.calendarEvents.filter((e) => e.source !== 'official-pdf')
  );
  const [tasks, setTasks] = useState<ChecklistTask[]>(initialLocal.tasks);
  const [resources, setResources] = useState<SubjectResource[]>(initialLocal.resources);
  const [crAllowlist, setCrAllowlist] = useState<CrAllowlistEntry[]>(
    initialLocal.crAllowlist
  );
  const [adminRequests, setAdminRequests] = useState<AdminRequest[]>(
    initialLocal.adminRequests
  );
  const [lastReadAnnouncementMs, setLastReadAnnouncementMs] = useState(
    initialLocal.lastReadAnnouncementMs
  );
  const [profileName, setProfileName] = useState(initialLocal.profileName);
  const [profileRollNo, setProfileRollNo] = useState(initialLocal.profileRollNo);
  const [profileBranch, setProfileBranch] = useState(initialLocal.profileBranch);
  const [profileYear, setProfileYear] = useState(initialLocal.profileYear);
  const [previewRole, setPreviewRole] = useState<UserRole>(initialLocal.previewRole);

  // Personal per-student study tools (localStorage)
  const [studyLogs, setStudyLogs] = useState<StudyLogEntry[]>(() =>
    loadJsonStorage<StudyLogEntry[]>(STUDY_LOGS_KEY, initialLocal.studyLogs)
  );
  const [grades, setGrades] = useState<GradeSelectionMap>(() =>
    loadJsonStorage<GradeSelectionMap>(GRADES_KEY, {})
  );
  const [bookmarkedDocIds, setBookmarkedDocIds] = useState<string[]>(() =>
    loadJsonStorage<string[]>(BOOKMARKS_KEY, [])
  );
  const [sceneId, setSceneId] = useState<StudySceneId>(() =>
    loadJsonStorage<StudySceneId>(SCENE_KEY, 'twilight')
  );
  const [showParticles, setShowParticles] = useState<boolean>(() =>
    loadJsonStorage<boolean>(PARTICLES_KEY, true)
  );
  const [zenMode, setZenMode] = useState(false);

  // Persistent Pomodoro timer state lifted above tab views
  const [pomoMode, setPomoMode] = useState<PomodoroMode>('focus');
  const [pomoCustomMinutes, setPomoCustomMinutes] = useState<Record<PomodoroMode, number>>(
    initialPomo.customMinutes
  );
  const [pomoSecondsLeft, setPomoSecondsLeft] = useState(
    initialPomo.customMinutes.focus * 60
  );
  const [pomoRunning, setPomoRunning] = useState(false);
  const [pomoSound, setPomoSound] = useState(true);
  const [pomoCompleted, setPomoCompleted] = useState(initialPomo.completedSessions);
  const [pomoSubjectId, setPomoSubjectId] = useState('');

  // UI state
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [selectedDate, setSelectedDate] = useState<string>(() =>
    todayStr >= initialLocal.config.startDate && todayStr <= initialLocal.config.endDate
      ? todayStr
      : '2027-01-13'
  );
  const [cmdOpen, setCmdOpen] = useState(false);
  const [featureReqOpen, setFeatureReqOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [toast, setToast] = useState<string>('');

  // Subtle global mouse-tracking ambient glow (GPU transform only)
  const rawMouseX = useMotionValue(-300);
  const rawMouseY = useMotionValue(-300);
  const glowX = useSpring(rawMouseX, { stiffness: 70, damping: 24, mass: 0.5 });
  const glowY = useSpring(rawMouseY, { stiffness: 70, damping: 24, mass: 0.5 });

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      rawMouseX.set(e.clientX - 240);
      rawMouseY.set(e.clientY - 240);
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
      }
    };
    window.addEventListener('mousemove', onMove, { passive: true });
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('keydown', onKey);
    };
  }, [rawMouseX, rawMouseY]);

  // Always start at the top when switching spaces (important on mobile)
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [activeTab]);
  const [massBunkModal, setMassBunkModal] = useState<{
    open: boolean;
    date: string;
    slotId?: string;
  }>({ open: false, date: todayStr });
  const [subjectModal, setSubjectModal] = useState<{
    open: boolean;
    editing: Subject | null;
  }>({ open: false, editing: null });
  const [browserNotifEnabled, setBrowserNotifEnabled] = useState(
    typeof Notification !== 'undefined' && Notification.permission === 'granted'
  );

  const prevLatestAnnRef = useRef<number>(0);
  const pomoFocusMetaRef = useRef({
    subjectId: pomoSubjectId,
    minutes: pomoCustomMinutes.focus,
    fallbackSubjectId: subjects[0]?.id ?? 'sub-ch102',
  });
  pomoFocusMetaRef.current = {
    subjectId: pomoSubjectId,
    minutes: pomoCustomMinutes.focus,
    fallbackSubjectId: subjects[0]?.id ?? 'sub-ch102',
  };

  const isAuthenticated = Boolean(fbUser);
  const currentRole: UserRole = isAuthenticated ? cloudRole : previewRole;
  const currentUserId = fbUser?.uid ?? `preview-${previewRole}`;
  const canManageClassWide = currentRole === 'admin' || currentRole === 'cr';
  const showStudentOnboarding =
    isAuthenticated && currentRole === 'student' && !onboardingCompleted;

  const calendarEvents = useMemo(
    () => [...NITRR_SPRING_2027_EVENTS, ...customEvents],
    [customEvents]
  );

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(''), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Pomodoro tick interval (keeps ticking across tab switches!)
  useEffect(() => {
    if (!pomoRunning) return;
    const id = window.setInterval(() => {
      setPomoSecondsLeft((prev) => {
        if (prev <= 1) {
          setPomoRunning(false);
          if (pomoSound) playGentleChime();
          if (pomoMode === 'focus') {
            setPomoCompleted((c) => c + 1);
            const meta = pomoFocusMetaRef.current;
            const entry: StudyLogEntry = {
              id: `log-${Date.now().toString(36)}`,
              subjectId: meta.subjectId || meta.fallbackSubjectId,
              minutes: Math.max(1, meta.minutes),
              date: todayStr,
              createdAtMs: Date.now(),
            };
            setStudyLogs((logs) => [entry, ...logs]);
            showToast('Focus session complete — logged to weekly study hours.');
          } else {
            showToast('Break complete — ready for your next focus session.');
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [pomoRunning, pomoMode, pomoSound, todayStr, showToast]);

  // Persist Pomodoro daily metadata
  useEffect(() => {
    try {
      localStorage.setItem(
        POMODORO_KEY,
        JSON.stringify({
          date: todayStr,
          completedSessions: pomoCompleted,
          customMinutes: pomoCustomMinutes,
        })
      );
    } catch {
      // Ignore storage quota issues
    }
  }, [todayStr, pomoCompleted, pomoCustomMinutes]);

  // Persist personal study tools (study logs, SGPA grades, doc bookmarks)
  useEffect(() => {
    try {
      localStorage.setItem(STUDY_LOGS_KEY, JSON.stringify(studyLogs));
    } catch {
      // Ignore quota
    }
  }, [studyLogs]);

  useEffect(() => {
    try {
      localStorage.setItem(GRADES_KEY, JSON.stringify(grades));
    } catch {
      // Ignore quota
    }
  }, [grades]);

  useEffect(() => {
    try {
      localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(bookmarkedDocIds));
    } catch {
      // Ignore quota
    }
  }, [bookmarkedDocIds]);

  useEffect(() => {
    try {
      localStorage.setItem(SCENE_KEY, JSON.stringify(sceneId));
    } catch {
      // Ignore quota
    }
  }, [sceneId]);

  useEffect(() => {
    try {
      localStorage.setItem(PARTICLES_KEY, JSON.stringify(showParticles));
    } catch {
      // Ignore quota
    }
  }, [showParticles]);

  // Auto-exit Zen mode when navigating away from Study Space
  useEffect(() => {
    if (activeTab !== 'study' && zenMode) {
      setZenMode(false);
    }
  }, [activeTab, zenMode]);

  // Persist local preview state whenever not authenticated
  useEffect(() => {
    if (!authReady || isAuthenticated) return;
    try {
      const payload: LocalState = {
        config,
        subjects,
        slots,
        extraClasses,
        cancellations,
        records,
        baselines,
        announcements,
        chatMessages,
        members,
        polls,
        pollVotes,
        calendarEvents: customEvents,
        tasks,
        resources,
        crAllowlist,
        adminRequests,
        studyLogs,
        lastReadAnnouncementMs,
        profileName,
        profileRollNo,
        profileBranch,
        profileYear,
        previewRole,
      };
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota issues
    }
  }, [
    authReady,
    isAuthenticated,
    config,
    subjects,
    slots,
    extraClasses,
    cancellations,
    records,
    baselines,
    announcements,
    chatMessages,
    members,
    polls,
    pollVotes,
    customEvents,
    tasks,
    resources,
    crAllowlist,
    adminRequests,
    studyLogs,
    lastReadAnnouncementMs,
    profileName,
    profileRollNo,
    profileBranch,
    profileYear,
    previewRole,
  ]);

  // Firebase Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFbUser(user);
      setAuthReady(true);
      if (!user) {
        setCloudLoading(false);
        setHasCloudData(false);
        setOnboardingCompleted(true);
        return;
      }
      setCloudLoading(true);
      try {
        const info = await ensureUserDocsOnSignIn(user);
        setCloudRole(info.role);
        setProfileName(info.displayName);
        setProfileRollNo(info.rollNo);
        setProfileBranch(info.branch);
        setProfileYear(info.year);
        setOnboardingCompleted(info.onboardingCompleted);

        const [snap, cloudEvents, cloudTasks, cloudRes] = await Promise.all([
          fetchClassSnapshot(user.uid),
          fetchCalendarEvents(user.uid),
          fetchChecklistTasks(user.uid),
          fetchSubjectResources(),
        ]);

        if (snap.config) {
          setConfig(snap.config);
          setHasCloudData(true);
        } else {
          setHasCloudData(false);
        }
        setSubjects(snap.subjects);
        setSlots(snap.slots);
        setRecords(snap.records);
        setBaselines(snap.baselines);
        setMembers(snap.members);
        setLastReadAnnouncementMs(snap.lastReadAnnouncementMs);
        setCustomEvents(cloudEvents);
        setTasks(cloudTasks);
        setResources(cloudRes);

        if (info.role === 'admin') {
          const allow = await fetchCrAllowlist();
          setCrAllowlist(allow);
        } else {
          setCrAllowlist([]);
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to sync with cloud database.');
      } finally {
        setCloudLoading(false);
      }
    });
    return unsub;
  }, [showToast]);

  // Real-time Firestore subscriptions (strictly gated on authReady && authenticated)
  useEffect(() => {
    if (!authReady || !fbUser) return;
    const unsubAnn = subscribeAnnouncements((items) => {
      setAnnouncements(items);
      const newest = items.reduce((max, a) => Math.max(max, a.createdAtMs), 0);
      if (
        prevLatestAnnRef.current > 0 &&
        newest > prevLatestAnnRef.current &&
        browserNotifEnabled &&
        typeof Notification !== 'undefined' &&
        Notification.permission === 'granted'
      ) {
        const latestItem = items.find((a) => a.createdAtMs === newest);
        if (latestItem && latestItem.authorId !== fbUser.uid) {
          new Notification(`Notice: ${latestItem.title}`, {
            body: latestItem.body.slice(0, 140),
          });
        }
      }
      prevLatestAnnRef.current = newest;
    });
    const unsubChat = subscribeChatMessages(setChatMessages);
    const unsubCancel = subscribeCancellations(setCancellations);
    const unsubExtras = subscribeExtraClasses(setExtraClasses);
    const unsubPolls = subscribePolls(async (items) => {
      setPolls(items);
      const allVotes: PollVote[] = [];
      for (const p of items.slice(0, 15)) {
        const v = await fetchVotesForPoll(p.id);
        allVotes.push(...v);
      }
      setPollVotes(allVotes);
    });
    const unsubReqs = subscribeAdminRequests(
      cloudRole === 'admin',
      fbUser.uid,
      setAdminRequests
    );

    return () => {
      unsubAnn();
      unsubChat();
      unsubCancel();
      unsubExtras();
      unsubPolls();
      unsubReqs();
    };
  }, [authReady, fbUser, cloudRole, browserNotifEnabled]);

  // Derived analytics — include latest recorded/extra date so Spring 2027 preview shows live numbers before Jan 4
  const latestRecordDate = useMemo(() => {
    let max = '';
    for (const r of records) if (r.date > max) max = r.date;
    for (const ex of extraClasses) if (ex.date > max) max = ex.date;
    return max;
  }, [records, extraClasses]);

  const calcEndDate = useMemo(() => {
    const baseEnd = todayStr > latestRecordDate ? todayStr : latestRecordDate;
    if (!baseEnd) return config.endDate;
    return baseEnd < config.endDate ? baseEnd : config.endDate;
  }, [todayStr, latestRecordDate, config.endDate]);

  const subjectRows = useMemo(
    () =>
      subjects.map((subject) => ({
        subject,
        stats: computeSubjectAttendance(
          subject,
          slots,
          records,
          cancellations,
          config.startDate,
          calcEndDate,
          config.thresholdPercent,
          baselines[subject.id],
          extraClasses
        ),
      })),
    [
      subjects,
      slots,
      records,
      cancellations,
      extraClasses,
      config.startDate,
      calcEndDate,
      config.thresholdPercent,
      baselines,
    ]
  );

  const overallStats = useMemo(
    () =>
      computeOverallAttendance(
        subjectRows.map((r) => r.stats),
        config.thresholdPercent
      ),
    [subjectRows, config.thresholdPercent]
  );

  const dailyOccurrences = useMemo(
    () =>
      buildDailyOccurrences(
        selectedDate,
        subjects,
        slots,
        cancellations,
        records,
        extraClasses
      ),
    [selectedDate, subjects, slots, cancellations, records, extraClasses]
  );

  const dueAlerts = useMemo(
    () => computeUpcomingDueAlerts(calendarEvents, todayStr, 14),
    [calendarEvents, todayStr]
  );

  const unreadAnnCount = useMemo(
    () => announcements.filter((a) => a.createdAtMs > lastReadAnnouncementMs).length,
    [announcements, lastReadAnnouncementMs]
  );

  const urgentAlertCount = dueAlerts.filter((a) => a.severity === 'urgent' || a.severity === 'soon').length;
  const openTaskCount = tasks.filter((t) => !t.completed).length;
  const openAdminRequests =
    currentRole === 'admin' ? adminRequests.filter((r) => r.status === 'open') : [];
  const openAdminReqCount = openAdminRequests.length;
  const bellCount = unreadAnnCount + urgentAlertCount + openAdminReqCount;

  // ---------- Pomodoro Handlers ----------
  function handleSelectPomoMode(nextMode: PomodoroMode) {
    setPomoRunning(false);
    setPomoMode(nextMode);
    setPomoSecondsLeft(pomoCustomMinutes[nextMode] * 60);
  }

  function handleTogglePomoRun() {
    if (pomoSecondsLeft === 0) {
      setPomoSecondsLeft(pomoCustomMinutes[pomoMode] * 60);
    }
    setPomoRunning((r) => !r);
  }

  function handleResetPomo() {
    setPomoRunning(false);
    setPomoSecondsLeft(pomoCustomMinutes[pomoMode] * 60);
  }

  function handleChangePomoMinutes(mode: PomodoroMode, mins: number) {
    setPomoCustomMinutes((prev) => ({ ...prev, [mode]: mins }));
    if (mode === pomoMode && !pomoRunning) {
      setPomoSecondsLeft(mins * 60);
    }
  }

  // ---------- Auth & Onboarding Handlers ----------
  async function handleSignIn() {
    try {
      await signInWithPopup(auth, googleProvider);
      showToast('Signed in with Google.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Sign-in cancelled.');
    }
  }

  async function handleSignOut() {
    await signOut(auth);
    const restored = loadInitialLocalState();
    setConfig(restored.config);
    setSubjects(restored.subjects);
    setSlots(restored.slots);
    setExtraClasses(restored.extraClasses);
    setCancellations(restored.cancellations);
    setRecords(restored.records);
    setBaselines(restored.baselines);
    setAnnouncements(restored.announcements);
    setChatMessages(restored.chatMessages);
    setMembers(restored.members);
    setPolls(restored.polls);
    setPollVotes(restored.pollVotes);
    setCustomEvents(restored.calendarEvents.filter((e) => e.source !== 'official-pdf'));
    setTasks(restored.tasks);
    setResources(restored.resources);
    setCrAllowlist(restored.crAllowlist);
    setAdminRequests(restored.adminRequests);
    setProfileName(restored.profileName);
    setProfileRollNo(restored.profileRollNo);
    setProfileBranch(restored.profileBranch);
    setProfileYear(restored.profileYear);
    setOnboardingCompleted(true);
    showToast('Signed out — returned to Local Preview Mode.');
  }

  async function handleCompleteOnboarding(payload: {
    displayName: string;
    rollNo: string;
    branch: string;
    year: string;
  }) {
    setProfileName(payload.displayName);
    setProfileRollNo(payload.rollNo);
    setProfileBranch(payload.branch);
    setProfileYear(payload.year);
    setOnboardingCompleted(true);
    if (fbUser) {
      await updateOwnOnboardingDoc(
        fbUser.uid,
        payload.displayName,
        payload.rollNo,
        payload.branch,
        payload.year
      );
    }
    showToast('Welcome to ChemDesk!');
  }

  // ---------- Domain Handlers ----------
  async function handleMarkAttendance(
    date: string,
    slotId: string,
    subjectId: string,
    status: AttendanceStatus | null
  ) {
    const id = `${date}_${slotId}`;
    setRecords((prev) => {
      const rest = prev.filter((r) => r.id !== id);
      if (status === null) return rest;
      return [
        ...rest,
        { id, userId: currentUserId, date, slotId, subjectId, status, updatedAtMs: Date.now() },
      ];
    });
    if (fbUser) {
      await saveAttendanceMark(fbUser.uid, date, slotId, subjectId, status);
    }
    showToast(
      status === 'present'
        ? 'Marked present.'
        : status === 'absent'
        ? 'Marked absent.'
        : status === 'medical'
        ? 'Marked medical leave (excused).'
        : 'Attendance mark cleared.'
    );
  }

  async function handleLogCancellation(payload: {
    date: string;
    scope: CancellationScope;
    slotId: string;
    subjectId: string;
    reason: CancellationReason;
    note: string;
  }) {
    const id = `cancel-${Date.now().toString(36)}`;
    const event: CancellationEvent = {
      id,
      ...payload,
      createdBy: currentUserId,
      createdByName: profileName,
      createdAtMs: Date.now(),
    };
    if (fbUser) {
      await saveCancellationDoc({
        id,
        ...payload,
        createdBy: fbUser.uid,
        createdByName: profileName,
      });
    } else {
      setCancellations((prev) => [event, ...prev].sort((a, b) => b.date.localeCompare(a.date)));
    }
    showToast(`${payload.reason} logged — excluded from total class count.`);
  }

  async function handleRestoreCancellation(cancelId: string) {
    if (fbUser) {
      await deleteCancellationDoc(cancelId);
    } else {
      setCancellations((prev) => prev.filter((c) => c.id !== cancelId));
    }
    showToast('Class restored to conducted count.');
  }

  async function handleSaveSubject(subject: Subject) {
    if (fbUser) {
      await saveSubjectDoc(fbUser.uid, subject);
    }
    setSubjects((prev) => {
      const idx = prev.findIndex((s) => s.id === subject.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = subject;
        return next;
      }
      return [...prev, subject].sort((a, b) => a.code.localeCompare(b.code));
    });
    showToast(`Saved ${subject.name}.`);
  }

  async function handleDeleteSubject(subjectId: string) {
    const target = subjects.find((s) => s.id === subjectId);
    if (fbUser) {
      const relatedSlots = slots.filter((s) => s.subjectId === subjectId);
      for (const s of relatedSlots) await deleteScheduleSlotDoc(s.id);
      await deleteSubjectDoc(subjectId);
    }
    setSubjects((prev) => prev.filter((s) => s.id !== subjectId));
    setSlots((prev) => prev.filter((s) => s.subjectId !== subjectId));
    showToast(`Removed ${target?.name ?? 'subject'}.`);
  }

  async function handleSaveBaseline(subjectId: string, basePresent: number, baseTotal: number) {
    setBaselines((prev) => ({
      ...prev,
      [subjectId]: { subjectId, basePresent, baseTotal },
    }));
    if (fbUser) {
      await saveSubjectBaseline(fbUser.uid, subjectId, basePresent, baseTotal);
    }
    showToast('Updated starting attendance offset.');
  }

  async function handleAddSlot(slotInput: Omit<ScheduleSlot, 'id' | 'createdBy'>) {
    const id = `slot-${Date.now().toString(36)}`;
    const slot: ScheduleSlot = { ...slotInput, id, createdBy: currentUserId };
    if (fbUser) {
      await saveScheduleSlotDoc(fbUser.uid, slot);
    }
    setSlots((prev) => [...prev, slot]);
    showToast('Added class slot to timetable.');
  }

  async function handleDeleteSlot(slotId: string) {
    if (fbUser) {
      await deleteScheduleSlotDoc(slotId);
    }
    setSlots((prev) => prev.filter((s) => s.id !== slotId));
    showToast('Removed class slot.');
  }

  async function handleAddExtraClass(
    extraInput: Omit<ExtraClassSession, 'id' | 'createdBy' | 'createdByName' | 'createdAtMs'>
  ) {
    const id = `extra-${Date.now().toString(36)}`;
    const extra: ExtraClassSession = {
      ...extraInput,
      id,
      createdBy: currentUserId,
      createdByName: profileName,
      createdAtMs: Date.now(),
    };
    if (fbUser) {
      await saveExtraClassDoc({
        ...extraInput,
        id,
        createdBy: fbUser.uid,
        createdByName: profileName,
      });
    } else {
      setExtraClasses((prev) =>
        [extra, ...prev].sort(
          (a, b) => b.date.localeCompare(a.date) || a.startTime.localeCompare(b.startTime)
        )
      );
    }
    showToast('Extra class scheduled and added to attendance count.');
  }

  async function handleDeleteExtraClass(extraId: string) {
    if (fbUser) {
      await deleteExtraClassDoc(extraId);
    } else {
      setExtraClasses((prev) => prev.filter((e) => e.id !== extraId));
    }
    showToast('Removed extra class.');
  }

  async function handleImportSchedule(parsed: ParsedScheduleResult, replaceExisting: boolean) {
    const { newSubjects, newSlots } = buildEntitiesFromParsedSchedule(
      parsed,
      subjects,
      currentUserId
    );
    if (fbUser) {
      for (const s of newSubjects) await saveSubjectDoc(fbUser.uid, s);
      if (replaceExisting) {
        for (const old of slots) await deleteScheduleSlotDoc(old.id);
      }
      for (const sl of newSlots) await saveScheduleSlotDoc(fbUser.uid, sl);
    }
    setSubjects((prev) =>
      [...prev, ...newSubjects].sort((a, b) => a.code.localeCompare(b.code))
    );
    setSlots((prev) => (replaceExisting ? newSlots : [...prev, ...newSlots]));
    showToast(`Imported ${newSlots.length} classes from CSV.`);
  }

  async function handleCreateAnnouncement(payload: {
    title: string;
    body: string;
    priority: AnnouncementPriority;
    category: AnnouncementCategory;
    pinned: boolean;
  }) {
    const id = `ann-${Date.now().toString(36)}`;
    const authorRole: 'admin' | 'cr' = currentRole === 'admin' ? 'admin' : 'cr';
    if (fbUser) {
      await saveAnnouncementDoc({
        id,
        ...payload,
        authorId: fbUser.uid,
        authorName: profileName,
        authorRole,
      });
    } else {
      const now = Date.now();
      const item: Announcement = {
        id,
        ...payload,
        authorId: currentUserId,
        authorName: profileName,
        authorRole,
        createdAtMs: now,
        updatedAtMs: now,
      };
      setAnnouncements((prev) =>
        [item, ...prev].sort((a, b) => {
          if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
          return b.createdAtMs - a.createdAtMs;
        })
      );
    }
    showToast('Official announcement published.');
  }

  async function handleTogglePin(id: string, pinned: boolean) {
    if (fbUser) {
      await togglePinAnnouncementDoc(id, pinned);
    } else {
      setAnnouncements((prev) =>
        prev
          .map((a) => (a.id === id ? { ...a, pinned } : a))
          .sort((a, b) => {
            if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
            return b.createdAtMs - a.createdAtMs;
          })
      );
    }
  }

  async function handleDeleteAnnouncement(id: string) {
    if (fbUser) {
      await deleteAnnouncementDoc(id);
    } else {
      setAnnouncements((prev) => prev.filter((a) => a.id !== id));
    }
    showToast('Announcement deleted.');
  }

  async function handleSendChatMessage(body: string) {
    const id = `msg-${Date.now().toString(36)}`;
    if (fbUser) {
      await saveChatMessageDoc({
        id,
        body,
        authorId: fbUser.uid,
        authorName: profileName,
        authorRole: currentRole,
      });
    } else {
      setChatMessages((prev) => [
        ...prev,
        {
          id,
          body,
          authorId: currentUserId,
          authorName: profileName,
          authorRole: currentRole,
          createdAtMs: Date.now(),
        },
      ]);
    }
  }

  async function handleTogglePinChatMessage(id: string, pinned: boolean) {
    if (!canManageClassWide) {
      showToast('Only CR or Admin can pin comments.');
      return;
    }
    setChatMessages((prev) =>
      prev.map((m) => (m.id === id ? { ...m, pinned } : m))
    );
    if (fbUser) {
      await togglePinChatMessageDoc(id, pinned);
    }
    showToast(pinned ? 'Comment pinned for class.' : 'Comment unpinned.');
  }

  async function handleDeleteChatMessage(id: string) {
    if (fbUser) {
      await deleteChatMessageDoc(id);
    } else {
      setChatMessages((prev) => prev.filter((m) => m.id !== id));
    }
  }

  // ---------- Polls ----------
  async function handleCreatePoll(payload: {
    question: string;
    options: string[];
    allowMultiple: boolean;
    linkedMassBunk?: LinkedMassBunkTarget | null;
  }) {
    const id = `poll-${Date.now().toString(36)}`;
    const cleanPayload = {
      question: payload.question,
      options: payload.options,
      allowMultiple: payload.allowMultiple,
      ...(payload.linkedMassBunk ? { linkedMassBunk: payload.linkedMassBunk } : {}),
    };
    if (fbUser) {
      await savePollDoc({
        id,
        ...cleanPayload,
        closed: false,
        authorId: fbUser.uid,
        authorName: profileName,
      });
    } else {
      setPolls((prev) => [
        {
          id,
          ...cleanPayload,
          closed: false,
          authorId: currentUserId,
          authorName: profileName,
          createdAtMs: Date.now(),
        },
        ...prev,
      ]);
    }
    showToast(
      payload.linkedMassBunk
        ? 'Mass bunk poll published with linked class.'
        : 'Poll published.'
    );
  }

  async function handleVotePoll(poll: Poll, selectedIndexes: number[]) {
    setPollVotes((prev) => {
      const rest = prev.filter(
        (v) => !(v.pollId === poll.id && v.userId === currentUserId)
      );
      if (selectedIndexes.length === 0) return rest;
      return [
        ...rest,
        { pollId: poll.id, userId: currentUserId, selectedIndexes, updatedAtMs: Date.now() },
      ];
    });
    if (fbUser) {
      await savePollVoteDoc(poll.id, fbUser.uid, selectedIndexes);
    }
  }

  async function handleTogglePollClosed(pollId: string, closed: boolean) {
    setPolls((prev) => prev.map((p) => (p.id === pollId ? { ...p, closed } : p)));
    if (fbUser) {
      await togglePollClosedDoc(pollId, closed);
    }
  }

  async function handleCloseAndApplyMassBunk(poll: Poll) {
    const target = poll.linkedMassBunk;
    if (!target || poll.appliedCancellationId) return;
    const cancelId = `cancel-${Date.now().toString(36)}`;
    const note = `Passed via class poll: ${poll.question}`;
    if (fbUser) {
      await saveCancellationDoc({
        id: cancelId,
        date: target.date,
        scope: 'slot',
        slotId: target.slotId,
        subjectId: target.subjectId,
        reason: 'Mass Bunk',
        note,
        createdBy: fbUser.uid,
        createdByName: profileName,
      });
      await togglePollClosedDoc(poll.id, true, cancelId);
    } else {
      const ev: CancellationEvent = {
        id: cancelId,
        date: target.date,
        scope: 'slot',
        slotId: target.slotId,
        subjectId: target.subjectId,
        reason: 'Mass Bunk',
        note,
        createdBy: currentUserId,
        createdByName: profileName,
        createdAtMs: Date.now(),
      };
      setCancellations((prev) =>
        [ev, ...prev].sort((a, b) => b.date.localeCompare(a.date))
      );
      setPolls((prev) =>
        prev.map((p) =>
          p.id === poll.id ? { ...p, closed: true, appliedCancellationId: cancelId } : p
        )
      );
    }
    await handleCreateAnnouncement({
      title: `Mass Bunk Confirmed: ${target.label}`,
      body: `Closed poll "${poll.question}" with option 1 winning. This session has been logged as a Mass Bunk and removed from everyone's conducted class count.`,
      category: 'Mass Bunk',
      priority: 'urgent',
      pinned: false,
    });
    showToast(`Cancelled ${target.label} from passed poll.`);
  }

  async function handleDeletePoll(pollId: string) {
    setPolls((prev) => prev.filter((p) => p.id !== pollId));
    setPollVotes((prev) => prev.filter((v) => v.pollId !== pollId));
    if (fbUser) {
      await deletePollDoc(pollId);
    }
    showToast('Poll deleted.');
  }

  // ---------- Calendar ----------
  async function handleAddCalendarEvent(payload: {
    title: string;
    startDate: string;
    endDate: string;
    kind: CalendarEventKind;
    subjectId: string;
    description: string;
    scope: 'class' | 'personal';
  }) {
    const id = `cal-${Date.now().toString(36)}`;
    const ev: CalendarEvent = {
      id,
      ...payload,
      ownerId: currentUserId,
      source: 'user',
      createdAtMs: Date.now(),
    };
    setCustomEvents((prev) => [...prev, ev]);
    if (fbUser) {
      await saveCalendarEventDoc(fbUser.uid, ev);
    }
    showToast('Added deadline to calendar.');
  }

  async function handleDeleteCalendarEvent(ev: CalendarEvent) {
    setCustomEvents((prev) => prev.filter((e) => e.id !== ev.id));
    if (fbUser) {
      await deleteCalendarEventDoc(fbUser.uid, ev.id, ev.scope);
    }
    showToast('Removed calendar event.');
  }

  // ---------- Personal Checklist Tasks ----------
  async function handleAddTask(payload: {
    title: string;
    subjectId: string;
    dueDate: string;
    priority: TaskPriority;
  }) {
    const id = `task-${Date.now().toString(36)}`;
    const newTask: ChecklistTask = {
      id,
      ...payload,
      completed: false,
      createdAtMs: Date.now(),
    };
    setTasks((prev) => [newTask, ...prev]);
    if (fbUser) {
      await saveChecklistTaskDoc(fbUser.uid, newTask, false);
    }
  }

  async function handleToggleTask(task: ChecklistTask) {
    const updated: ChecklistTask = { ...task, completed: !task.completed };
    setTasks((prev) => prev.map((t) => (t.id === task.id ? updated : t)));
    if (fbUser) {
      await saveChecklistTaskDoc(fbUser.uid, updated, true);
    }
  }

  async function handleDeleteTask(taskId: string) {
    setTasks((prev) => prev.filter((t) => t.id !== taskId));
    if (fbUser) {
      await deleteChecklistTaskDoc(fbUser.uid, taskId);
    }
  }

  async function handleClearCompletedTasks() {
    const doneIds = tasks.filter((t) => t.completed).map((t) => t.id);
    setTasks((prev) => prev.filter((t) => !t.completed));
    if (fbUser) {
      for (const id of doneIds) {
        await deleteChecklistTaskDoc(fbUser.uid, id);
      }
    }
    showToast('Cleared completed checklist items.');
  }

  // ---------- Subject Document Space (CR & Admin Uploads) ----------
  async function handleAddResource(payload: {
    subjectId: string;
    category: ResourceCategory;
    title: string;
    url: string;
    notes: string;
  }) {
    const id = `res-${Date.now().toString(36)}`;
    const item: SubjectResource = {
      id,
      ...payload,
      addedBy: currentUserId,
      addedByName: profileName,
      createdAtMs: Date.now(),
    };
    setResources((prev) => [item, ...prev]);
    if (fbUser) {
      await saveSubjectResourceDoc(fbUser.uid, item);
    }
    showToast('Resource added to Subject Vault.');
  }

  async function handleDeleteResource(resourceId: string) {
    setResources((prev) => prev.filter((r) => r.id !== resourceId));
    setBookmarkedDocIds((prev) => prev.filter((id) => id !== resourceId));
    if (fbUser) {
      await deleteSubjectResourceDoc(resourceId);
    }
    showToast('Resource removed.');
  }

  // ---------- Personal Study Tools Handlers ----------
  function handleQuickLogStudy(subjectId: string, minutes: number) {
    const entry: StudyLogEntry = {
      id: `log-${Date.now().toString(36)}`,
      subjectId,
      minutes,
      date: todayStr,
      createdAtMs: Date.now(),
    };
    setStudyLogs((prev) => [entry, ...prev]);
    const name = subjects.find((s) => s.id === subjectId)?.name ?? 'Study';
    showToast(`Logged ${minutes}m for ${name}.`);
  }

  function handleUpdateGrade(subjectId: string, credits: number, grade: NitGradeCode | '') {
    setGrades((prev) => ({
      ...prev,
      [subjectId]: { credits, grade },
    }));
  }

  function handleToggleBookmark(resourceId: string) {
    setBookmarkedDocIds((prev) =>
      prev.includes(resourceId)
        ? prev.filter((id) => id !== resourceId)
        : [...prev, resourceId]
    );
  }

  // ---------- CR Allowlist & Admin Request Inbox ----------
  async function handleAddCrEmail(email: string, label: string) {
    if (fbUser) {
      const saved = await saveCrAllowlistDoc(fbUser.uid, email, label);
      setCrAllowlist((prev) => [saved, ...prev.filter((e) => e.id !== saved.id)]);
    } else {
      const id = emailToCrAllowId(email);
      setCrAllowlist((prev) => [
        { id, email: email.toLowerCase(), label, addedBy: currentUserId, createdAtMs: Date.now() },
        ...prev.filter((e) => e.id !== id),
      ]);
    }
    showToast(`Authorized ${email} as CR.`);
  }

  async function handleRemoveCrEmail(allowId: string) {
    setCrAllowlist((prev) => prev.filter((e) => e.id !== allowId));
    if (fbUser) {
      await deleteCrAllowlistDoc(allowId);
    }
    showToast('Removed CR email authorization.');
  }

  async function handleCreateAdminRequest(payload: {
    category: AdminRequestCategory;
    subject: string;
    message: string;
  }) {
    const id = `req-${Date.now().toString(36)}`;
    const req: AdminRequest = {
      id,
      authorId: currentUserId,
      authorEmail: fbUser?.email?.toLowerCase() ?? 'student@nitrr.ac.in',
      authorName: profileName,
      authorRole: currentRole,
      branch: profileBranch,
      year: profileYear,
      category: payload.category,
      subject: payload.subject,
      message: payload.message,
      status: 'open',
      adminReply: '',
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
    if (fbUser) {
      await saveAdminRequestDoc(req);
    } else {
      setAdminRequests((prev) => [req, ...prev]);
    }
    showToast('Message delivered to Admin inbox.');
  }

  async function handleUpdateAdminRequest(
    requestId: string,
    status: AdminRequestStatus,
    adminReply: string
  ) {
    setAdminRequests((prev) =>
      prev.map((r) =>
        r.id === requestId ? { ...r, status, adminReply, updatedAtMs: Date.now() } : r
      )
    );
    if (fbUser) {
      await updateAdminRequestDoc(requestId, status, adminReply);
    }
    showToast('Request updated.');
  }

  async function handleDeleteAdminRequest(requestId: string) {
    setAdminRequests((prev) => prev.filter((r) => r.id !== requestId));
    if (fbUser) {
      await deleteAdminRequestDoc(requestId);
    }
    showToast('Request deleted.');
  }

  // ---------- Notifications & Settings ----------
  async function handleMarkNotificationsRead() {
    const now = Date.now();
    setLastReadAnnouncementMs(now);
    setNotifOpen(false);
    if (fbUser) {
      await saveLastReadAnnouncement(fbUser.uid, now);
    }
  }

  async function handleToggleBrowserNotif() {
    if (typeof Notification === 'undefined') {
      showToast('Desktop notifications are not supported in this browser.');
      return;
    }
    if (Notification.permission === 'granted') {
      setBrowserNotifEnabled((v) => !v);
      return;
    }
    const perm = await Notification.requestPermission();
    setBrowserNotifEnabled(perm === 'granted');
    showToast(
      perm === 'granted'
        ? 'Desktop notifications enabled.'
        : 'Notification permission was not granted.'
    );
  }

  async function handleUpdateProfile(displayName: string, rollNo: string) {
    setProfileName(displayName);
    setProfileRollNo(rollNo);
    if (fbUser) {
      await updateOwnProfileDoc(fbUser.uid, displayName, rollNo);
    }
    showToast('Profile saved.');
  }

  async function handleUpdateConfig(next: ClassConfig) {
    setConfig(next);
    if (fbUser) {
      await saveClassConfig(fbUser.uid, next);
    }
    showToast('Semester settings updated.');
  }

  async function handleUpdateMemberRole(member: ClassMemberRole, role: UserRole) {
    if (fbUser) {
      await updateMemberRoleDoc(fbUser.uid, member, role);
    }
    setMembers((prev) =>
      prev.map((m) => (m.uid === member.uid ? { ...m, role } : m))
    );
    showToast(`Updated ${member.displayName} to ${role.toUpperCase()}.`);
  }

  async function handleInitializeCloudDefaults() {
    if (!fbUser) return;
    await initializeCloudDefaults(fbUser.uid);
    const snap = await fetchClassSnapshot(fbUser.uid);
    if (snap.config) setConfig(snap.config);
    setSubjects(snap.subjects);
    setSlots(snap.slots);
    setHasCloudData(true);
    showToast('Loaded 5 starter subjects and sample schedule into Cloud Firestore.');
  }

  function handleResetLocalDemo() {
    localStorage.removeItem(LOCAL_STORAGE_KEY);
    localStorage.removeItem(STUDY_LOGS_KEY);
    const fresh = createSeedState();
    setConfig(fresh.config);
    setSubjects(fresh.subjects);
    setSlots(fresh.slots);
    setExtraClasses(fresh.extraClasses);
    setCancellations(fresh.cancellations);
    setRecords(fresh.records);
    setBaselines({});
    setAnnouncements(fresh.announcements);
    setChatMessages(fresh.chatMessages);
    setMembers(fresh.members);
    setPolls(fresh.polls);
    setPollVotes(fresh.pollVotes);
    setCustomEvents(fresh.calendarEvents.filter((e) => e.source !== 'official-pdf'));
    setTasks(fresh.tasks);
    setResources(fresh.resources);
    setCrAllowlist(fresh.crAllowlist);
    setAdminRequests(fresh.adminRequests);
    setStudyLogs(fresh.studyLogs);
    setLastReadAnnouncementMs(Date.now() - 48 * 3600_000);
    showToast('Preview data reset.');
  }

  const isZenActive = zenMode && activeTab === 'study';
  const roleLabel =
    currentRole === 'admin' ? 'Admin' : currentRole === 'cr' ? 'CR' : 'Student';

  return (
    <MotionConfig reducedMotion="user">
    <div className="relative min-h-screen bg-[#090B12] text-[#F7F4EF] overflow-x-clip">
      {/* Subtle interactive mouse-follow ambient aurora */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
        <div className="aurora-orb-a absolute -top-40 -right-24 w-[48vw] h-[48vw] max-w-[680px] max-h-[680px] rounded-full blur-[120px] opacity-35 bg-gradient-to-br from-[#6d48c4]/45 to-[#38bdf8]/20" />
        <div className="aurora-orb-b absolute -bottom-48 -left-28 w-[46vw] h-[46vw] max-w-[640px] max-h-[640px] rounded-full blur-[125px] opacity-30 bg-gradient-to-tr from-[#2c807a]/45 to-[#f2a65a]/25" />
        <motion.div
          style={{ x: glowX, y: glowY }}
          className="hidden lg:block absolute top-0 left-0 w-[480px] h-[480px] rounded-full blur-[110px] opacity-[0.14] bg-[radial-gradient(circle,rgba(242,166,90,0.65)_0%,rgba(139,92,246,0.35)_50%,transparent_75%)] will-change-transform"
        />
      </div>

      {/* Main Full-Width Content Canvas (zero static sidebar) */}
      <div className="relative z-10 flex flex-col min-h-screen">
        {!isZenActive && (
        <header className="sticky top-0 z-30 pt-3 px-3 sm:px-6 lg:px-8 pointer-events-none">
          <div className="pointer-events-auto max-w-[1380px] mx-auto h-14 px-3.5 sm:px-5 rounded-2xl glass-dock flex items-center justify-between gap-3">
            {/* Brand + Active Space */}
            <div className="flex items-center gap-3 min-w-0">
              <motion.a
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.96 }}
                href="#overview"
                onClick={(e) => {
                  e.preventDefault();
                  setActiveTab('overview');
                }}
                className="flex items-center gap-2 text-base sm:text-lg font-bold tracking-tight text-[#F7F4EF] whitespace-nowrap shrink-0"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                <span
                  aria-hidden="true"
                  className="w-2.5 h-2.5 rounded-full bg-gradient-to-br from-[#F2A65A] to-[#4CC9B8] shadow-[0_0_12px_rgba(242,166,90,0.65)]"
                />
                ChemDesk
              </motion.a>
              {activeTab !== 'overview' && (
                <>
                  <span className="hidden sm:inline text-white/20" aria-hidden="true">/</span>
                  <span className="hidden sm:inline text-xs font-medium text-[#CFD2DF] truncate">
                    {NAV_TITLES[activeTab]}
                  </span>
                </>
              )}
              {pomoRunning && activeTab !== 'study' && (
                <motion.button
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  type="button"
                  onClick={() => setActiveTab('study')}
                  className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[#F2A65A]/18 border border-[#F2A65A]/35 text-[11px] font-mono font-semibold text-[#F2A65A] tabular-nums cursor-pointer"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-[#F2A65A] animate-pulse" aria-hidden="true" />
                  {formatTimerSeconds(pomoSecondsLeft)}
                </motion.button>
              )}
            </div>

            {/* Center Quick Jump (Cmd+K) Pill */}
            <motion.button
              type="button"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.97 }}
              onClick={() => setCmdOpen(true)}
              aria-label="Open quick jump palette"
              className="hidden md:flex items-center justify-between gap-4 w-72 px-3.5 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.1] text-xs text-[#9398AC] hover:text-[#F7F4EF] transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 truncate">
                <Search className="w-3.5 h-3.5 text-[#F2A65A]" aria-hidden="true" />
                Jump anywhere or switch vibe...
              </span>
              <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded-md bg-white/[0.08] text-[#CFD2DF]">
                ⌘K
              </kbd>
            </motion.button>

            {/* Right Actions: Search (mobile), Bell, Cancel Class, Profile */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setCmdOpen(true)}
                aria-label="Quick jump"
                className="md:hidden p-2 text-[#CFD2DF] hover:text-[#F7F4EF] hover:bg-white/[0.08] rounded-xl transition-colors cursor-pointer"
              >
                <Search className="w-4 h-4" />
              </button>

              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                onClick={() => setFeatureReqOpen(true)}
                title="Request a feature or send feedback"
                aria-label="Request a feature"
                className="inline-flex items-center gap-1.5 px-2.5 lg:px-3 py-1.5 rounded-xl bg-[#F2A65A]/12 hover:bg-[#F2A65A]/22 border border-[#F2A65A]/30 text-xs font-medium text-[#F2A65A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Lightbulb className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden lg:inline">Request Feature</span>
              </motion.button>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setNotifOpen((o) => !o)}
                  aria-label={`Notifications (${bellCount})`}
                  className="relative p-2 text-[#CFD2DF] hover:text-[#F7F4EF] hover:bg-white/[0.08] rounded-xl transition-colors cursor-pointer"
                >
                  <Bell className="w-4 h-4" />
                  {bellCount > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 bg-[#F2A65A] text-[#17110A] text-[10px] font-mono font-bold rounded-full flex items-center justify-center tabular-nums">
                      {bellCount}
                    </span>
                  )}
                </button>

                <AnimatePresence>
                  {notifOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 10, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 6, scale: 0.97 }}
                      transition={{ type: 'spring', stiffness: 420, damping: 30 }}
                      className="absolute right-0 mt-2.5 w-80 max-w-[calc(100vw-2rem)] glass-panel-strong rounded-3xl shadow-2xl z-40 overflow-hidden"
                    >
                      <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between">
                        <span className="text-xs font-semibold text-[#F7F4EF]">
                          Alerts &amp; Notices
                        </span>
                        <button
                          type="button"
                          onClick={handleMarkNotificationsRead}
                          className="text-xs font-medium text-[#4CC9B8] hover:underline cursor-pointer"
                        >
                          Mark read
                        </button>
                      </div>
                      <div className="max-h-80 overflow-y-auto divide-y divide-white/[0.06]">
                        {openAdminRequests.slice(0, 3).map((req) => (
                          <button
                            key={req.id}
                            type="button"
                            onClick={() => {
                              setActiveTab('settings');
                              setNotifOpen(false);
                            }}
                            className="w-full p-3.5 text-left text-xs bg-[#F2A65A]/[0.06] hover:bg-[#F2A65A]/[0.12] cursor-pointer"
                          >
                            <p className="font-semibold text-[#F2A65A] inline-flex items-center gap-1.5">
                              <Lightbulb className="w-3 h-3" aria-hidden="true" />
                              {req.category}
                            </p>
                            <p className="text-[#F7F4EF] mt-0.5 line-clamp-1">{req.subject}</p>
                            <p className="text-[#9398AC] mt-0.5 line-clamp-1">
                              From {req.authorName}
                            </p>
                          </button>
                        ))}
                        {dueAlerts.slice(0, 3).map(({ event, label, severity }) => (
                          <button
                            key={event.id}
                            type="button"
                            onClick={() => {
                              setActiveTab('calendar');
                              setNotifOpen(false);
                            }}
                            className="w-full p-3.5 text-left text-xs hover:bg-white/[0.06] cursor-pointer"
                          >
                            <p
                              className={`font-semibold ${
                                severity === 'urgent' ? 'text-[#F28298]' : 'text-[#F2A65A]'
                              }`}
                            >
                              {label}
                            </p>
                            <p className="text-[#F7F4EF] mt-0.5 line-clamp-1">{event.title}</p>
                            <p className="text-[#9398AC] font-mono mt-0.5">{event.startDate}</p>
                          </button>
                        ))}
                        {announcements.slice(0, 4).map((ann) => {
                          const unread = ann.createdAtMs > lastReadAnnouncementMs;
                          return (
                            <button
                              key={ann.id}
                              type="button"
                              onClick={() => {
                                setActiveTab('announcements');
                                handleMarkNotificationsRead();
                              }}
                              className={`w-full p-3.5 text-left text-xs hover:bg-white/[0.06] cursor-pointer ${
                                unread ? 'bg-[#4CC9B8]/[0.06]' : ''
                              }`}
                            >
                              <p className="font-semibold text-[#F7F4EF] line-clamp-1">
                                {ann.title}
                              </p>
                              <p className="text-[#9398AC] mt-0.5 line-clamp-2">{ann.body}</p>
                              <p className="text-[#8B90A3] mt-1">
                                {ann.authorName} · {ann.category}
                              </p>
                            </button>
                          );
                        })}
                        {dueAlerts.length === 0 && announcements.length === 0 && (
                          <p className="p-5 text-center text-xs text-[#9398AC]">
                            You are all caught up.
                          </p>
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {canManageClassWide ? (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.95 }}
                  onClick={() => setMassBunkModal({ open: true, date: selectedDate })}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#071312] bg-[#4CC9B8] rounded-xl hover:bg-[#5FD6C6] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                  Cancel Class
                </motion.button>
              ) : (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.95 }}
                  onClick={() => setActiveTab('study')}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#17110A] bg-[#F2A65A] rounded-xl hover:bg-[#F5B777] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Timer className="w-3.5 h-3.5" aria-hidden="true" />
                  Focus
                </motion.button>
              )}

              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                onClick={() => setActiveTab('settings')}
                title={`${profileName} (${roleLabel})`}
                aria-label="Open account and settings"
                className="flex items-center gap-2 px-1 xl:pl-1.5 xl:pr-2.5 py-1 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] transition-colors cursor-pointer"
              >
                <span className="w-6 h-6 rounded-lg bg-gradient-to-br from-[#F2A65A]/80 to-[#A892F2]/80 text-[#0B0D16] text-[11px] font-bold flex items-center justify-center shrink-0">
                  {profileName.trim().charAt(0).toUpperCase() || 'O'}
                </span>
                <span className="hidden xl:inline text-xs font-medium text-[#F7F4EF] max-w-[110px] truncate">
                  {roleLabel}
                </span>
              </motion.button>
            </div>
          </div>
        </header>
        )}

        <main
          className={`flex-1 w-full mx-auto ${
            isZenActive
              ? 'p-3 sm:p-4 max-w-none'
              : 'px-3 sm:px-6 lg:px-8 pt-5 pb-28 sm:pb-32 max-w-[1380px]'
          }`}
        >
          {cloudLoading ? (
            <div className="space-y-4 animate-pulse">
              <div className="h-44 bg-white/[0.04] rounded-3xl" />
              <div className="h-24 bg-white/[0.04] rounded-3xl" />
              <div className="h-72 bg-white/[0.04] rounded-3xl" />
            </div>
          ) : (
            <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 18, scale: 0.985, filter: 'blur(5px)' }}
              animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
              exit={{ opacity: 0, y: -12, scale: 0.99, filter: 'blur(4px)' }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            >
              {activeTab === 'overview' && (
                <OverviewView
                  config={config}
                  selectedDate={selectedDate}
                  onChangeDate={setSelectedDate}
                  overallStats={overallStats}
                  subjectRows={subjectRows}
                  dailyOccurrences={dailyOccurrences}
                  announcements={announcements}
                  dueAlerts={dueAlerts}
                  openTaskCount={openTaskCount}
                  canManageClassWide={canManageClassWide}
                  sceneId={sceneId}
                  onChangeScene={setSceneId}
                  userName={profileName}
                  pomoSecondsLeft={pomoSecondsLeft}
                  pomoTotalSeconds={pomoCustomMinutes[pomoMode] * 60}
                  pomoRunning={pomoRunning}
                  pomoCompleted={pomoCompleted}
                  onTogglePomoRun={handleTogglePomoRun}
                  onResetPomo={handleResetPomo}
                  tasks={tasks}
                  onAddTask={handleAddTask}
                  onToggleTask={handleToggleTask}
                  todayStr={todayStr}
                  onMarkAttendance={handleMarkAttendance}
                  onOpenMassBunk={(date, slotId) =>
                    setMassBunkModal({ open: true, date, slotId })
                  }
                  onRestoreCancellation={handleRestoreCancellation}
                  onNavigate={setActiveTab}
                />
              )}
              {activeTab === 'study' && (
                <StudySpaceView
                  subjects={subjects}
                  todayStr={todayStr}
                  mode={pomoMode}
                  secondsLeft={pomoSecondsLeft}
                  totalSeconds={pomoCustomMinutes[pomoMode] * 60}
                  isRunning={pomoRunning}
                  soundEnabled={pomoSound}
                  completedSessions={pomoCompleted}
                  focusSubjectId={pomoSubjectId}
                  customMinutes={pomoCustomMinutes}
                  onSelectMode={handleSelectPomoMode}
                  onToggleRun={handleTogglePomoRun}
                  onResetTimer={handleResetPomo}
                  onToggleSound={() => setPomoSound((s) => !s)}
                  onChangeFocusSubject={setPomoSubjectId}
                  onChangeCustomMinutes={handleChangePomoMinutes}
                  tasks={tasks}
                  onAddTask={handleAddTask}
                  onToggleTask={handleToggleTask}
                  onDeleteTask={handleDeleteTask}
                  onClearCompletedTasks={handleClearCompletedTasks}
                  sceneId={sceneId}
                  userName={profileName}
                  onChangeScene={setSceneId}
                  showParticles={showParticles}
                  onToggleParticles={() => setShowParticles((p) => !p)}
                  zenMode={zenMode}
                  onToggleZenMode={() => setZenMode((z) => !z)}
                />
              )}
              {activeTab === 'calendar' && (
                <CalendarView
                  todayStr={todayStr}
                  events={calendarEvents}
                  subjects={subjects}
                  currentUserId={currentUserId}
                  canManageClassWide={canManageClassWide}
                  onAddEvent={handleAddCalendarEvent}
                  onDeleteEvent={handleDeleteCalendarEvent}
                  tasks={tasks}
                  onAddTask={handleAddTask}
                  onToggleTask={handleToggleTask}
                  onDeleteTask={handleDeleteTask}
                />
              )}
              {activeTab === 'attendance' && (
                <AttendanceView
                  config={config}
                  subjectRows={subjectRows}
                  baselines={baselines}
                  slots={slots}
                  extraClasses={extraClasses}
                  cancellations={cancellations}
                  canManageClassWide={canManageClassWide}
                  onAddSubject={() => setSubjectModal({ open: true, editing: null })}
                  onEditSubject={(sub) => setSubjectModal({ open: true, editing: sub })}
                  onDeleteSubject={handleDeleteSubject}
                  onSaveBaseline={handleSaveBaseline}
                />
              )}
              {activeTab === 'documents' && (
                <DocumentsView
                  subjects={subjects}
                  resources={resources}
                  canUploadResources={canManageClassWide}
                  bookmarkedIds={bookmarkedDocIds}
                  onToggleBookmark={handleToggleBookmark}
                  onAddResource={handleAddResource}
                  onDeleteResource={handleDeleteResource}
                />
              )}
              {activeTab === 'schedule' && (
                <ScheduleView
                  todayStr={todayStr}
                  subjects={subjects}
                  slots={slots}
                  extraClasses={extraClasses}
                  cancellations={cancellations}
                  canManageClassWide={canManageClassWide}
                  onAddSlot={handleAddSlot}
                  onDeleteSlot={handleDeleteSlot}
                  onAddExtraClass={handleAddExtraClass}
                  onDeleteExtraClass={handleDeleteExtraClass}
                  onOpenMassBunk={(date, slotId) =>
                    setMassBunkModal({ open: true, date, slotId })
                  }
                  onRestoreCancellation={handleRestoreCancellation}
                />
              )}
              {activeTab === 'announcements' && (
                <AnnouncementsView
                  announcements={announcements}
                  chatMessages={chatMessages}
                  polls={polls}
                  pollVotes={pollVotes}
                  subjects={subjects}
                  slots={slots}
                  todayStr={todayStr}
                  currentRole={currentRole}
                  currentUserId={currentUserId}
                  canPostAnnouncements={canManageClassWide}
                  browserNotifEnabled={browserNotifEnabled}
                  onToggleBrowserNotif={handleToggleBrowserNotif}
                  onCreateAnnouncement={handleCreateAnnouncement}
                  onTogglePin={handleTogglePin}
                  onDeleteAnnouncement={handleDeleteAnnouncement}
                  onSendChatMessage={handleSendChatMessage}
                  onTogglePinChatMessage={handleTogglePinChatMessage}
                  onDeleteChatMessage={handleDeleteChatMessage}
                  onCreatePoll={handleCreatePoll}
                  onVotePoll={handleVotePoll}
                  onTogglePollClosed={handleTogglePollClosed}
                  onCloseAndApplyMassBunk={handleCloseAndApplyMassBunk}
                  onDeletePoll={handleDeletePoll}
                />
              )}
              {activeTab === 'settings' && (
                <SettingsView
                  isAuthenticated={isAuthenticated}
                  userEmail={fbUser?.email || ''}
                  userName={profileName}
                  userRollNo={profileRollNo}
                  userBranch={profileBranch}
                  userYear={profileYear}
                  currentUserId={currentUserId}
                  currentRole={currentRole}
                  config={config}
                  members={members}
                  crAllowlist={crAllowlist}
                  adminRequests={adminRequests}
                  canManageClassWide={canManageClassWide}
                  hasCloudData={hasCloudData}
                  onSignIn={handleSignIn}
                  onSignOut={handleSignOut}
                  onUpdateProfile={handleUpdateProfile}
                  onUpdateConfig={handleUpdateConfig}
                  onUpdateMemberRole={handleUpdateMemberRole}
                  onAddCrEmail={handleAddCrEmail}
                  onRemoveCrEmail={handleRemoveCrEmail}
                  onCreateAdminRequest={handleCreateAdminRequest}
                  onUpdateAdminRequest={handleUpdateAdminRequest}
                  onDeleteAdminRequest={handleDeleteAdminRequest}
                  onInitializeCloudDefaults={handleInitializeCloudDefaults}
                  onResetLocalDemo={handleResetLocalDemo}
                  previewRole={previewRole}
                  onChangePreviewRole={setPreviewRole}
                />
              )}
            </motion.div>
            </AnimatePresence>
          )}
        </main>
      </div>

      {/* macOS-style Magnifying Floating Glass Bottom Dock (Desktop) & Labelled Tab Bar (Mobile) */}
      {!isZenActive && (
        <FloatingDock
          items={NAV_ITEMS}
          activeTab={activeTab}
          onSelect={setActiveTab}
          pomoRunning={pomoRunning}
          pomoSecondsLeft={pomoSecondsLeft}
          unreadAnnCount={unreadAnnCount}
          openAdminReqCount={openAdminReqCount}
          sceneId={sceneId}
          onChangeScene={setSceneId}
          canManageClassWide={canManageClassWide}
          onOpenMassBunk={() => setMassBunkModal({ open: true, date: selectedDate })}
          onOpenFeatureRequest={() => setFeatureReqOpen(true)}
        />
      )}

      {/* Quick Jump Command Palette (Cmd/Ctrl+K) */}
      <CommandPalette
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        navItems={NAV_ITEMS}
        onNavigate={setActiveTab}
        sceneId={sceneId}
        onChangeScene={setSceneId}
        pomoRunning={pomoRunning}
        onTogglePomoRun={handleTogglePomoRun}
        canManageClassWide={canManageClassWide}
        onOpenMassBunk={() => setMassBunkModal({ open: true, date: selectedDate })}
        onOpenFeatureRequest={() => setFeatureReqOpen(true)}
      />

      {/* Modals */}
      <MassBunkModal
        open={massBunkModal.open}
        defaultDate={massBunkModal.date}
        defaultSlotId={massBunkModal.slotId}
        subjects={subjects}
        slots={slots}
        canManageClassWide={canManageClassWide}
        existingCancellations={cancellations}
        onClose={() => setMassBunkModal((m) => ({ ...m, open: false }))}
        onSubmit={handleLogCancellation}
      />
      <SubjectModal
        open={subjectModal.open}
        editing={subjectModal.editing}
        onClose={() => setSubjectModal({ open: false, editing: null })}
        onSave={handleSaveSubject}
      />
      <StudentOnboardingModal
        open={showStudentOnboarding}
        displayName={profileName}
        userEmail={fbUser?.email || ''}
        initialRollNo={profileRollNo}
        onComplete={handleCompleteOnboarding}
      />
      <FeatureRequestModal
        open={featureReqOpen}
        onClose={() => setFeatureReqOpen(false)}
        isAdmin={currentRole === 'admin'}
        openCount={openAdminReqCount}
        onOpenInbox={() => setActiveTab('settings')}
        onSubmit={handleCreateAdminRequest}
      />

      <AnimatePresence>
        {toast && (
          <motion.div
            key="app-toast"
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 420, damping: 30 }}
            className="fixed bottom-24 right-5 z-50 flex items-center gap-2 px-4 py-2.5 glass-panel-strong text-[#F7F4EF] text-xs font-medium rounded-2xl"
          >
            <CheckCircle2 className="w-4 h-4 text-[#4CC9B8] shrink-0" aria-hidden="true" />
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
    </MotionConfig>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ChemDeskApp />
    </ErrorBoundary>
  );
}
