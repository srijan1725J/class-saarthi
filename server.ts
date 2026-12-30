import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import multer from 'multer';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  GoogleGenAI,
  Modality,
  type LiveServerMessage,
} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Shared standard client (v1 default in @google/genai 3.x) for Interactions API & Embeddings
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

// Dedicated v1beta client for Decisions API (gemini-decision-2)
const decisionsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

// Dedicated v1beta client for Live API (gemini-4-live)
const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

const ALLOWED_CHAT_MODELS = new Set(['gemini-helium', 'gemini-3.5-flash-lite']);

const ROLE_INSTRUCTIONS: Record<string, string> = {
  tutor:
    'You are Sarthi, a clear, encouraging study tutor for NIT Raipur Chemical Engineering undergraduates. Break down STEM concepts, derivations, thermodynamics, fluid mechanics, mass/heat transfer, and PYQ strategies step by step with clean formatting. Keep answers concise and directly helpful unless asked for full derivations.',
  exam:
    'You are Sarthi Exam Coach for NIT Raipur students. Focus on high-yield exam topics, quick revision checklists, likely numerical traps, formula recall, and time management. Keep bullet lists crisp and scannable.',
  campus:
    'You are Sarthi Class Helper inside Class-Sarthi (NIT Raipur). Help students organize schedules, study plans, attendance recovery math, and general academic questions clearly and warmly.',
};

const DOC_MIME_BY_EXT: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

const ALLOWED_DOC_MIMES = new Set(Object.values(DOC_MIME_BY_EXT));

const REQUEST_CATEGORY_MAP: Record<string, string> = {
  feature_request: 'Feature Request',
  general: 'General',
  role_access: 'Role / CR Access',
  schedule_issue: 'Schedule Issue',
  subject_vault: 'Subject / Vault',
  attendance_help: 'Attendance Help',
};

const ANNOUNCEMENT_CATEGORY_MAP: Record<string, string> = {
  assignment: 'Assignment',
  exam: 'Exam',
  general: 'General',
  mass_bunk: 'Mass Bunk',
  schedule: 'Schedule',
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 15 * 1024 * 1024, // 15 MB max in-memory upload
    files: 1,
  },
});

function hasApiKey(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
}

function sendMissingKey(res: Response): void {
  res.status(503).json({
    error: 'Gemini API key is not configured yet. Please add GEMINI_API_KEY in Settings > Secrets.',
  });
}

function formatApiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (/API_KEY_INVALID|API key not valid/i.test(raw)) {
    return { status: 400, message: 'Invalid Gemini API key. Check Settings > Secrets.' };
  }
  if (/PERMISSION_DENIED|403/i.test(raw)) {
    return { status: 403, message: 'Permission denied by Gemini API. Check Settings > Secrets.' };
  }
  if (/RESOURCE_EXHAUSTED|429/i.test(raw)) {
    return { status: 429, message: 'Rate limit or free-tier quota reached. Try again shortly.' };
  }
  return { status: 502, message: raw.slice(0, 280) || 'Gemini request failed.' };
}

function safeHttpUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

const app = express();
app.use(express.json({ limit: '2mb' }));

