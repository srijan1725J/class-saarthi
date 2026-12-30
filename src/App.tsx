import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AnimatePresence,
  MotionConfig,
  motion,
} from 'framer-motion';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  FolderOpen,
  LayoutDashboard,
  Lightbulb,
  MessageSquareText,
  Shield,
  Undo2,
  UserCircle2,
} from 'lucide-react';
import type {
  AdminRequest,
  AdminRequestCategory,
  AdminRequestStatus,
  AdminUserRecord,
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
  PersonalTimeBlock,
  Poll,
  PollVote,
  PomodoroMode,
  ResourceCategory,
  ScheduleSlot,
  StudyLogEntry,
  Subject,
  SubjectBaseline,
  SubjectResource,
  TaskPriority,
  UserRole,
  WorkspaceAllowlistEntry,
} from './types/domain';
import {
  buildCalendarHolidayCancellations,
  buildDailyOccurrences,
  computeOverallAttendance,
  computeSubjectAttendance,
  formatDateISO,
} from './utils/attendanceMath';
import { computeUpcomingDueAlerts } from './utils/studentTools';
import {
  buildEntitiesFromParsedSchedule,
  type ParsedScheduleResult,
} from './utils/scheduleParser';
import { NITRR_SPRING_2027_EVENTS } from './data/academicCalendar2027';
import { createSeedState, DEFAULT_SLOTS, DEFAULT_SUBJECTS } from './data/seedData';
import {
  auth,
  clearWorkspaceAccessToken,
  googleBasicProvider,
  googleWorkspaceProvider,
  setWorkspaceAccessToken,
  testConnection,
} from './firebase/client';
import {
  WorkspaceAuthError,
  createGoogleCalendarEvent,
  createGoogleTask,
  deleteGoogleCalendarEvent,
  deleteGoogleTask,
  fetchGoogleCalendarEvents,
  fetchGoogleTasks,
  toggleGoogleTask,
  type GoogleCalendarEventItem,
  type GoogleTaskItem,
} from './utils/googleWorkspace';
import {
  deleteAdminRequestDoc,
  deleteAnnouncementDoc,
  deleteCalendarEventDoc,
  deleteCancellationDoc,
  deleteChatMessageDoc,
  deleteChecklistTaskDoc,
  deleteCrAllowlistDoc,
  deleteExtraClassDoc,
  deletePersonalBlockDoc,
  deletePollDoc,
  deleteScheduleSlotDoc,
  deleteSubjectDoc,
  deleteSubjectResourceDoc,
  deleteWorkspaceAllowlistDoc,
  emailToCrAllowId,
  ensureUserDocsOnSignIn,
  fetchAllUsersForAdmin,
  fetchCalendarEvents,
  fetchChecklistTasks,
  fetchClassSnapshot,
  fetchCrAllowlist,
  fetchPersonalBlocks,
  fetchSubjectResources,
  fetchVotesForPoll,
  fetchWorkspaceAllowlist,
  addDefaultLabsToCloud,
  initializeCloudDefaults,
  restoreAttendanceMarksBatch,
  saveAdminRequestDoc,
  saveAnnouncementDoc,
  saveAttendanceMark,
  saveAttendanceMarksBatch,
  saveCalendarEventDoc,
  saveCancellationDoc,
  saveChatMessageDoc,
  saveChatRetentionDays,
  saveChecklistTaskDoc,
  saveClassConfig,
  saveCrAllowlistDoc,
  saveExtraClassDoc,
  saveLastReadAnnouncement,
  savePersonalBlockDoc,
  savePollDoc,
  savePollVoteDoc,
  saveScheduleSlotDoc,
  saveSubjectBaseline,
  saveSubjectDoc,
  saveSubjectResourceDoc,
  saveWorkspaceAllowlistDoc,
  subscribeAdminRequests,
  subscribeAnnouncements,
  subscribeCancellations,
  subscribeChatMessages,
  subscribeClassConfig,
  subscribeExtraClasses,
  subscribeOwnWorkspaceAccess,
  subscribePolls,
  subscribeScheduleSlots,
  subscribeSubjectResources,
  subscribeSubjects,
  togglePinAnnouncementDoc,
  togglePinChatMessageDoc,
  togglePollClosedDoc,
  updateAdminRequestDoc,
  updateMemberRoleDoc,
  updateOwnOnboardingDoc,
} from './firebase/service';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OverviewView } from './components/OverviewView';
import type { StudySceneId } from './components/AmbientBackdrop';
import { AttendanceView } from './components/AttendanceView';
import { DocumentsView } from './components/DocumentsView';
import { ScheduleView } from './components/ScheduleView';
import { AnnouncementsView } from './components/AnnouncementsView';
import { SettingsView } from './components/SettingsView';
import { AdminView } from './components/AdminView';
import { MassBunkModal } from './components/MassBunkModal';
import { SubjectModal } from './components/SubjectModal';
import { StudentOnboardingModal } from './components/StudentOnboardingModal';
import { FeatureRequestModal } from './components/FeatureRequestModal';
import { FocusHeader } from './components/FocusHeader';
import { ThemePickerModal } from './components/ThemePickerModal';
import { CommandPalette } from './components/CommandPalette';
import { StudyAssistantDrawer } from './components/StudyAssistantDrawer';
import { LoginScreen } from './components/LoginScreen';
import {
  applyFocusTheme,
  hydrateFocusTheme,
  type FocusThemeId,
} from './utils/focusTheme';
import {
  isSoundEnabled,
  playTap,
  playUndo,
  toggleSound,
} from './utils/focusFeedback';

const LOCAL_STORAGE_KEY = 'chemdesk_nitrr_state_v3';
const POMODORO_KEY = 'chemdesk_pomodoro_v1';
const STUDY_LOGS_KEY = 'chemdesk_study_logs_v1';
const GRADES_KEY = 'chemdesk_grades_v1';
const BOOKMARKS_KEY = 'chemdesk_doc_bookmarks_v1';
const SCENE_KEY = 'chemdesk_scene_v1';
const PARTICLES_KEY = 'chemdesk_particles_v1';
const PERSONAL_BLOCKS_KEY = 'sarthi_personal_blocks';

function scopedKey(baseKey: string, uid: string): string {
  return `${baseKey}_${uid}`;
}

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
          previewRole: 'student',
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
    previewRole: 'student',
  };
}

