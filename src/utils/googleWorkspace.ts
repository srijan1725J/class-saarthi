export class WorkspaceAuthError extends Error {
  status: number;
  constructor(message: string, status = 401) {
    super(message);
    this.name = 'WorkspaceAuthError';
    this.status = status;
  }
}

export interface GoogleCalendarEventItem {
  id: string;
  summary: string;
  description: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD (inclusive)
  htmlLink?: string;
}

export interface GoogleTaskItem {
  id: string;
  title: string;
  notes: string;
  dueDate: string; // YYYY-MM-DD or ''
  completed: boolean;
}

function toISODateLocal(dateInput?: string | null): string {
  if (!dateInput) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateInput)) return dateInput;
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function subtractOneDayISO(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() - 1);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function addOneDayISO(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + 1);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

async function workspaceFetch(url: string, token: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  if (res.status === 401 || res.status === 403) {
    throw new WorkspaceAuthError(
      'Your Google session expired or lacks permission. Please reconnect Google.',
      res.status
    );
  }
  if (!res.ok) {
    let detail = '';
    try {
      const errBody = await res.json();
      detail = errBody?.error?.message || '';
    } catch {
      // ignore parse errors
    }
    throw new Error(detail || `Google request failed (${res.status}).`);
  }
  return res;
}

export async function fetchGoogleCalendarEvents(
  token: string,
  timeMinISO: string,
  timeMaxISO: string
): Promise<GoogleCalendarEventItem[]> {
  const params = new URLSearchParams({
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: '150',
    timeMin: timeMinISO,
    timeMax: timeMaxISO,
  });
  const res = await workspaceFetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?${params.toString()}`,
    token
  );
  const data = (await res.json()) as {
    items?: Array<{
      id?: string;
      status?: string;
      summary?: string;
      description?: string;
      htmlLink?: string;
      start?: { date?: string; dateTime?: string };
      end?: { date?: string; dateTime?: string };
    }>;
  };

  return (data.items ?? [])
    .filter((item) => item.id && item.status !== 'cancelled')
    .map((item) => {
      const isAllDay = Boolean(item.start?.date && !item.start?.dateTime);
      const startDate = toISODateLocal(item.start?.date || item.start?.dateTime);
      let endDate = startDate;
      if (isAllDay && item.end?.date) {
        const inclusive = subtractOneDayISO(item.end.date);
        endDate = inclusive >= startDate ? inclusive : startDate;
      } else if (item.end?.dateTime) {
        const endLocal = toISODateLocal(item.end.dateTime);
        endDate = endLocal >= startDate ? endLocal : startDate;
      }
      return {
        id: item.id!,
        summary: (item.summary || '(Untitled event)').slice(0, 140),
        description: (item.description || '').slice(0, 500),
        startDate,
        endDate,
        htmlLink: item.htmlLink,
      };
    })
    .filter((ev) => Boolean(ev.startDate));
}

export async function createGoogleCalendarEvent(
  token: string,
  payload: {
    summary: string;
    startDate: string;
    endDate: string;
    description?: string;
  }
): Promise<GoogleCalendarEventItem> {
  const inclusiveEnd =
    payload.endDate && payload.endDate >= payload.startDate ? payload.endDate : payload.startDate;
  const exclusiveEnd = addOneDayISO(inclusiveEnd);

  const res = await workspaceFetch(
    'https://www.googleapis.com/calendar/v3/calendars/primary/events',
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        summary: payload.summary.trim().slice(0, 140),
        description: (payload.description || '').trim().slice(0, 500),
        start: { date: payload.startDate },
        end: { date: exclusiveEnd },
      }),
    }
  );
  const item = (await res.json()) as {
    id: string;
    summary?: string;
    description?: string;
    htmlLink?: string;
  };
  return {
    id: item.id,
    summary: item.summary || payload.summary,
    description: item.description || payload.description || '',
    startDate: payload.startDate,
    endDate: inclusiveEnd,
    htmlLink: item.htmlLink,
  };
}

export async function deleteGoogleCalendarEvent(token: string, eventId: string): Promise<void> {
  await workspaceFetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(
      eventId
    )}`,
    token,
    { method: 'DELETE' }
  );
}

export async function fetchGoogleTasks(token: string): Promise<GoogleTaskItem[]> {
  const params = new URLSearchParams({
    showCompleted: 'true',
    showHidden: 'false',
    maxResults: '100',
  });
  const res = await workspaceFetch(
    `https://tasks.googleapis.com/tasks/v1/lists/@default/tasks?${params.toString()}`,
    token
  );
  const data = (await res.json()) as {
    items?: Array<{
      id?: string;
      title?: string;
      notes?: string;
      due?: string;
      status?: string;
      deleted?: boolean;
    }>;
  };

  return (data.items ?? [])
    .filter((t) => t.id && !t.deleted && (t.title || '').trim().length > 0)
    .map((t) => ({
      id: t.id!,
      title: (t.title || '').trim(),
      notes: (t.notes || '').trim(),
      dueDate: toISODateLocal(t.due),
      completed: t.status === 'completed',
    }));
}

export async function createGoogleTask(
  token: string,
  payload: { title: string; dueDate?: string; notes?: string }
): Promise<GoogleTaskItem> {
  const body: Record<string, string> = {
    title: payload.title.trim().slice(0, 200),
  };
  if (payload.notes?.trim()) {
    body.notes = payload.notes.trim().slice(0, 500);
  }
  if (payload.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(payload.dueDate)) {
    body.due = `${payload.dueDate}T00:00:00.000Z`;
  }

  const res = await workspaceFetch(
    'https://tasks.googleapis.com/tasks/v1/lists/@default/tasks',
    token,
    {
      method: 'POST',
      body: JSON.stringify(body),
    }
  );
  const item = (await res.json()) as {
    id: string;
    title?: string;
    notes?: string;
    due?: string;
    status?: string;
  };
  return {
    id: item.id,
    title: item.title || payload.title,
    notes: item.notes || '',
    dueDate: toISODateLocal(item.due),
    completed: item.status === 'completed',
  };
}

export async function toggleGoogleTask(
  token: string,
  taskId: string,
  completed: boolean
): Promise<void> {
  await workspaceFetch(
    `https://tasks.googleapis.com/tasks/v1/lists/@default/tasks/${encodeURIComponent(taskId)}`,
    token,
    {
      method: 'PATCH',
      body: JSON.stringify({
        status: completed ? 'completed' : 'needsAction',
      }),
    }
  );
}

export async function deleteGoogleTask(token: string, taskId: string): Promise<void> {
  await workspaceFetch(
    `https://tasks.googleapis.com/tasks/v1/lists/@default/tasks/${encodeURIComponent(taskId)}`,
    token,
    { method: 'DELETE' }
  );
}