// ---------- 1. Multi-Turn Study Chatbot + Google Search Grounding ----------
app.post('/api/gemini/chat', async (req: Request, res: Response) => {
  if (!hasApiKey()) {
    sendMissingKey(res);
    return;
  }

  const body = req.body ?? {};
  const rawMessage = typeof body.message === 'string' ? body.message.trim() : '';
  if (!rawMessage || rawMessage.length > 4000) {
    res.status(400).json({ error: 'Please enter a message between 1 and 4000 characters.' });
    return;
  }

  const requestedModel = typeof body.model === 'string' ? body.model : 'gemini-helium';
  const model = ALLOWED_CHAT_MODELS.has(requestedModel) ? requestedModel : 'gemini-helium';
  const roleKey = typeof body.role === 'string' && body.role in ROLE_INSTRUCTIONS ? body.role : 'tutor';
  const useWebSearch = Boolean(body.useWebSearch) && model === 'gemini-helium';

  const historyArr = Array.isArray(body.history) ? body.history.slice(-12) : [];
  const contextLines: string[] = [];
  if (body.context && typeof body.context === 'object') {
    const sem = typeof body.context.semesterName === 'string' ? body.context.semesterName.slice(0, 120) : '';
    const att = typeof body.context.attendanceSummary === 'string' ? body.context.attendanceSummary.slice(0, 200) : '';
    const subs = Array.isArray(body.context.subjects)
      ? body.context.subjects.filter((s: unknown) => typeof s === 'string').slice(0, 14).join(', ')
      : '';
    if (sem) contextLines.push(`Semester: ${sem}`);
    if (att) contextLines.push(`Current Attendance: ${att}`);
    if (subs) contextLines.push(`Subjects: ${subs}`);
  }

  const transcriptLines: string[] = [];
  for (const turn of historyArr) {
    if (!turn || typeof turn.text !== 'string') continue;
    const text = turn.text.trim().slice(0, 3000);
    if (!text) continue;
    transcriptLines.push(`${turn.role === 'model' ? 'Assistant' : 'Student'}: ${text}`);
  }

  const promptParts: string[] = [];
  if (transcriptLines.length > 0) {
    promptParts.push('Previous conversation:\n' + transcriptLines.join('\n\n'));
  }
  promptParts.push(`Student: ${rawMessage}`);

  const systemInstruction = [
    ROLE_INSTRUCTIONS[roleKey],
    contextLines.length > 0 ? `Class context:\n${contextLines.join('\n')}` : '',
    useWebSearch ? 'Use Google Search results when current or factual verification helps, and keep citations accurate.' : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  try {
    const interaction = await ai.interactions.create({
      model,
      input: promptParts.join('\n\n'),
      system_instruction: systemInstruction,
      ...(useWebSearch ? { tools: [{ type: 'google_search' as const }] } : {}),
      store: false,
    });

    const reply = interaction.output_text?.trim() || 'No text response was returned.';
    const seenUrls = new Set<string>();
    const sources: Array<{ url: string; title: string }> = [];

    for (const step of interaction.steps ?? []) {
      if (step.type === 'model_output') {
        for (const block of step.content ?? []) {
          if (block.type === 'text') {
            for (const ann of block.annotations ?? []) {
              if (ann.type === 'url_citation' && ann.url) {
                const cleanUrl = safeHttpUrl(ann.url);
                if (cleanUrl && !seenUrls.has(cleanUrl)) {
                  seenUrls.add(cleanUrl);
                  sources.push({
                    url: cleanUrl,
                    title: (ann.title || cleanUrl).slice(0, 120),
                  });
                }
              }
            }
          }
        }
      }
    }

    res.json({ reply, model, sources });
  } catch (err) {
    const { status, message } = formatApiError(err);
    res.status(status).json({ error: message });
  }
});

// ---------- 2. Document & File Analysis (PDF, DOCX, XLSX, PPTX) ----------
app.post('/api/gemini/analyze-doc', (req: Request, res: Response) => {
  upload.single('file')(req, res, async (uploadErr: unknown) => {
    if (uploadErr) {
      const msg = uploadErr instanceof Error ? uploadErr.message : 'File upload rejected.';
      res.status(400).json({ error: msg });
      return;
    }
    if (!hasApiKey()) {
      sendMissingKey(res);
      return;
    }

    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'Please upload a PDF, DOCX, XLSX, or PPTX file.' });
      return;
    }

    const ext = path.extname(file.originalname || '').toLowerCase();
    const mappedMime = DOC_MIME_BY_EXT[ext];
    const resolvedMime = ALLOWED_DOC_MIMES.has(file.mimetype) ? file.mimetype : mappedMime;

    if (!resolvedMime || !ALLOWED_DOC_MIMES.has(resolvedMime)) {
      res.status(400).json({
        error: 'Unsupported file type. Upload a PDF (.pdf), Word (.docx), Excel (.xlsx), or PowerPoint (.pptx) file.',
      });
      return;
    }

    const rawQuestion = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    const question =
      rawQuestion.slice(0, 1500) ||
      'Summarize the key points, extract important definitions/formulas/dates in structured bullets, and list 3 likely exam takeaways grounded strictly in this file.';

    let uploadedUri: string | null = null;
    let uploadedName: string | null = null;

    try {
      let docBlock:
        | { type: 'document'; mime_type: string; data: string }
        | { type: 'document'; mime_type: string; uri: string };

      if (file.size > 4 * 1024 * 1024) {
        const blob = new Blob([new Uint8Array(file.buffer)], { type: resolvedMime });
        const uploaded = await ai.files.upload({
          file: blob,
          config: { mimeType: resolvedMime },
        });
        if (!uploaded.uri) {
          throw new Error('File upload did not return a valid URI.');
        }
        uploadedUri = uploaded.uri;
        uploadedName = uploaded.name || null;
        docBlock = {
          type: 'document',
          mime_type: resolvedMime,
          uri: uploadedUri,
        };
      } else {
        docBlock = {
          type: 'document',
          mime_type: resolvedMime,
          data: file.buffer.toString('base64'),
        };
      }

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: [
          docBlock,
          { type: 'text', text: question },
        ],
        system_instruction:
          'You are a careful academic document analyst for university students. Ground every claim, number, formula, and date strictly in the uploaded document. If something is not present in the file, say so plainly.',
        store: false,
      });

      res.json({
        analysis: interaction.output_text?.trim() || 'No analysis text was returned.',
        fileName: path.basename(file.originalname || 'document').slice(0, 120),
        mimeType: resolvedMime,
        sizeBytes: file.size,
      });
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    } finally {
      if (uploadedName) {
        try {
          await ai.files.delete({ name: uploadedName });
        } catch {
          // Ignore cleanup errors
        }
      }
    }
  });
});

