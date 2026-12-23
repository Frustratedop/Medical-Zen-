import { getCachedGmailAccessToken, clearCachedGmailAccessToken } from '../firebase.ts';

const GMAIL_API_BASE = 'https://gmail.googleapis.com/gmail/v1/users/me';

export class GmailApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'GmailApiError';
    this.status = status;
  }
}

export interface GmailLabel {
  id: string;
  name: string;
  type: 'system' | 'user' | string;
  messagesTotal?: number;
  messagesUnread?: number;
}

export interface GmailHeader {
  name: string;
  value: string;
}

export interface GmailMessagePart {
  partId?: string;
  mimeType?: string;
  filename?: string;
  headers?: GmailHeader[];
  body?: {
    size?: number;
    data?: string;
    attachmentId?: string;
  };
  parts?: GmailMessagePart[];
}

export interface GmailRawMessage {
  id: string;
  threadId: string;
  labelIds?: string[];
  snippet?: string;
  internalDate?: string;
  payload?: GmailMessagePart;
}

export interface GmailMessageSummary {
  id: string;
  threadId: string;
  labelIds: string[];
  snippet: string;
  internalDateMs: number;
  subject: string;
  from: string;
  to: string;
  cc: string;
  date: string;
  isUnread: boolean;
  isStarred: boolean;
  bodyText: string;
  bodyHtmlAvailable: boolean;
}

export interface GmailListMessagesResponse {
  messages: GmailMessageSummary[];
  nextPageToken: string | null;
  resultSizeEstimate: number;
}

export interface GmailProfile {
  emailAddress: string;
  messagesTotal: number;
  threadsTotal: number;
  historyId: string;
}

export interface GmailSendPayload {
  to: string;
  cc?: string;
  subject: string;
  body: string;
  threadId?: string;
  inReplyTo?: string;
}

function resolveToken(explicitToken?: string | null): string {
  const token = explicitToken ?? getCachedGmailAccessToken();
  if (!token) {
    throw new GmailApiError('Gmail session expired or not connected. Please sign in with Google.', 401);
  }
  return token;
}