function loadPomodoroMeta(
  todayStr: string,
  storageKey = POMODORO_KEY
): {
  completedSessions: number;
  customMinutes: Record<PomodoroMode, number>;
} {
  try {
    const raw = localStorage.getItem(storageKey);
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
  { id: 'schedule', label: 'Schedule', icon: CalendarDays },
  { id: 'attendance', label: 'Attendance', icon: ClipboardCheck },
  { id: 'announcements', label: 'Chat', icon: MessageSquareText },
  { id: 'documents', label: 'Notes', icon: FolderOpen },
  { id: 'settings', label: 'Profile', icon: UserCircle2 },
];

function ClassSarthiApp() {
  const initialLocal = useMemo(() => loadInitialLocalState(), []);
  const todayStr = useMemo(() => formatDateISO(new Date()), []);
  const initialPomo = useMemo(() => loadPomodoroMeta(todayStr), [todayStr]);

  // Auth & onboarding state
  const [authReady, setAuthReady] = useState(false);
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [cloudRole, setCloudRole] = useState<UserRole>('student');
  const [adminViewMode, setAdminViewMode] = useState<UserRole>('admin');
  const [cloudLoading, setCloudLoading] = useState(false);
  const [hasCloudData, setHasCloudData] = useState(false);
  const [onboardingCompleted, setOnboardingCompleted] = useState(true);
  const loadedPersonalUidRef = useRef<string | null>(null);
  // In-memory Google Workspace OAuth token & synced data (token never persisted in web storage)
  const [workspaceToken, setWorkspaceToken] = useState<string | null>(null);
  const [googleEvents, setGoogleEvents] = useState<GoogleCalendarEventItem[]>([]);
  const [googleTasks, setGoogleTasks] = useState<GoogleTaskItem[]>([]);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [googleError, setGoogleError] = useState<string | null>(null);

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
  const [workspaceAllowlist, setWorkspaceAllowlist] = useState<WorkspaceAllowlistEntry[]>([]);
  const [adminUsers, setAdminUsers] = useState<AdminUserRecord[]>([]);
  const [ownWorkspaceAllowed, setOwnWorkspaceAllowed] = useState(false);
  const [loadingAdminData, setLoadingAdminData] = useState(false);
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
  const [personalBlocks, setPersonalBlocks] = useState<PersonalTimeBlock[]>(() =>
    loadJsonStorage<PersonalTimeBlock[]>(PERSONAL_BLOCKS_KEY, [])
  );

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
  const [scheduleViewMode, setScheduleViewMode] = useState<'week' | 'month' | 'timeline'>('week');
  const [selectedDate, setSelectedDate] = useState<string>(() =>
    todayStr >= initialLocal.config.startDate && todayStr <= initialLocal.config.endDate
      ? todayStr
      : '2027-01-13'
  );
  const [cmdOpen, setCmdOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [featureReqOpen, setFeatureReqOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [themePickerOpen, setThemePickerOpen] = useState(false);
  const [focusThemeId, setFocusThemeId] = useState<FocusThemeId>(() => hydrateFocusTheme());
  const [soundOn, setSoundOn] = useState<boolean>(() => isSoundEnabled());
  const [toast, setToast] = useState<{
    id: number;
    message: string;
    onUndo?: () => Promise<void> | void;
  } | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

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
  const actualRole: UserRole = isAuthenticated ? cloudRole : 'student';
  const isRealAdmin = actualRole === 'admin';
  const currentRole: UserRole = isRealAdmin ? adminViewMode : actualRole;
  const currentUserId = fbUser?.uid ?? 'preview-student';
  const canManageClassWide = currentRole === 'admin' || currentRole === 'cr';
  const isWorkspaceApproved =
    isAuthenticated && Boolean(fbUser?.emailVerified) && ownWorkspaceAllowed;
  const showStudentOnboarding =
    isAuthenticated && actualRole === 'student' && !onboardingCompleted;
  const dockNavItems = useMemo(
    () =>
      canManageClassWide
        ? [
            ...NAV_ITEMS,
            {
              id: 'admin' as NavTab,
              label: currentRole === 'admin' ? 'Admin' : 'CR Console',
              icon: Shield,
            },
          ]
        : NAV_ITEMS,
    [canManageClassWide, currentRole]
  );

  useEffect(() => {
    if (!isRealAdmin && adminViewMode !== 'admin') {
      setAdminViewMode('admin');
    }
  }, [isRealAdmin, adminViewMode]);

  useEffect(() => {
    if (activeTab === 'admin' && !canManageClassWide) {
      setActiveTab('overview');
    } else if (activeTab === 'calendar') {
      setScheduleViewMode('month');
      setActiveTab('schedule');
    }
  }, [activeTab, canManageClassWide]);

  const handleNavigate = useCallback((tab: NavTab) => {
    if (tab === 'calendar') {
      setScheduleViewMode('month');
      setActiveTab('schedule');
      return;
    }
    setActiveTab(tab);
  }, []);

  useEffect(() => {
    if (isAuthenticated) return;
    try {
      localStorage.setItem(PERSONAL_BLOCKS_KEY, JSON.stringify(personalBlocks));
    } catch {
      // ignore storage errors
    }
  }, [isAuthenticated, personalBlocks]);

  const calendarEvents = useMemo(
    () => [...NITRR_SPRING_2027_EVENTS, ...customEvents],
    [customEvents]
  );

  const showToast = useCallback((message: string, onUndo?: () => Promise<void> | void) => {
    setToast({ id: Date.now(), message, onUndo });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const delay = toast.onUndo ? 5500 : 3200;
    const t = window.setTimeout(() => setToast(null), delay);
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

  // Persist Pomodoro daily metadata scoped to signed-in user
  useEffect(() => {
    if (!fbUser || loadedPersonalUidRef.current !== fbUser.uid) return;
    try {
      localStorage.setItem(
        scopedKey(POMODORO_KEY, fbUser.uid),
        JSON.stringify({
          date: todayStr,
          completedSessions: pomoCompleted,
          customMinutes: pomoCustomMinutes,
        })
      );
    } catch {
      // Ignore storage quota issues
    }
  }, [fbUser, todayStr, pomoCompleted, pomoCustomMinutes]);

  // Persist personal study tools scoped per Google user (study logs, SGPA grades, doc bookmarks, preferences)
  useEffect(() => {
    if (!fbUser || loadedPersonalUidRef.current !== fbUser.uid) return;
    try {
      localStorage.setItem(scopedKey(STUDY_LOGS_KEY, fbUser.uid), JSON.stringify(studyLogs));
    } catch {
      // Ignore quota
    }
  }, [fbUser, studyLogs]);

  useEffect(() => {
    if (!fbUser || loadedPersonalUidRef.current !== fbUser.uid) return;
    try {
      localStorage.setItem(scopedKey(GRADES_KEY, fbUser.uid), JSON.stringify(grades));
    } catch {
      // Ignore quota
    }
  }, [fbUser, grades]);

  useEffect(() => {
    if (!fbUser || loadedPersonalUidRef.current !== fbUser.uid) return;
    try {
      localStorage.setItem(scopedKey(BOOKMARKS_KEY, fbUser.uid), JSON.stringify(bookmarkedDocIds));
    } catch {
      // Ignore quota
    }
  }, [fbUser, bookmarkedDocIds]);

  useEffect(() => {
    if (!fbUser || loadedPersonalUidRef.current !== fbUser.uid) return;
    try {
      localStorage.setItem(scopedKey(SCENE_KEY, fbUser.uid), JSON.stringify(sceneId));
    } catch {
      // Ignore quota
    }
  }, [fbUser, sceneId]);

  useEffect(() => {
    if (!fbUser || loadedPersonalUidRef.current !== fbUser.uid) return;
    try {
      localStorage.setItem(scopedKey(PARTICLES_KEY, fbUser.uid), JSON.stringify(showParticles));
    } catch {
      // Ignore quota
    }
  }, [fbUser, showParticles]);

  // Skip overwriting unauthenticated preview cache
  useEffect(() => {
    if (!authReady || isAuthenticated) return;
    if (!fbUser) return;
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
    fbUser,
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
        loadedPersonalUidRef.current = null;
        clearWorkspaceAccessToken();
        setWorkspaceToken(null);
        setGoogleEvents([]);
        setGoogleTasks([]);
        setGoogleError(null);
        setCloudLoading(false);
        setHasCloudData(false);
        setOnboardingCompleted(true);
        setRecords([]);
        setBaselines({});
        setTasks([]);
        setPersonalBlocks([]);
        setCustomEvents([]);
        setStudyLogs([]);
        setGrades({});
        setBookmarkedDocIds([]);
        setProfileName('');
        setProfileRollNo('');
        setProfileBranch('');
        setProfileYear('');
        setWorkspaceAllowlist([]);
        setAdminUsers([]);
        setOwnWorkspaceAllowed(false);
        setCloudRole('student');
        setPomoRunning(false);
        setPomoCompleted(0);
        return;
      }

      // Load this specific student's isolated personal local data
      const uid = user.uid;
      const userPomo = loadPomodoroMeta(todayStr, scopedKey(POMODORO_KEY, uid));
      setStudyLogs(loadJsonStorage<StudyLogEntry[]>(scopedKey(STUDY_LOGS_KEY, uid), []));
      setGrades(loadJsonStorage<GradeSelectionMap>(scopedKey(GRADES_KEY, uid), {}));
      setBookmarkedDocIds(loadJsonStorage<string[]>(scopedKey(BOOKMARKS_KEY, uid), []));
      setSceneId(loadJsonStorage<StudySceneId>(scopedKey(SCENE_KEY, uid), 'twilight'));
      setShowParticles(loadJsonStorage<boolean>(scopedKey(PARTICLES_KEY, uid), true));
      setPomoCustomMinutes(userPomo.customMinutes);
      setPomoCompleted(userPomo.completedSessions);
      setPomoSecondsLeft(userPomo.customMinutes.focus * 60);
      setPomoRunning(false);
      loadedPersonalUidRef.current = uid;

      setCloudLoading(true);
      void testConnection();
      try {
        const info = await ensureUserDocsOnSignIn(user);
        setCloudRole(info.role);
        setProfileName(info.displayName);
        setProfileRollNo(info.rollNo);
        setProfileBranch(info.branch);
        setProfileYear(info.year);
        setOnboardingCompleted(info.onboardingCompleted);

        const [snap, cloudEvents, cloudTasks, cloudRes, cloudPersonalBlocks] = await Promise.all([
          fetchClassSnapshot(user.uid),
          fetchCalendarEvents(user.uid),
          fetchChecklistTasks(user.uid),
          fetchSubjectResources(),
          fetchPersonalBlocks(user.uid),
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
        setPersonalBlocks(cloudPersonalBlocks);

        if (info.role === 'admin') {
          const [allow, wsAllow, allUsers] = await Promise.all([
            fetchCrAllowlist(),
            fetchWorkspaceAllowlist(),
            fetchAllUsersForAdmin(),
          ]);
          setCrAllowlist(allow);
          setWorkspaceAllowlist(wsAllow);
          setAdminUsers(allUsers);
        } else {
          setCrAllowlist([]);
          setWorkspaceAllowlist([]);
          setAdminUsers([]);
          setOwnWorkspaceAllowed(false);
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to sync with cloud database.');
      } finally {
        setCloudLoading(false);
      }
    });
    return unsub;
  }, [showToast, todayStr]);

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
    const unsubConfig = subscribeClassConfig((cfg) => {
      if (cfg) {
        setConfig(cfg);
        setHasCloudData(true);
      }
    });
    const unsubSubjects = subscribeSubjects(setSubjects);
    const unsubSlots = subscribeScheduleSlots(setSlots);
    const unsubResources = subscribeSubjectResources(setResources);
    const unsubWorkspaceAccess = !fbUser.email
      ? () => {}
      : subscribeOwnWorkspaceAccess(fbUser.email, (allowed) => {
          setOwnWorkspaceAllowed(allowed);
          if (!allowed) {
            clearWorkspaceAccessToken();
            setWorkspaceToken(null);
            setGoogleEvents([]);
            setGoogleTasks([]);
            setGoogleError(null);
          }
        });

    return () => {
      unsubAnn();
      unsubChat();
      unsubCancel();
      unsubExtras();
      unsubPolls();
      unsubReqs();
      unsubConfig();
      unsubSubjects();
      unsubSlots();
      unsubResources();
      unsubWorkspaceAccess();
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

  const effectiveCancellations = useMemo(
    () => [
      ...cancellations,
      ...buildCalendarHolidayCancellations(calendarEvents, cancellations),
    ],
    [cancellations, calendarEvents]
  );

  const effectiveSlots = useMemo(
    () =>
      slots
        .filter((s) => !s.id.endsWith('-g2'))
        .map((s) => {
          const cleanedRoom = s.room.replace(/\s*\(G[12]\)\s*$/i, '').trim();
          return cleanedRoom === s.room ? s : { ...s, room: cleanedRoom };
        }),
    [slots]
  );

  const subjectRows = useMemo(
    () =>
      subjects.map((subject) => ({
        subject,
        stats: computeSubjectAttendance(
          subject,
          effectiveSlots,
          records,
          effectiveCancellations,
          config.startDate,
          calcEndDate,
          config.thresholdPercent,
          baselines[subject.id],
          extraClasses
        ),
      })),
    [
      subjects,
      effectiveSlots,
      records,
      effectiveCancellations,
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
        effectiveSlots,
        effectiveCancellations,
        records,
        extraClasses
      ),
    [selectedDate, subjects, effectiveSlots, effectiveCancellations, records, extraClasses]
  );

  const todayOccurrences = useMemo(
    () =>
      buildDailyOccurrences(
        todayStr,
        subjects,
        effectiveSlots,
        effectiveCancellations,
        records,
        extraClasses
      ),
    [todayStr, subjects, effectiveSlots, effectiveCancellations, records, extraClasses]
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

  // ---------- Google Calendar & Tasks Live Sync ----------
  const handleWorkspaceAuthFailure = useCallback((err: unknown) => {
    if (err instanceof WorkspaceAuthError) {
      clearWorkspaceAccessToken();
      setWorkspaceToken(null);
      setGoogleError('Google session expired. Tap Reconnect to sync Calendar & Tasks.');
      return true;
    }
    return false;
  }, []);

  const refreshGoogleWorkspace = useCallback(
    async (explicitToken?: string | null) => {
      const token = explicitToken ?? workspaceToken;
      if (!token) return;
      setGoogleLoading(true);
      setGoogleError(null);
      try {
        const now = new Date();
        const timeMin = new Date(now.getFullYear(), now.getMonth() - 2, 1).toISOString();
        const timeMax = new Date(now.getFullYear(), now.getMonth() + 6, 1).toISOString();
        const [evItems, taskItems] = await Promise.all([
          fetchGoogleCalendarEvents(token, timeMin, timeMax),
          fetchGoogleTasks(token),
        ]);
        setGoogleEvents(evItems);
        setGoogleTasks(taskItems);
      } catch (err) {
        if (!handleWorkspaceAuthFailure(err)) {
          setGoogleError(
            err instanceof Error ? err.message : 'Could not load Google Calendar & Tasks.'
          );
        }
      } finally {
        setGoogleLoading(false);
      }
    },
    [workspaceToken, handleWorkspaceAuthFailure]
  );

  async function handleAddGoogleEvent(payload: {
    summary: string;
    startDate: string;
    endDate: string;
    description?: string;
  }) {
    if (!workspaceToken) return;
    try {
      const created = await createGoogleCalendarEvent(workspaceToken, payload);
      setGoogleEvents((prev) => [...prev, created]);
      showToast('Added to Google Calendar.');
    } catch (err) {
      if (!handleWorkspaceAuthFailure(err)) {
        showToast(err instanceof Error ? err.message : 'Could not add Google Calendar event.');
      }
    }
  }

  async function handleDeleteGoogleEvent(eventId: string) {
    if (!workspaceToken) return;
    try {
      await deleteGoogleCalendarEvent(workspaceToken, eventId);
      setGoogleEvents((prev) => prev.filter((e) => e.id !== eventId));
      showToast('Deleted from Google Calendar.');
    } catch (err) {
      if (!handleWorkspaceAuthFailure(err)) {
        showToast(err instanceof Error ? err.message : 'Could not delete Google Calendar event.');
      }
    }
  }

  async function handleAddGoogleTask(payload: { title: string; dueDate?: string }) {
    if (!workspaceToken) return;
    try {
      const created = await createGoogleTask(workspaceToken, payload);
      setGoogleTasks((prev) => [created, ...prev]);
      showToast('Added to Google Tasks.');
    } catch (err) {
      if (!handleWorkspaceAuthFailure(err)) {
        showToast(err instanceof Error ? err.message : 'Could not add Google Task.');
      }
    }
  }

  async function handleToggleGoogleTask(taskId: string, completed: boolean) {
    if (!workspaceToken) return;
    setGoogleTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, completed } : t))
    );
    try {
      await toggleGoogleTask(workspaceToken, taskId, completed);
    } catch (err) {
      setGoogleTasks((prev) =>
        prev.map((t) => (t.id === taskId ? { ...t, completed: !completed } : t))
      );
      if (!handleWorkspaceAuthFailure(err)) {
        showToast(err instanceof Error ? err.message : 'Could not update Google Task.');
      }
    }
  }

  async function handleDeleteGoogleTask(taskId: string) {
    if (!workspaceToken) return;
    try {
      await deleteGoogleTask(workspaceToken, taskId);
      setGoogleTasks((prev) => prev.filter((t) => t.id !== taskId));
      showToast('Deleted from Google Tasks.');
    } catch (err) {
      if (!handleWorkspaceAuthFailure(err)) {
        showToast(err instanceof Error ? err.message : 'Could not delete Google Task.');
      }
    }
  }

  // ---------- Auth & Onboarding Handlers ----------
  async function handleSignIn() {
    setAuthSubmitting(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleBasicProvider);
      showToast('Signed in with Google.');
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      let message = 'Unable to sign in with Google. Please try again.';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        message = 'Sign-in window closed before completing login.';
      } else if (code === 'auth/popup-blocked') {
        message = 'Pop-up was blocked by your browser. Allow pop-ups and try again.';
      } else if (err instanceof Error && err.message) {
        message = err.message;
      }
      setAuthError(message);
      showToast(message);
    } finally {
      setAuthSubmitting(false);
    }
  }

  async function handleConnectWorkspace() {
    if (!isWorkspaceApproved) return;
    setGoogleLoading(true);
    setGoogleError(null);
    try {
      googleWorkspaceProvider.setCustomParameters({
        prompt: 'select_account',
        ...(fbUser?.email ? { login_hint: fbUser.email } : {}),
      });
      const result = await signInWithPopup(auth, googleWorkspaceProvider);
      const cred = GoogleAuthProvider.credentialFromResult(result);
      const accessToken = cred?.accessToken ?? null;
      setWorkspaceAccessToken(accessToken);
      setWorkspaceToken(accessToken);
      if (accessToken) {
        await refreshGoogleWorkspace(accessToken);
        showToast('Connected Google Calendar & Tasks.');
      } else {
        setGoogleError('No Google Calendar/Tasks permission returned. Try connecting again.');
      }
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      const message =
        code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request'
          ? 'Connection window closed before completing authorization.'
          : err instanceof Error && err.message
          ? err.message
          : 'Could not connect Google Calendar & Tasks.';
      setGoogleError(message);
      showToast(message);
    } finally {
      setGoogleLoading(false);
    }
  }

  async function handleSignOut() {
    loadedPersonalUidRef.current = null;
    clearWorkspaceAccessToken();
    setWorkspaceToken(null);
    setGoogleEvents([]);
    setGoogleTasks([]);
    setGoogleError(null);
    setAuthError(null);
    setActiveTab('overview');
    await signOut(auth);
    showToast('Signed out.');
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
    showToast('Welcome to Class Sarthi!');
  }

  // ---------- Domain Handlers ----------
  async function restoreAttendanceSnapshots(
    snapshots: Array<{
      date: string;
      slotId: string;
      subjectId: string;
      status: AttendanceStatus | null;
    }>
  ) {
    if (snapshots.length === 0) return;
    playUndo();
    const nowMs = Date.now();
    setRecords((prev) => {
      const map = new Map(prev.map((r) => [r.id, r]));
      for (const snap of snapshots) {
        const id = `${snap.date}_${snap.slotId}`;
        if (snap.status === null) {
          map.delete(id);
        } else {
          map.set(id, {
            id,
            userId: currentUserId,
            date: snap.date,
            slotId: snap.slotId,
            subjectId: snap.subjectId,
            status: snap.status,
            updatedAtMs: nowMs,
          });
        }
      }
      return Array.from(map.values());
    });
    if (fbUser) {
      await restoreAttendanceMarksBatch(fbUser.uid, snapshots);
    }
    showToast('Restored previous attendance.');
  }

  async function handleMarkAttendance(
    date: string,
    slotId: string,
    subjectId: string,
    status: AttendanceStatus | null
  ) {
    const id = `${date}_${slotId}`;
    const prevRec = records.find((r) => r.id === id) ?? null;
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
    if (status === null && prevRec) {
      showToast('Attendance mark cleared.', () =>
        restoreAttendanceSnapshots([
          {
            date,
            slotId,
            subjectId: prevRec.subjectId,
            status: prevRec.status,
          },
        ])
      );
      return;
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

  async function handleMarkAttendanceBatch(
    items: Array<{
      date: string;
      slotId: string;
      subjectId: string;
      status: AttendanceStatus;
    }>,
    toastLabel?: string
  ) {
    if (items.length === 0) return;
    const prevSnapshots = items.map((item) => {
      const id = `${item.date}_${item.slotId}`;
      const prev = records.find((r) => r.id === id);
      return {
        date: item.date,
        slotId: item.slotId,
        subjectId: prev?.subjectId ?? item.subjectId,
        status: prev?.status ?? null,
      };
    });
    const nowMs = Date.now();
    setRecords((prev) => {
      const map = new Map(prev.map((r) => [r.id, r]));
      for (const item of items) {
        const id = `${item.date}_${item.slotId}`;
        map.set(id, {
          id,
          userId: currentUserId,
          date: item.date,
          slotId: item.slotId,
          subjectId: item.subjectId,
          status: item.status,
          updatedAtMs: nowMs,
        });
      }
      return Array.from(map.values());
    });
    if (fbUser) {
      await saveAttendanceMarksBatch(fbUser.uid, items);
    }
    showToast(
      toastLabel || `Marked ${items.length} class${items.length === 1 ? '' : 'es'} present.`,
      () => restoreAttendanceSnapshots(prevSnapshots)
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
    if (!canManageClassWide) {
      showToast('Only CR or Admin can log mass bunks or cancellations.');
      return;
    }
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
    if (!canManageClassWide) {
      showToast('Only CR or Admin can restore cancelled classes.');
      return;
    }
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
      return [...prev, subject].sort((a, b) => a.name.localeCompare(b.name));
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

  async function handleUpdateSlot(slot: ScheduleSlot) {
    if (fbUser) {
      await saveScheduleSlotDoc(fbUser.uid, slot);
    }
    setSlots((prev) =>
      prev.some((s) => s.id === slot.id)
        ? prev.map((s) => (s.id === slot.id ? slot : s))
        : [...prev, slot]
    );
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
      [...prev, ...newSubjects].sort((a, b) => a.name.localeCompare(b.name))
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

  async function handleUpdateChatRetention(days: number) {
    if (!isRealAdmin) {
      showToast('Only Admin can change chat message retention.');
      return;
    }
    setConfig((prev) => ({ ...prev, chatRetentionDays: days }));
    if (fbUser) {
      await saveChatRetentionDays(fbUser.uid, days);
    }
    showToast(
      days <= 0
        ? 'Chat messages will be kept forever.'
        : `Chat messages will disappear after ${days} day${days === 1 ? '' : 's'}.`
    );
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

  async function handleUpdateCalendarEvent(ev: CalendarEvent) {
    setCustomEvents((prev) => prev.map((e) => (e.id === ev.id ? ev : e)));
    if (fbUser) {
      await saveCalendarEventDoc(fbUser.uid, ev);
    }
    showToast('Updated calendar event.');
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
    scheduledTime?: string;
    endTime?: string;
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

  // ---------- Personal Time Blocks (Schedule) ----------
  async function handleAddPersonalBlock(
    blockInput: Omit<PersonalTimeBlock, 'id' | 'userId' | 'createdAtMs'>
  ) {
    const id = `pblk-${Date.now().toString(36)}`;
    const block: PersonalTimeBlock = {
      ...blockInput,
      id,
      userId: currentUserId,
      createdAtMs: Date.now(),
    };
    setPersonalBlocks((prev) => [...prev, block]);
    if (fbUser) {
      await savePersonalBlockDoc(fbUser.uid, block, false);
    }
    showToast('Added personal block to your schedule.');
  }

  async function handleUpdatePersonalBlock(block: PersonalTimeBlock) {
    setPersonalBlocks((prev) => prev.map((b) => (b.id === block.id ? block : b)));
    if (fbUser) {
      await savePersonalBlockDoc(fbUser.uid, block, true);
    }
  }

  async function handleDeletePersonalBlock(blockId: string) {
    setPersonalBlocks((prev) => prev.filter((b) => b.id !== blockId));
    if (fbUser) {
      await deletePersonalBlockDoc(fbUser.uid, blockId);
    }
    showToast('Removed personal block.');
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

  async function handleRefreshAdminData() {
    if (!fbUser || !canManageClassWide) return;
    setLoadingAdminData(true);
    try {
      const [snap, cloudEvents] = await Promise.all([
        fetchClassSnapshot(fbUser.uid),
        fetchCalendarEvents(fbUser.uid),
      ]);
      if (snap.config) {
        setConfig(snap.config);
        setHasCloudData(true);
      } else {
        setHasCloudData(false);
      }
      setSubjects(snap.subjects);
      setSlots(snap.slots);
      setMembers(snap.members);
      setCustomEvents(cloudEvents);

      if (isRealAdmin) {
        const [allow, wsAllow, allUsers] = await Promise.all([
          fetchCrAllowlist(),
          fetchWorkspaceAllowlist(),
          fetchAllUsersForAdmin(),
        ]);
        setCrAllowlist(allow);
        setWorkspaceAllowlist(wsAllow);
        setAdminUsers(allUsers);
        showToast('Admin and class data refreshed.');
      } else {
        showToast('Class data refreshed.');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not refresh class data.');
    } finally {
      setLoadingAdminData(false);
    }
  }

  async function handleApproveWorkspaceEmail(email: string, label: string) {
    if (!fbUser || !isRealAdmin) return;
    const saved = await saveWorkspaceAllowlistDoc(fbUser.uid, email, label);
    setWorkspaceAllowlist((prev) => [saved, ...prev.filter((e) => e.id !== saved.id)]);
    showToast(`Approved ${email} for Google Calendar & Tasks.`);
  }

  async function handleRemoveWorkspaceEmail(allowId: string) {
    if (!fbUser || !isRealAdmin) return;
    setWorkspaceAllowlist((prev) => prev.filter((e) => e.id !== allowId));
    await deleteWorkspaceAllowlistDoc(allowId);
    showToast('Revoked Google Calendar & Tasks access.');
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
      authorRole: actualRole,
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

  async function handleUpdateProfile(
    displayName: string,
    rollNo: string,
    branch: string,
    year: string
  ) {
    setProfileName(displayName);
    setProfileRollNo(rollNo);
    setProfileBranch(branch);
    setProfileYear(year);
    if (fbUser) {
      await updateOwnOnboardingDoc(fbUser.uid, displayName, rollNo, branch, year);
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
    showToast('Loaded classes, labs, and sample schedule into Cloud Firestore.');
  }

  async function handleLoadDefaultLabs() {
    const defaultLabs = DEFAULT_SUBJECTS.filter((s) => s.id.endsWith('-lab'));
    const defaultLabSlots = DEFAULT_SLOTS.filter((slot) => slot.sessionType === 'Lab');
    if (fbUser) {
      await addDefaultLabsToCloud(fbUser.uid);
    }
    setSubjects((prev) => {
      const existingIds = new Set(prev.map((s) => s.id));
      const missing = defaultLabs.filter((s) => !existingIds.has(s.id));
      return missing.length > 0 ? [...prev, ...missing] : prev;
    });
    setSlots((prev) => {
      const existingIds = new Set(prev.map((s) => s.id));
      const missing = defaultLabSlots.filter((s) => !existingIds.has(s.id));
      return missing.length > 0 ? [...prev, ...missing] : prev;
    });
    showToast('Added standard labs and weekly lab timings.');
  }

  const isChatFullBleed = activeTab === 'announcements';
  const isLockedViewport =
    activeTab !== 'overview' && activeTab !== 'settings' && activeTab !== 'admin';
  const headerSubtitle =
    currentRole === 'cr'
      ? 'CR · Class Updates'
      : currentRole === 'student'
      ? profileBranch && profileBranch !== 'Administration'
        ? [profileBranch, profileYear].filter(Boolean).join(' · ')
        : 'Student View'
      : config.semesterName || currentRole.toUpperCase();

  const handleSelectFocusTheme = (
    nextId: FocusThemeId,
    origin: { clientX: number; clientY: number }
  ) => {
    setFocusThemeId(nextId);
    applyFocusTheme(nextId, origin);
    playTap();
  };

  const handleToggleSound = () => {
    const next = toggleSound();
    setSoundOn(next);
    showToast(next ? 'Sound on.' : 'Sound off.');
  };

  if (!authReady) {
    return (
      <div
        className="min-h-screen flex flex-col items-center justify-center gap-3"
        style={{ background: 'var(--bg)', color: 'var(--ink)' }}
      >
        <img
          src="/assets/aistudio/swiss-neo-icon-light-transparent_a1e1d96a.png"
          alt="Class Sarthi"
          className="w-14 h-14 object-contain animate-pulse"
        />
        <p className="text-xs" style={{ color: 'var(--mute)' }}>
          Loading Class Sarthi…
        </p>
      </div>
    );
  }

  if (!fbUser) {
    return (
      <MotionConfig reducedMotion="user">
        <LoginScreen
          loading={authSubmitting}
          error={authError}
          onSignIn={handleSignIn}
        />
      </MotionConfig>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
    <div
      className={`relative min-h-screen overflow-x-clip flex flex-col md:flex-row ${
        isChatFullBleed
          ? 'h-screen overflow-hidden'
          : isLockedViewport
          ? 'md:h-screen md:overflow-hidden'
          : ''
      }`}
      style={{ background: 'var(--bg)', color: 'var(--ink)' }}
    >
      {/* Left Sidebar Rail (desktop) / Slim Drawer Header (mobile) */}
      <FocusHeader
          items={dockNavItems}
          activeTab={activeTab}
          onSelect={(tab) => {
            playTap();
            handleNavigate(tab);
          }}
          subtitle={headerSubtitle}
          pomoRunning={pomoRunning}
          pomoSecondsLeft={pomoSecondsLeft}
          unreadAnnCount={unreadAnnCount}
          openAdminReqCount={openAdminReqCount}
          bellCount={bellCount}
          soundOn={soundOn}
          onToggleSound={handleToggleSound}
          onOpenThemes={() => {
            playTap();
            setThemePickerOpen(true);
          }}
          onOpenSearch={() => setCmdOpen(true)}
          notifOpen={notifOpen}
          onToggleNotif={() => setNotifOpen((o) => !o)}
          canManageClassWide={canManageClassWide}
          onOpenMassBunk={() => setMassBunkModal({ open: true, date: selectedDate })}
          notifPanel={
            <motion.div
              initial={{ opacity: 0, y: 8, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.97 }}
              transition={{ type: 'spring', stiffness: 420, damping: 30 }}
              className="w-80 max-w-[calc(100vw-1.5rem)] rounded-[24px] shadow-2xl overflow-hidden"
              style={{
                background: 'var(--card)',
                border: '1px solid var(--line)',
                color: 'var(--ink)',
              }}
            >
              <div
                className="px-4 py-3 flex items-center justify-between"
                style={{ borderBottom: '1px solid var(--line)' }}
              >
                <span className="text-xs font-semibold" style={{ color: 'var(--ink)' }}>
                  Alerts &amp; Notices
                </span>
                <button
                  type="button"
                  onClick={handleMarkNotificationsRead}
                  className="text-xs font-semibold hover:underline cursor-pointer"
                  style={{ color: 'var(--sun)' }}
                >
                  Mark read
                </button>
              </div>
              <div className="max-h-80 overflow-y-auto divide-y" style={{ borderColor: 'var(--line)' }}>
                {openAdminRequests.slice(0, 3).map((req) => (
                  <button
                    key={req.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(currentRole === 'admin' ? 'admin' : 'settings');
                      setNotifOpen(false);
                    }}
                    className="w-full p-3.5 text-left text-xs cursor-pointer"
                    style={{ background: 'var(--well)', borderColor: 'var(--line)' }}
                  >
                    <p
                      className="font-semibold inline-flex items-center gap-1.5"
                      style={{ color: 'var(--sun)' }}
                    >
                      <Lightbulb className="w-3 h-3" aria-hidden="true" />
                      {req.category}
                    </p>
                    <p className="mt-0.5 line-clamp-1" style={{ color: 'var(--ink)' }}>
                      {req.subject}
                    </p>
                    <p className="mt-0.5 line-clamp-1" style={{ color: 'var(--mute)' }}>
                      From {req.authorName}
                    </p>
                  </button>
                ))}
                {dueAlerts.slice(0, 3).map(({ event, label, severity }) => (
                  <button
                    key={event.id}
                    type="button"
                    onClick={() => {
                      handleNavigate('calendar');
                      setNotifOpen(false);
                    }}
                    className="w-full p-3.5 text-left text-xs cursor-pointer"
                    style={{ borderColor: 'var(--line)' }}
                  >
                    <p
                      className="font-semibold"
                      style={{ color: severity === 'urgent' ? '#ef6b7e' : 'var(--sun)' }}
                    >
                      {label}
                    </p>
                    <p className="mt-0.5 line-clamp-1" style={{ color: 'var(--ink)' }}>
                      {event.title}
                    </p>
                    <p className="font-mono mt-0.5" style={{ color: 'var(--mute)' }}>
                      {event.startDate}
                    </p>
                  </button>
                ))}
                {announcements.slice(0, 4).map((ann) => (
                  <button
                    key={ann.id}
                    type="button"
                    onClick={() => {
                      setActiveTab('announcements');
                      handleMarkNotificationsRead();
                    }}
                    className="w-full p-3.5 text-left text-xs cursor-pointer"
                    style={{ borderColor: 'var(--line)' }}
                  >
                    <p className="font-semibold line-clamp-1" style={{ color: 'var(--ink)' }}>
                      {ann.title}
                    </p>
                    <p className="mt-0.5 line-clamp-2" style={{ color: 'var(--mute)' }}>
                      {ann.body}
                    </p>
                    <p className="mt-1" style={{ color: 'var(--mute)' }}>
                      {ann.authorName} · {ann.category}
                    </p>
                  </button>
                ))}
                {dueAlerts.length === 0 && announcements.length === 0 && openAdminRequests.length === 0 && (
                  <p className="p-5 text-center text-xs" style={{ color: 'var(--mute)' }}>
                    You are all caught up.
                  </p>
                )}
              </div>
            </motion.div>
          }
        />

      {/* Main Content Area beside the Left Rail */}
      <div
        className={`relative z-10 flex flex-col flex-1 min-w-0 ${
          isChatFullBleed ? 'min-h-0' : isLockedViewport ? 'md:min-h-0' : ''
        }`}
      >
        <main
          className={`flex-1 w-full mx-auto min-w-0 ${
            activeTab === 'schedule'
              ? 'px-2.5 sm:px-3.5 py-2.5 md:py-3 min-h-0 flex flex-col md:overflow-hidden'
              : isChatFullBleed
              ? 'px-3 sm:px-5 py-2.5 md:py-3 max-w-[1220px] min-h-0 flex flex-col overflow-hidden'
              : isLockedViewport
              ? 'px-3 sm:px-5 py-3 md:py-4 max-w-[1220px] md:min-h-0 md:flex md:flex-col md:overflow-y-auto'
              : 'px-3 sm:px-5 py-3 md:py-4 max-w-[1380px] pb-12'
          }`}
        >
          {cloudLoading ? (
            <div className="space-y-3.5 animate-pulse">
              <div className="h-[380px] rounded-[32px]" style={{ background: 'var(--card)' }} />
              <div className="h-24 rounded-[26px]" style={{ background: 'var(--card)' }} />
              <div className="h-72 rounded-[24px]" style={{ background: 'var(--card)' }} />
            </div>
          ) : (
            <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 10, scale: 0.992 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.992 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className={
                isChatFullBleed || activeTab === 'schedule'
                  ? 'flex-1 min-h-0 flex flex-col'
                  : isLockedViewport
                  ? 'md:flex-1 md:min-h-0 md:flex md:flex-col'
                  : undefined
              }
            >
              {activeTab === 'overview' && (
                <OverviewView
                  config={config}
                  selectedDate={selectedDate}
                  onChangeDate={setSelectedDate}
                  overallStats={overallStats}
                  subjectRows={subjectRows}
                  dailyOccurrences={dailyOccurrences}
                  todayOccurrences={todayOccurrences}
                  calendarEvents={calendarEvents}
                  announcements={announcements}
                  dueAlerts={dueAlerts}
                  openTaskCount={openTaskCount}
                  canManageClassWide={canManageClassWide}
                  subjects={subjects}
                  sceneId={sceneId}
                  onChangeScene={setSceneId}
                  showParticles={showParticles}
                  onToggleParticles={() => setShowParticles((p) => !p)}
                  userName={profileName}
                  pomoMode={pomoMode}
                  pomoSecondsLeft={pomoSecondsLeft}
                  pomoTotalSeconds={pomoCustomMinutes[pomoMode] * 60}
                  pomoRunning={pomoRunning}
                  pomoSound={pomoSound}
                  pomoCompleted={pomoCompleted}
                  pomoSubjectId={pomoSubjectId}
                  pomoCustomMinutes={pomoCustomMinutes}
                  onSelectPomoMode={handleSelectPomoMode}
                  onTogglePomoRun={handleTogglePomoRun}
                  onResetPomo={handleResetPomo}
                  onTogglePomoSound={() => setPomoSound((s) => !s)}
                  onChangeFocusSubject={setPomoSubjectId}
                  onChangePomoCustomMinutes={handleChangePomoMinutes}
                  tasks={tasks}
                  onAddTask={handleAddTask}
                  onToggleTask={handleToggleTask}
                  onDeleteTask={handleDeleteTask}
                  onOpenMonthView={() => {
                    setScheduleViewMode('month');
                    setActiveTab('schedule');
                  }}
                  onOpenTimelineView={() => {
                    setScheduleViewMode('timeline');
                    setActiveTab('schedule');
                  }}
                  todayStr={todayStr}
                  onMarkAttendance={handleMarkAttendance}
                  onMarkAttendanceBatch={handleMarkAttendanceBatch}
                  onOpenMassBunk={(date, slotId) =>
                    setMassBunkModal({ open: true, date, slotId })
                  }
                  onRestoreCancellation={handleRestoreCancellation}
                  onNavigate={handleNavigate}
                  currentRole={currentRole}
                  onCreateAnnouncement={handleCreateAnnouncement}
                  onTogglePinAnnouncement={handleTogglePin}
                  onDeleteAnnouncement={handleDeleteAnnouncement}
                />
              )}
              {activeTab === 'attendance' && (
                <AttendanceView
                  config={config}
                  subjectRows={subjectRows}
                  records={records}
                  baselines={baselines}
                  slots={effectiveSlots}
                  extraClasses={extraClasses}
                  cancellations={effectiveCancellations}
                  canManageClassWide={canManageClassWide}
                  onAddSubject={() => setSubjectModal({ open: true, editing: null })}
                  onEditSubject={(sub) => setSubjectModal({ open: true, editing: sub })}
                  onDeleteSubject={handleDeleteSubject}
                  onMarkAttendance={handleMarkAttendance}
                  onMarkAttendanceBatch={handleMarkAttendanceBatch}
                  onLoadDefaultLabs={handleLoadDefaultLabs}
                />
              )}
              {activeTab === 'documents' && (
                <DocumentsView
                  subjects={subjects}
                  resources={resources}
                  canUploadResources={canManageClassWide}
                  bookmarkedIds={bookmarkedDocIds}
                  attendanceStats={overallStats}
                  announcements={announcements}
                  onNavigate={handleNavigate}
                  onToggleBookmark={handleToggleBookmark}
                  onAddResource={handleAddResource}
                  onDeleteResource={handleDeleteResource}
                />
              )}
              {activeTab === 'schedule' && (
                <ScheduleView
                  todayStr={todayStr}
                  viewMode={scheduleViewMode}
                  onViewModeChange={setScheduleViewMode}
                  subjects={subjects}
                  slots={effectiveSlots}
                  extraClasses={extraClasses}
                  cancellations={effectiveCancellations}
                  personalBlocks={personalBlocks}
                  calendarEvents={calendarEvents}
                  tasks={tasks}
                  currentUserId={currentUserId}
                  canManageClassWide={canManageClassWide}
                  onAddSlot={handleAddSlot}
                  onUpdateSlot={handleUpdateSlot}
                  onDeleteSlot={handleDeleteSlot}
                  onAddExtraClass={handleAddExtraClass}
                  onDeleteExtraClass={handleDeleteExtraClass}
                  onAddPersonalBlock={handleAddPersonalBlock}
                  onUpdatePersonalBlock={handleUpdatePersonalBlock}
                  onDeletePersonalBlock={handleDeletePersonalBlock}
                  onOpenMassBunk={(date, slotId) =>
                    setMassBunkModal({ open: true, date, slotId })
                  }
                  onRestoreCancellation={handleRestoreCancellation}
                  onImportSchedule={handleImportSchedule}
                  onAddEvent={handleAddCalendarEvent}
                  onUpdateEvent={handleUpdateCalendarEvent}
                  onDeleteEvent={handleDeleteCalendarEvent}
                  googleAllowed={isWorkspaceApproved}
                  googleConnected={isWorkspaceApproved && Boolean(workspaceToken)}
                  googleLoading={googleLoading}
                  googleError={isWorkspaceApproved ? googleError : null}
                  googleEvents={isWorkspaceApproved ? googleEvents : []}
                  onConnectGoogle={isWorkspaceApproved ? handleConnectWorkspace : undefined}
                  onRefreshGoogle={isWorkspaceApproved ? () => refreshGoogleWorkspace() : undefined}
                  onAddGoogleEvent={isWorkspaceApproved ? handleAddGoogleEvent : undefined}
                  onDeleteGoogleEvent={isWorkspaceApproved ? handleDeleteGoogleEvent : undefined}
                />
              )}
              {activeTab === 'announcements' && (
                <AnnouncementsView
                  announcements={announcements}
                  chatMessages={chatMessages}
                  polls={polls}
                  pollVotes={pollVotes}
                  subjects={subjects}
                  slots={effectiveSlots}
                  todayStr={todayStr}
                  groupTitle={config.department || 'Class-Sarthi Group'}
                  memberCount={members.length || config.batchSize}
                  currentRole={currentRole}
                  currentUserId={currentUserId}
                  canPostAnnouncements={canManageClassWide}
                  chatRetentionDays={config.chatRetentionDays ?? 7}
                  onUpdateChatRetention={handleUpdateChatRetention}
                  browserNotifEnabled={browserNotifEnabled}
                  onToggleBrowserNotif={handleToggleBrowserNotif}
                  onCreateAnnouncement={handleCreateAnnouncement}
                  onTogglePinAnnouncement={handleTogglePin}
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
                  userName={profileName || fbUser?.displayName || 'Student'}
                  userRollNo={profileRollNo}
                  userBranch={
                    currentRole !== 'admin' && profileBranch === 'Administration'
                      ? ''
                      : profileBranch
                  }
                  userYear={
                    currentRole !== 'admin' && profileYear === 'Admin'
                      ? ''
                      : profileYear
                  }
                  userPhotoUrl={fbUser?.photoURL ?? null}
                  currentUserId={currentUserId}
                  currentRole={currentRole}
                  isRealAdmin={isRealAdmin}
                  adminViewMode={adminViewMode}
                  onChangeAdminViewMode={
                    isRealAdmin
                      ? (mode) => {
                          setAdminViewMode(mode);
                          playTap();
                          showToast(
                            mode === 'admin'
                              ? 'Back to Admin view.'
                              : mode === 'cr'
                              ? 'Previewing CR view.'
                              : 'Previewing Student view.'
                          );
                        }
                      : undefined
                  }
                  adminRequests={
                    currentRole === 'admin'
                      ? adminRequests
                      : adminRequests.filter((r) => r.authorId === currentUserId)
                  }
                  canManageClassWide={canManageClassWide}
                  sceneId={sceneId}
                  onChangeScene={setSceneId}
                  showParticles={showParticles}
                  onToggleParticles={() => setShowParticles((p) => !p)}
                  browserNotifEnabled={browserNotifEnabled}
                  onToggleBrowserNotif={handleToggleBrowserNotif}
                  googleAllowed={isWorkspaceApproved}
                  googleConnected={isWorkspaceApproved && Boolean(workspaceToken)}
                  onConnectGoogle={isWorkspaceApproved ? handleConnectWorkspace : undefined}
                  onOpenAdmin={canManageClassWide ? () => setActiveTab('admin') : undefined}
                  onSignIn={handleSignIn}
                  onSignOut={handleSignOut}
                  onUpdateProfile={handleUpdateProfile}
                  onCreateAdminRequest={handleCreateAdminRequest}
                  onUpdateAdminRequest={handleUpdateAdminRequest}
                  onDeleteAdminRequest={handleDeleteAdminRequest}
                  onOpenFeatureRequest={() => setFeatureReqOpen(true)}
                />
              )}
              {activeTab === 'admin' && canManageClassWide && (
                <AdminView
                  currentRole={currentRole}
                  currentUserId={currentUserId}
                  currentUserEmail={fbUser?.email || ''}
                  todayStr={todayStr}
                  config={config}
                  hasCloudData={hasCloudData}
                  subjects={subjects}
                  slots={slots}
                  extraClasses={extraClasses}
                  cancellations={cancellations}
                  classEvents={calendarEvents.filter(
                    (e) => e.scope === 'class' && e.source !== 'official-pdf'
                  )}
                  members={members}
                  adminUsers={adminUsers}
                  crAllowlist={crAllowlist}
                  workspaceAllowlist={workspaceAllowlist}
                  adminRequests={adminRequests}
                  loadingAdminData={loadingAdminData}
                  onRefreshAdminData={handleRefreshAdminData}
                  onApproveWorkspaceEmail={handleApproveWorkspaceEmail}
                  onRemoveWorkspaceEmail={handleRemoveWorkspaceEmail}
                  onAddCrEmail={handleAddCrEmail}
                  onRemoveCrEmail={handleRemoveCrEmail}
                  onUpdateMemberRole={handleUpdateMemberRole}
                  onUpdateConfig={handleUpdateConfig}
                  onInitializeCloudDefaults={handleInitializeCloudDefaults}
                  onAddSubject={() => setSubjectModal({ open: true, editing: null })}
                  onEditSubject={(sub) => setSubjectModal({ open: true, editing: sub })}
                  onDeleteSubject={handleDeleteSubject}
                  onAddSlot={handleAddSlot}
                  onDeleteSlot={handleDeleteSlot}
                  onAddExtraClass={handleAddExtraClass}
                  onDeleteExtraClass={handleDeleteExtraClass}
                  onOpenMassBunk={(date) => setMassBunkModal({ open: true, date })}
                  onRestoreCancellation={handleRestoreCancellation}
                  onAddClassEvent={handleAddCalendarEvent}
                  onDeleteClassEvent={handleDeleteCalendarEvent}
                  onCreateAdminRequest={handleCreateAdminRequest}
                  onUpdateAdminRequest={handleUpdateAdminRequest}
                  onDeleteAdminRequest={handleDeleteAdminRequest}
                />
              )}
            </motion.div>
            </AnimatePresence>
          )}
        </main>
      </div>

      {/* Theme Picker Modal with live painted sunrise swatches */}
      <ThemePickerModal
        open={themePickerOpen}
        activeThemeId={focusThemeId}
        onSelect={handleSelectFocusTheme}
        onClose={() => setThemePickerOpen(false)}
      />

      {/* Quick Jump Command Palette (Cmd/Ctrl+K) */}
      <CommandPalette
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        navItems={dockNavItems}
        onNavigate={handleNavigate}
        sceneId={sceneId}
        onChangeScene={setSceneId}
        pomoRunning={pomoRunning}
        onTogglePomoRun={handleTogglePomoRun}
        canManageClassWide={canManageClassWide}
        onOpenMassBunk={() => setMassBunkModal({ open: true, date: selectedDate })}
        onOpenAssistant={() => setAssistantOpen(true)}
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
        initialBranch={profileBranch}
        initialYear={profileYear}
        onComplete={handleCompleteOnboarding}
      />
      <FeatureRequestModal
        open={featureReqOpen}
        onClose={() => setFeatureReqOpen(false)}
        isAdmin={currentRole === 'admin'}
        openCount={openAdminReqCount}
        onOpenInbox={() => setActiveTab(currentRole === 'admin' ? 'admin' : 'settings')}
        onSubmit={handleCreateAdminRequest}
      />
      <StudyAssistantDrawer
        open={assistantOpen}
        onClose={() => setAssistantOpen(false)}
        semesterName={config.semesterName}
        attendanceSummary={`${overallStats.percentage.toFixed(1)}% overall (${overallStats.present}/${overallStats.totalConducted} classes), target ${config.thresholdPercent}%`}
        subjectNames={subjects.map((s) => s.name)}
      />

      <AnimatePresence>
        {toast && (
          <motion.div
            key={`app-toast-${toast.id}`}
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 420, damping: 30 }}
            className="f-toast"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" style={{ color: 'var(--sun)' }} aria-hidden="true" />
            <span>{toast.message}</span>
            {toast.onUndo && (
              <button
                type="button"
                onClick={() => {
                  const fn = toast.onUndo;
                  setToast(null);
                  void fn?.();
                }}
                className="ml-1 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[12px] font-bold cursor-pointer transition-transform active:scale-95"
                style={{ background: 'var(--grad)', color: 'var(--on)' }}
              >
                <Undo2 className="w-3 h-3" aria-hidden="true" />
                Undo
              </button>
            )}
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
      <ClassSarthiApp />
    </ErrorBoundary>
  );
}