// ---------- 3. Semantic Smart Search & Matching (gemini-embedding-2) ----------
app.post('/api/gemini/semantic-search', async (req: Request, res: Response) => {
  if (!hasApiKey()) {
    sendMissingKey(res);
    return;
  }

  const query = typeof req.body?.query === 'string' ? req.body.query.trim().slice(0, 300) : '';
  const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
  const items: Array<{ id: string; text: string }> = [];

  for (const item of rawItems.slice(0, 60)) {
    if (!item || typeof item.id !== 'string' || typeof item.text !== 'string') continue;
    const text = item.text.trim().slice(0, 600);
    if (!text) continue;
    items.push({ id: item.id.slice(0, 120), text });
  }

  if (!query) {
    res.status(400).json({ error: 'Search query is required.' });
    return;
  }
  if (items.length === 0) {
    res.json({ results: [] });
    return;
  }

  try {
    const result = await ai.models.embedContent({
      model: 'gemini-embedding-2',
      contents: [query, ...items.map((item) => item.text)],
    });

    const vectors = result.embeddings ?? [];
    const queryVec = vectors[0]?.values ?? [];
    if (queryVec.length === 0) {
      res.status(502).json({ error: 'Embedding service returned no vectors.' });
      return;
    }

    const scored = items
      .map((item, idx) => ({
        id: item.id,
        score: Number(cosineSimilarity(queryVec, vectors[idx + 1]?.values ?? []).toFixed(4)),
      }))
      .sort((a, b) => b.score - a.score);

    res.json({ results: scored });
  } catch (err) {
    const { status, message } = formatApiError(err);
    res.status(status).json({ error: message });
  }
});