async function gmailFetch<T>(
  path: string,
  options: RequestInit = {},
  explicitToken?: string | null
): Promise<T> {
  const token = resolveToken(explicitToken);
  const res = await fetch(`${GMAIL_API_BASE}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });

  if (res.status === 401) {
    clearCachedGmailAccessToken();
    throw new GmailApiError('Your Gmail authorization expired. Please reconnect with Google.', 401);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }

  if (!res.ok) {
    const apiMessage =
      json?.error?.message ||
      (res.status === 403
        ? 'Gmail access denied. Reconnect with Google and grant the requested Gmail permissions.'
        : `Gmail request failed (HTTP ${res.status}).`);
    throw new GmailApiError(apiMessage, res.status);
  }

  return json as T;
}

export function decodeBase64Url(input: string): string {
  if (!input) return '';
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
}

export function encodeBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function getHeaderValue(headers: GmailHeader[] | undefined, name: string): string {
  if (!headers) return '';
  const target = name.toLowerCase();
  const match = headers.find((h) => h.name.toLowerCase() === target);
  return match?.value || '';
}

function htmlToPlainText(html: string): string {
  if (typeof window !== 'undefined' && typeof DOMParser !== 'undefined') {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    doc.querySelectorAll('script, style, noscript').forEach((el) => el.remove());
    return (doc.body.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
  }
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#39;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function extractBody(part?: GmailMessagePart): { text: string; hasHtml: boolean } {
  if (!part) return { text: '', hasHtml: false };

  let plain = '';
  let html = '';

  const walk = (node: GmailMessagePart) => {
    const mime = (node.mimeType || '').toLowerCase();
    if (mime === 'text/plain' && node.body?.data && !plain) {
      plain = decodeBase64Url(node.body.data);
    } else if (mime === 'text/html' && node.body?.data && !html) {
      html = decodeBase64Url(node.body.data);
    }
    if (Array.isArray(node.parts)) {
      for (const child of node.parts) {
        walk(child);
      }
    }
  };

  walk(part);

  if (plain.trim()) {
    return { text: plain.trim(), hasHtml: Boolean(html) };
  }
  if (html.trim()) {
    return { text: htmlToPlainText(html), hasHtml: true };
  }
  if (part.body?.data) {
    return { text: decodeBase64Url(part.body.data).trim(), hasHtml: false };
  }
  return { text: '', hasHtml: false };
}

export function normalizeGmailMessage(raw: GmailRawMessage): GmailMessageSummary {
  const headers = raw.payload?.headers;
  const labelIds = Array.isArray(raw.labelIds) ? raw.labelIds : [];
  const extracted = extractBody(raw.payload);
  const internalDateMs = Number(raw.internalDate || 0) || Date.now();

  return {
    id: raw.id,
    threadId: raw.threadId,
    labelIds,
    snippet: raw.snippet || '',
    internalDateMs,
    subject: getHeaderValue(headers, 'Subject') || '(No subject)',
    from: getHeaderValue(headers, 'From') || 'Unknown sender',
    to: getHeaderValue(headers, 'To') || '',
    cc: getHeaderValue(headers, 'Cc') || '',
    date: getHeaderValue(headers, 'Date') || new Date(internalDateMs).toISOString(),
    isUnread: labelIds.includes('UNREAD'),
    isStarred: labelIds.includes('STARRED'),
    bodyText: extracted.text || raw.snippet || '',
    bodyHtmlAvailable: extracted.hasHtml,
  };
}

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

function encodeSubjectHeader(subject: string): string {
  const clean = sanitizeHeaderValue(subject);
  if (/^[\x20-\x7E]*$/.test(clean)) return clean;
  const encoded = btoa(unescape(encodeURIComponent(clean)));
  return `=?UTF-8?B?${encoded}?=`;
}

export function buildRawMimeMessage(payload: GmailSendPayload): string {
  const lines: string[] = [
    `To: ${sanitizeHeaderValue(payload.to)}`,
  ];
  if (payload.cc?.trim()) {
    lines.push(`Cc: ${sanitizeHeaderValue(payload.cc)}`);
  }
  lines.push(`Subject: ${encodeSubjectHeader(payload.subject)}`);
  if (payload.inReplyTo?.trim()) {
    lines.push(`In-Reply-To: ${sanitizeHeaderValue(payload.inReplyTo)}`);
    lines.push(`References: ${sanitizeHeaderValue(payload.inReplyTo)}`);
  }
  lines.push('MIME-Version: 1.0');
  lines.push('Content-Type: text/plain; charset="UTF-8"');
  lines.push('Content-Transfer-Encoding: 8bit');
  lines.push('');
  lines.push(payload.body.replace(/\r?\n/g, '\r\n'));

  return encodeBase64Url(lines.join('\r\n'));
}

export async function fetchGmailProfile(token?: string | null): Promise<GmailProfile> {
  return gmailFetch<GmailProfile>('/profile', {}, token);
}

export async function fetchGmailLabels(token?: string | null): Promise<GmailLabel[]> {
  const res = await gmailFetch<{ labels?: GmailLabel[] }>('/labels', {}, token);
  return Array.isArray(res.labels) ? res.labels : [];
}

export async function listGmailMessages(options: {
  labelId?: string;
  query?: string;
  pageToken?: string | null;
  maxResults?: number;
  token?: string | null;
} = {}): Promise<GmailListMessagesResponse> {
  const params = new URLSearchParams();
  params.set('maxResults', String(options.maxResults || 20));
  if (options.labelId && options.labelId !== 'ALL') {
    params.append('labelIds', options.labelId);
  }
  if (options.query?.trim()) {
    params.set('q', options.query.trim());
  }
  if (options.pageToken) {
    params.set('pageToken', options.pageToken);
  }

  const listRes = await gmailFetch<{
    messages?: Array<{ id: string; threadId: string }>;
    nextPageToken?: string;
    resultSizeEstimate?: number;
  }>(`/messages?${params.toString()}`, {}, options.token);

  const refs = listRes.messages || [];
  if (refs.length === 0) {
    return {
      messages: [],
      nextPageToken: null,
      resultSizeEstimate: listRes.resultSizeEstimate || 0,
    };
  }

  const details = await Promise.all(
    refs.map((ref) =>
      gmailFetch<GmailRawMessage>(
        `/messages/${encodeURIComponent(ref.id)}?format=full`,
        {},
        options.token
      )
    )
  );

  return {
    messages: details.map(normalizeGmailMessage),
    nextPageToken: listRes.nextPageToken || null,
    resultSizeEstimate: listRes.resultSizeEstimate || details.length,
  };
}

export async function getGmailMessage(
  messageId: string,
  token?: string | null
): Promise<GmailMessageSummary> {
  const raw = await gmailFetch<GmailRawMessage>(
    `/messages/${encodeURIComponent(messageId)}?format=full`,
    {},
    token
  );
  return normalizeGmailMessage(raw);
}

export async function sendGmailMessage(
  payload: GmailSendPayload,
  token?: string | null
): Promise<{ id: string; threadId: string }> {
  const raw = buildRawMimeMessage(payload);
  return gmailFetch<{ id: string; threadId: string }>(
    '/messages/send',
    {
      method: 'POST',
      body: JSON.stringify({
        raw,
        ...(payload.threadId ? { threadId: payload.threadId } : {}),
      }),
    },
    token
  );
}

export async function createGmailDraft(
  payload: GmailSendPayload,
  token?: string | null
): Promise<{ id: string }> {
  const raw = buildRawMimeMessage(payload);
  return gmailFetch<{ id: string }>(
    '/drafts',
    {
      method: 'POST',
      body: JSON.stringify({
        message: {
          raw,
          ...(payload.threadId ? { threadId: payload.threadId } : {}),
        },
      }),
    },
    token
  );
}

export async function modifyGmailMessageLabels(
  messageId: string,
  changes: { addLabelIds?: string[]; removeLabelIds?: string[] },
  token?: string | null
): Promise<void> {
  await gmailFetch(
    `/messages/${encodeURIComponent(messageId)}/modify`,
    {
      method: 'POST',
      body: JSON.stringify({
        addLabelIds: changes.addLabelIds || [],
        removeLabelIds: changes.removeLabelIds || [],
      }),
    },
    token
  );
}

export async function trashGmailMessage(messageId: string, token?: string | null): Promise<void> {
  await gmailFetch(
    `/messages/${encodeURIComponent(messageId)}/trash`,
    { method: 'POST' },
    token
  );
}

export async function untrashGmailMessage(messageId: string, token?: string | null): Promise<void> {
  await gmailFetch(
    `/messages/${encodeURIComponent(messageId)}/untrash`,
    { method: 'POST' },
    token
  );
}

export async function deleteGmailMessagePermanently(
  messageId: string,
  token?: string | null
): Promise<void> {
  await gmailFetch(
    `/messages/${encodeURIComponent(messageId)}`,
    { method: 'DELETE' },
    token
  );
}