// ---------- 4. Sort, Score & Decide (gemini-decision-2 on v1beta) ----------
app.post('/api/gemini/decide-request', async (req: Request, res: Response) => {
  if (!hasApiKey()) {
    sendMissingKey(res);
    return;
  }

  const mode = req.body?.mode === 'announcement' ? 'announcement' : 'request';
  const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 240) : '';
  const bodyText = typeof req.body?.body === 'string' ? req.body.body.trim().slice(0, 2500) : '';

  if (!title && !bodyText) {
    res.status(400).json({ error: 'Provide a title or message to analyze.' });
    return;
  }

  const inputPayload = JSON.stringify({ title, message: bodyText });

  try {
    if (mode === 'announcement') {
      const result = await decisionsAi.decisions.create({
        model: 'gemini-decision-2',
        input: [{ type: 'text', text: inputPayload }],
        questions: {
          is_urgent: {
            type: 'noul',
            instructions:
              'Is this class announcement urgent or time-sensitive (today or immediate cancellation, mass bunk, exam date, or approaching deadline)?',
            criteria: {
              true_description: 'Requires immediate student attention, cancellation today, exam alert, or hard deadline.',
              false_description: 'Routine information, general reminder, or non-urgent update.',
            },
          },
          category: {
            type: 'choice',
            instructions: 'Which category best describes this class announcement?',
            criteria: {
              assignment: 'Homework, lab report, submission, or project deadline.',
              exam: 'Quiz, mid-sem, end-sem, viva, or grading schedule.',
              general: 'Campus notice, greeting, tips, or miscellaneous update.',
              mass_bunk: 'Batch-wide bunk, cancelled class, or off-day vote.',
              schedule: 'Timetable change, room shift, timing update, or extra class.',
            },
          },
        },
      });

      const urgentAns = result.answers?.is_urgent;
      const catAns = result.answers?.category;
      const urgentProb = urgentAns?.type === 'noul' ? urgentAns.noul : 0;
      const catKey = catAns?.type === 'choice' ? catAns.choice : 'general';
      const catConf = catAns?.type === 'choice' ? catAns.confidence : 0;

      res.json({
        mode: 'announcement',
        priority: urgentProb >= 0.55 ? 'urgent' : 'normal',
        urgentProbability: Number(urgentProb.toFixed(3)),
        category: ANNOUNCEMENT_CATEGORY_MAP[catKey] ?? 'General',
        categoryConfidence: Number(catConf.toFixed(3)),
      });
      return;
    }

    const urgencyLevels = [
      'Low: general suggestion, idea, or non-urgent preference.',
      'Normal: routine question or minor tweak that can wait a few days.',
      'High: blocks a workflow, role access issue, or wrong timetable/subject info.',
      'Critical: urgent exam-week issue, broken attendance count, or immediate access blocker.',
    ];

    const result = await decisionsAi.decisions.create({
      model: 'gemini-decision-2',
      input: [{ type: 'text', text: inputPayload }],
      questions: {
        needs_attention: {
          type: 'noul',
          instructions: 'Does this student request require direct Admin action or follow-up soon?',
          criteria: {
            true_description: 'Actionable bug, access grant, missing subject/schedule fix, or urgent request.',
            false_description: 'Casual feedback, appreciation, or optional long-term wish.',
          },
        },
        category: {
          type: 'choice',
          instructions: 'Which category best matches this student request?',
          criteria: {
            attendance_help: 'Attendance math, missing records, baseline offset, or medical leave question.',
            feature_request: 'New capability, UI change, or product enhancement suggestion.',
            general: 'Anything outside the specific categories above.',
            role_access: 'Promoting someone to CR, admin permission, or sign-in role request.',
            schedule_issue: 'Timetable slot error, wrong room/timing, extra class, or cancellation correction.',
            subject_vault: 'Missing subject, PYQ, syllabus, lecture notes, or document upload request.',
          },
        },
        urgency: {
          type: 'score',
          instructions: 'How urgent is this student request for the class admin?',
          criteria: urgencyLevels,
        },
      },
    });

    const attnAns = result.answers?.needs_attention;
    const catAns = result.answers?.category;
    const urgAns = result.answers?.urgency;

    const needsAttention = attnAns?.type === 'noul' ? attnAns.noul : 0;
    const catKey = catAns?.type === 'choice' ? catAns.choice : 'general';
    const catConf = catAns?.type === 'choice' ? catAns.confidence : 0;
    const urgScore = urgAns?.type === 'score' ? urgAns.score : 0;
    const normalizedUrgency = Math.round((urgScore / (urgencyLevels.length - 1)) * 100);

    res.json({
      mode: 'request',
      needsAttention: needsAttention >= 0.55,
      attentionProbability: Number(needsAttention.toFixed(3)),
      category: REQUEST_CATEGORY_MAP[catKey] ?? 'General',
      categoryConfidence: Number(catConf.toFixed(3)),
      urgencyScore: normalizedUrgency,
      urgencyLabel:
        normalizedUrgency >= 72
          ? 'Critical'
          : normalizedUrgency >= 48
          ? 'High'
          : normalizedUrgency >= 24
          ? 'Normal'
          : 'Low',
    });
  } catch (err) {
    const { status, message } = formatApiError(err);
    res.status(status).json({ error: message });
  }
});

// ---------- 4b. Timetable Photo / PDF to Schedule Parser (gemini-helium) ----------
const TIMETABLE_MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.pdf': 'application/pdf',
};

const ALLOWED_TIMETABLE_MIMES = new Set(Object.values(TIMETABLE_MIME_BY_EXT));
const TIMETABLE_COLORS = ['teal', 'blue', 'amber', 'slate', 'emerald', 'rose', 'violet'] as const;
const DAY_NAME_TO_NUM: Record<string, number> = {
  mon: 1, monday: 1, '1': 1,
  tue: 2, tues: 2, tuesday: 2, '2': 2,
  wed: 3, wednesday: 3, '3': 3,
  thu: 4, thur: 4, thurs: 4, thursday: 4, '4': 4,
  fri: 5, friday: 5, '5': 5,
  sat: 6, saturday: 6, '6': 6,
};

function normalizeHhMm(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/\./g, ':');
  const m24 = cleaned.match(/^(\d{1,2}):(\d{2})$/);
  if (m24) {
    const h = Number(m24[1]);
    const mm = Number(m24[2]);
    if (h >= 0 && h <= 23 && mm >= 0 && mm <= 59) {
      return `${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    }
  }
  const m12 = cleaned.match(/^(\d{1,2}):(\d{2})\s*(am|pm)$/i);
  if (m12) {
    let h = Number(m12[1]);
    const mm = Number(m12[2]);
    const ap = m12[3].toLowerCase();
    if (ap === 'pm' && h < 12) h += 12;
    if (ap === 'am' && h === 12) h = 0;
    if (h >= 0 && h <= 23 && mm >= 0 && mm <= 59) {
      return `${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    }
  }
  return null;
}

app.post('/api/gemini/parse-timetable', (req: Request, res: Response) => {
  upload.single('file')(req, res, async (uploadErr: unknown) => {
    if (uploadErr) {
      const msg = uploadErr instanceof Error ? uploadErr.message : 'File upload rejected.';
      res.status(400).json({ error: msg });
      return;
    }
    if (!hasApiKey()) {
      sendMissingKey(res);
      return;
    }

    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'Please upload a timetable image (PNG, JPG, WebP) or PDF.' });
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      res.status(400).json({ error: 'File exceeds the 10 MB limit for timetable scanning.' });
      return;
    }

    const ext = path.extname(file.originalname || '').toLowerCase();
    const mappedMime = TIMETABLE_MIME_BY_EXT[ext];
    const resolvedMime = ALLOWED_TIMETABLE_MIMES.has(file.mimetype) ? file.mimetype : mappedMime;

    if (!resolvedMime || !ALLOWED_TIMETABLE_MIMES.has(resolvedMime)) {
      res.status(400).json({
        error: 'Unsupported file type. Upload a PNG, JPG, WebP screenshot or PDF timetable.',
      });
      return;
    }

    const isPdf = resolvedMime === 'application/pdf';
    let uploadedName: string | null = null;

    try {
      let mediaBlock:
        | { type: 'image' | 'document'; mime_type: string; data: string }
        | { type: 'image' | 'document'; mime_type: string; uri: string };

      if (file.size > 4 * 1024 * 1024) {
        const blob = new Blob([new Uint8Array(file.buffer)], { type: resolvedMime });
        const uploaded = await ai.files.upload({
          file: blob,
          config: { mimeType: resolvedMime },
        });
        if (!uploaded.uri) {
          throw new Error('File upload did not return a valid URI.');
        }
        uploadedName = uploaded.name || null;
        mediaBlock = {
          type: isPdf ? 'document' : 'image',
          mime_type: resolvedMime,
          uri: uploaded.uri,
        };
      } else {
        mediaBlock = {
          type: isPdf ? 'document' : 'image',
          mime_type: resolvedMime,
          data: file.buffer.toString('base64'),
        };
      }

      const instruction = `Extract the weekly college timetable from this file into STRICT JSON only (no markdown fences, no commentary).
Use this exact JSON schema:
{
  "subjects": [
    { "code": "CH102", "name": "Material & Energy Balance", "faculty": "", "credits": 3 }
  ],
  "slots": [
    { "day": "Mon", "startTime": "09:00", "endTime": "10:00", "subjectCode": "CH102", "room": "LH-204", "sessionType": "Lecture" }
  ],
  "warnings": []
}
Rules:
- day must be one of Mon, Tue, Wed, Thu, Fri, Sat.
- startTime and endTime must be 24-hour HH:MM (e.g. 09:00, 14:00). For college afternoon slots like "2:00-3:00", convert to 14:00-15:00.
- sessionType must be "Lecture", "Tutorial", or "Lab".
- Omit lunch breaks, free periods, or unreadable cells (note them in warnings).
- If a subject has no explicit code, derive a short uppercase code (e.g. "MATH", "PHYS").
- Every slot's subjectCode must match one entry in subjects.`;

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: [
          mediaBlock,
          { type: 'text', text: instruction },
        ],
        system_instruction:
          'You extract structured college timetables with high accuracy. Output valid JSON only matching the requested schema.',
        store: false,
      });

      const rawText = (interaction.output_text || '').trim();
      const jsonMatch = rawText.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        res.status(422).json({ error: 'Could not detect a structured timetable in this file. Try a clearer photo or crop.' });
        return;
      }

      const parsed = JSON.parse(jsonMatch[0]) as {
        subjects?: Array<Record<string, unknown>>;
        slots?: Array<Record<string, unknown>>;
        warnings?: unknown[];
      };

      const warnings: string[] = Array.isArray(parsed.warnings)
        ? parsed.warnings.filter((w): w is string => typeof w === 'string').slice(0, 8)
        : [];

      const subjectMap = new Map<
        string,
        { code: string; name: string; faculty: string; credits: number; colorKey: typeof TIMETABLE_COLORS[number] }
      >();

      for (const rawSub of Array.isArray(parsed.subjects) ? parsed.subjects.slice(0, 30) : []) {
        const code = String(rawSub?.code ?? '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 20);
        if (code.length < 2) continue;
        const name = String(rawSub?.name ?? code).trim().slice(0, 120) || code;
        const faculty = String(rawSub?.faculty ?? '').trim().slice(0, 100);
        const cr = Number(rawSub?.credits);
        const credits = Number.isFinite(cr) && cr >= 0 && cr <= 10 ? cr : 3;
        if (!subjectMap.has(code)) {
          subjectMap.set(code, {
            code,
            name,
            faculty,
            credits,
            colorKey: TIMETABLE_COLORS[subjectMap.size % TIMETABLE_COLORS.length],
          });
        }
      }

      const slots: Array<{
        dayOfWeek: number;
        startTime: string;
        endTime: string;
        subjectCode: string;
        room: string;
        sessionType: 'Lecture' | 'Tutorial' | 'Lab';
      }> = [];

      for (const rawSlot of Array.isArray(parsed.slots) ? parsed.slots.slice(0, 120) : []) {
        const dayKey = String(rawSlot?.day ?? rawSlot?.dayOfWeek ?? '').trim().toLowerCase();
        const dayOfWeek = DAY_NAME_TO_NUM[dayKey];
        const startTime = normalizeHhMm(rawSlot?.startTime);
        const endTime = normalizeHhMm(rawSlot?.endTime);
        const subjectCode = String(rawSlot?.subjectCode ?? rawSlot?.code ?? '')
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9-]/g, '')
          .slice(0, 20);
        if (!dayOfWeek || !startTime || !endTime || startTime >= endTime || subjectCode.length < 2) {
          continue;
        }
        if (!subjectMap.has(subjectCode)) {
          subjectMap.set(subjectCode, {
            code: subjectCode,
            name: subjectCode,
            faculty: '',
            credits: 3,
            colorKey: TIMETABLE_COLORS[subjectMap.size % TIMETABLE_COLORS.length],
          });
        }
        const rawType = String(rawSlot?.sessionType ?? rawSlot?.type ?? '').toLowerCase();
        const sessionType: 'Lecture' | 'Tutorial' | 'Lab' =
          rawType.includes('lab') || rawType.includes('prac')
            ? 'Lab'
            : rawType.includes('tut')
            ? 'Tutorial'
            : 'Lecture';
        const room = String(rawSlot?.room ?? '').trim().slice(0, 40);
        slots.push({ dayOfWeek, startTime, endTime, subjectCode, room, sessionType });
      }

      if (slots.length === 0) {
        res.status(422).json({
          error: 'No valid class slots were detected. Try cropping tightly to the timetable grid.',
        });
        return;
      }

      res.json({
        subjects: Array.from(subjectMap.values()),
        slots,
        errors: warnings,
      });
    } catch (err) {
      if (err instanceof SyntaxError) {
        res.status(422).json({ error: 'The parser could not format the timetable cleanly. Try a sharper image.' });
        return;
      }
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    } finally {
      if (uploadedName) {
        try {
          await ai.files.delete({ name: uploadedName });
        } catch {
          // Ignore cleanup errors
        }
      }
    }
  });
});

// ---------- 5. Mount Vite (Dev) or Static Dist (Prod) ----------
const server = http.createServer(app);

// ---------- 6. Live API WebSocket Bridge (/api/gemini/live) ----------
const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (request, socket, head) => {
  try {
    const url = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    if (url.pathname !== '/api/gemini/live') {
      return;
    }
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  } catch {
    socket.destroy();
  }
});

wss.on('connection', async (clientWs: WebSocket) => {
  if (!hasApiKey()) {
    clientWs.send(
      JSON.stringify({
        type: 'error',
        error: 'Gemini API key is not configured. Add GEMINI_API_KEY in Settings > Secrets.',
      })
    );
    clientWs.close();
    return;
  }

  let closed = false;
  let sessionRef: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;

  try {
    sessionRef = await liveAi.live.connect({
      model: 'gemini-4-live',
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Zephyr' } },
        },
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        systemInstruction:
          'You are Sarthi, a warm, concise real-time voice study tutor for NIT Raipur Chemical Engineering students. Keep spoken replies conversational, clear, and brief (2-4 sentences) unless the student asks for more detail.',
      },
      callbacks: {
        onmessage: (message: LiveServerMessage) => {
          if (closed || clientWs.readyState !== 1) return;
          const content = message.serverContent;
          if (content?.inputTranscription?.text) {
            clientWs.send(
              JSON.stringify({ type: 'inputTranscript', text: content.inputTranscription.text })
            );
          }
          if (content?.outputTranscription?.text) {
            clientWs.send(
              JSON.stringify({ type: 'outputTranscript', text: content.outputTranscription.text })
            );
          }
          for (const part of content?.modelTurn?.parts ?? []) {
            if (part.inlineData?.data) {
              clientWs.send(JSON.stringify({ type: 'audio', data: part.inlineData.data }));
            }
          }
          if (content?.interrupted) {
            clientWs.send(JSON.stringify({ type: 'interrupted' }));
          }
          if (content?.turnComplete) {
            clientWs.send(JSON.stringify({ type: 'turnComplete' }));
          }
        },
        onerror: (e: { message?: string }) => {
          if (!closed && clientWs.readyState === 1) {
            clientWs.send(
              JSON.stringify({ type: 'error', error: e?.message || 'Live voice session error.' })
            );
          }
        },
        onclose: () => {
          if (!closed && clientWs.readyState === 1) {
            clientWs.send(JSON.stringify({ type: 'closed' }));
            clientWs.close();
          }
        },
      },
    });

    if (!closed && clientWs.readyState === 1) {
      clientWs.send(JSON.stringify({ type: 'ready' }));
    }
  } catch (err) {
    const { message } = formatApiError(err);
    if (clientWs.readyState === 1) {
      clientWs.send(JSON.stringify({ type: 'error', error: message }));
      clientWs.close();
    }
    return;
  }

  clientWs.on('message', (raw) => {
    if (closed || !sessionRef) return;
    try {
      const msg = JSON.parse(raw.toString()) as { type?: string; data?: string; text?: string };
      if (msg.type === 'audio' && typeof msg.data === 'string' && msg.data.length > 0) {
        sessionRef.sendRealtimeInput({
          audio: { data: msg.data, mimeType: 'audio/pcm;rate=16000' },
        });
      } else if (msg.type === 'text' && typeof msg.text === 'string' && msg.text.trim()) {
        sessionRef.sendRealtimeInput({ text: msg.text.trim().slice(0, 1000) });
      }
    } catch {
      // Ignore malformed client frame
    }
  });

  clientWs.on('close', () => {
    closed = true;
    try {
      sessionRef?.close();
    } catch {
      // Ignore close errors
    }
  });
});

async function start() {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.use((req: Request, res: Response, next) => {
        if (req.method === 'GET' && !req.path.startsWith('/api/')) {
          res.sendFile(path.join(distDir, 'index.html'));
          return;
        }
        next();
      });
    }
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Class-Sarthi server running on http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
