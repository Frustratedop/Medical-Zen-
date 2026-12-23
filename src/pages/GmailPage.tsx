import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Archive,
  CheckCircle2,
  FileText,
  Forward,
  Inbox,
  Loader2,
  LogOut,
  Mail,
  MailOpen,
  PenSquare,
  RefreshCw,
  Reply,
  RotateCcw,
  Search,
  Send,
  Star,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  clearCachedGmailAccessToken,
  connectGmailWithGoogle,
  getCachedGmailAccessToken,
  getCachedGmailTokenAccount,
} from '../firebase.ts';
import {
  GmailApiError,
  type GmailLabel,
  type GmailMessageSummary,
  type GmailProfile,
  createGmailDraft,
  deleteGmailMessagePermanently,
  fetchGmailLabels,
  fetchGmailProfile,
  listGmailMessages,
  modifyGmailMessageLabels,
  sendGmailMessage,
  trashGmailMessage,
  untrashGmailMessage,
} from '../services/gmailService.ts';
import { usePharmacy } from '../services/store.tsx';
import { AccessibleDialog } from '../components/common/AccessibleDialog.tsx';

type SystemFolderId = 'INBOX' | 'SENT' | 'DRAFT' | 'STARRED' | 'TRASH';

const SYSTEM_FOLDERS: Array<{ id: SystemFolderId; label: string; icon: React.ReactNode }> = [
  { id: 'INBOX', label: 'Inbox', icon: <Inbox className="w-4 h-4" /> },
  { id: 'STARRED', label: 'Starred', icon: <Star className="w-4 h-4" /> },
  { id: 'SENT', label: 'Sent', icon: <Send className="w-4 h-4" /> },
  { id: 'DRAFT', label: 'Drafts', icon: <FileText className="w-4 h-4" /> },
  { id: 'TRASH', label: 'Trash', icon: <Trash2 className="w-4 h-4" /> },
];

type PendingConfirmAction =
  | { type: 'send'; to: string; cc: string; subject: string; body: string; threadId?: string }
  | { type: 'trash'; message: GmailMessageSummary }
  | { type: 'delete_permanent'; message: GmailMessageSummary }
  | { type: 'archive'; message: GmailMessageSummary };

function formatSenderName(from: string): string {
  const match = from.match(/^"?([^"<]+)"?\s*<.*>$/);
  return match ? match[1].trim() : from;
}

function formatMessageDate(dateMs: number): string {
  if (!dateMs) return '';
  const d = new Date(dateMs);
  const now = new Date();
  const sameDay =
    d.getDate() === now.getDate() &&
    d.getMonth() === now.getMonth() &&
    d.getFullYear() === now.getFullYear();
  if (sameDay) {
    return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
  }
  const sameYear = d.getFullYear() === now.getFullYear();
  return d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
}

const GoogleSignInButton: React.FC<{
  onClick: () => void;
  disabled?: boolean;
  label?: string;
}> = ({ onClick, disabled, label = 'Sign in with Google' }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    className="gsi-material-button inline-flex items-center justify-center gap-3 px-5 py-2.5 h-11 rounded-full bg-white border border-slate-300 text-slate-800 text-sm font-medium shadow-xs hover:bg-slate-50 hover:shadow-sm active:bg-slate-100 disabled:opacity-60 transition cursor-pointer"
  >
    <svg
      version="1.1"
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 48 48"
      className="w-5 h-5 shrink-0 block"
      aria-hidden="true"
    >
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
      <path fill="none" d="M0 0h48v48H0z" />
    </svg>
    <span>{disabled ? 'Connecting...' : label}</span>
  </button>
);

export const GmailPage: React.FC = () => {
  const { currentPharmacy, currentUser } = usePharmacy();

  const [accessToken, setAccessToken] = useState<string | null>(() => getCachedGmailAccessToken());
  const [connectedAccount, setConnectedAccount] = useState<string | null>(() =>
    getCachedGmailTokenAccount()
  );
  const [profile, setProfile] = useState<GmailProfile | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [labels, setLabels] = useState<GmailLabel[]>([]);
  const [activeLabelId, setActiveLabelId] = useState<string>('INBOX');
  const [searchInput, setSearchInput] = useState('');
  const [activeQuery, setActiveQuery] = useState('');

  const [messages, setMessages] = useState<GmailMessageSummary[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | null>(null);
  const [selectedMessageId, setSelectedMessageId] = useState<string | null>(null);

  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isActionBusy, setIsActionBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Compose / Draft State
  const [isComposeOpen, setIsComposeOpen] = useState(false);
  const [composeTo, setComposeTo] = useState('');
  const [composeCc, setComposeCc] = useState('');
  const [composeSubject, setComposeSubject] = useState('');
  const [composeBody, setComposeBody] = useState('');
  const [composeThreadId, setComposeThreadId] = useState<string | undefined>(undefined);
  const [composeError, setComposeError] = useState<string | null>(null);

  // Explicit Confirmation Dialog for mutating / destructive operations
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmAction | null>(null);

  const selectedMessage = useMemo(
    () => messages.find((m) => m.id === selectedMessageId) || null,
    [messages, selectedMessageId]
  );

  const userLabels = useMemo(
    () => labels.filter((l) => l.type === 'user').sort((a, b) => a.name.localeCompare(b.name)),
    [labels]
  );

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3500);
  }, []);

  const handleDisconnect = useCallback(() => {
    clearCachedGmailAccessToken();
    setAccessToken(null);
    setConnectedAccount(null);
    setProfile(null);
    setLabels([]);
    setMessages([]);
    setNextPageToken(null);
    setSelectedMessageId(null);
    setErrorMsg(null);
    setAuthNotice('Disconnected Gmail session from this browser tab.');
  }, []);

  const handleApiError = useCallback((err: unknown) => {
    if (err instanceof GmailApiError && err.status === 401) {
      clearCachedGmailAccessToken();
      setAccessToken(null);
      setConnectedAccount(null);
      setProfile(null);
      setAuthNotice('Your Gmail access expired. Please sign in with Google again to continue.');
      return;
    }
    setErrorMsg(err instanceof Error ? err.message : 'Unable to reach Gmail.');
  }, []);

  const loadWorkspace = useCallback(
    async (
      token: string,
      opts: { labelId: string; query: string; appendPageToken?: string | null }
    ) => {
      if (opts.appendPageToken) {
        setIsLoadingMore(true);
      } else {
        setIsLoadingMessages(true);
      }
      setErrorMsg(null);
      try {
        const res = await listGmailMessages({
          labelId: opts.labelId,
          query: opts.query,
          pageToken: opts.appendPageToken || undefined,
          maxResults: 20,
          token,
        });
        setMessages((prev) => (opts.appendPageToken ? [...prev, ...res.messages] : res.messages));
        setNextPageToken(res.nextPageToken);
        if (!opts.appendPageToken) {
          setSelectedMessageId((prev) =>
            prev && res.messages.some((m) => m.id === prev) ? prev : res.messages[0]?.id || null
          );
        }
      } catch (err) {
        handleApiError(err);
      } finally {
        setIsLoadingMessages(false);
        setIsLoadingMore(false);
      }
    },
    [handleApiError]
  );

  const hydrateAccountMeta = useCallback(
    async (token: string) => {
      try {
        const [prof, lbls] = await Promise.all([fetchGmailProfile(token), fetchGmailLabels(token)]);
        setProfile(prof);
        setConnectedAccount(prof.emailAddress);
        setLabels(lbls);
      } catch (err) {
        handleApiError(err);
      }
    },
    [handleApiError]
  );

  useEffect(() => {
    if (!accessToken) return;
    void hydrateAccountMeta(accessToken);
  }, [accessToken, hydrateAccountMeta]);

  useEffect(() => {
    if (!accessToken) return;
    void loadWorkspace(accessToken, { labelId: activeLabelId, query: activeQuery });
  }, [accessToken, activeLabelId, activeQuery, loadWorkspace]);

  const handleConnect = async () => {
    setIsConnecting(true);
    setAuthNotice(null);
    setErrorMsg(null);
    try {
      const result = await connectGmailWithGoogle(currentUser?.email || undefined);
      setAccessToken(result.accessToken);
      setConnectedAccount(result.user.email || result.user.uid);
    } catch (err: any) {
      const code = String(err?.code || '');
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthNotice('Sign-in was cancelled. Click "Sign in with Google" to connect Gmail.');
      } else {
        setAuthNotice(
          err?.message || 'Unable to connect Gmail. Please allow pop-ups and try again.'
        );
      }
    } finally {
      setIsConnecting(false);
    }
  };

  const openCompose = (prefill?: {
    to?: string;
    cc?: string;
    subject?: string;
    body?: string;
    threadId?: string;
  }) => {
    setComposeTo(prefill?.to || '');
    setComposeCc(prefill?.cc || '');
    setComposeSubject(prefill?.subject || '');
    setComposeBody(prefill?.body || '');
    setComposeThreadId(prefill?.threadId);
    setComposeError(null);
    setIsComposeOpen(true);
  };

  const handleApplyTemplate = (kind: 'po' | 'invoice' | 'followup') => {
    const storeName = currentPharmacy?.name || 'our pharmacy';
    if (kind === 'po') {
      setComposeSubject(`Purchase Order Request — ${storeName}`);
      setComposeBody(
        `Hello,\n\nPlease share stock availability, GST invoice terms, and earliest dispatch date for the following items:\n\n- \n\nRegards,\n${storeName}`
      );
    } else if (kind === 'invoice') {
      setComposeSubject(`Tax Invoice from ${storeName}`);
      setComposeBody(
        `Hello,\n\nThank you for visiting ${storeName}. Please find your invoice details below or let us know if you need a duplicate copy.\n\nInvoice #: \nAmount: ₹\n\nRegards,\n${storeName}`
      );
    } else {
      setComposeSubject(`Payment / Order Follow-up — ${storeName}`);
      setComposeBody(
        `Hello,\n\nFollowing up regarding our recent pharmacy order / statement. Please confirm the current status at your convenience.\n\nRegards,\n${storeName}`
      );
    }
  };

  const handleSubmitCompose = (e: React.FormEvent) => {
    e.preventDefault();
    setComposeError(null);
    const to = composeTo.trim();
    const subject = composeSubject.trim();
    if (!to) {
      setComposeError('Recipient email address is required.');
      return;
    }
    if (!subject) {
      setComposeError('Subject line is required.');
      return;
    }
    setPendingConfirm({
      type: 'send',
      to,
      cc: composeCc.trim(),
      subject,
      body: composeBody,
      threadId: composeThreadId,
    });
  };

  const handleSaveDraft = async () => {
    if (!accessToken) return;
    setComposeError(null);
    if (!composeTo.trim() && !composeSubject.trim() && !composeBody.trim()) {
      setComposeError('Enter at least a recipient, subject, or message to save a draft.');
      return;
    }
    setIsActionBusy(true);
    try {
      await createGmailDraft(
        {
          to: composeTo.trim(),
          cc: composeCc.trim() || undefined,
          subject: composeSubject.trim(),
          body: composeBody,
          threadId: composeThreadId,
        },
        accessToken
      );
      setIsComposeOpen(false);
      showToast('Draft saved to Gmail.');
      if (activeLabelId === 'DRAFT') {
        void loadWorkspace(accessToken, { labelId: activeLabelId, query: activeQuery });
      }
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsActionBusy(false);
    }
  };

  const handleToggleStar = async (msg: GmailMessageSummary) => {
    if (!accessToken) return;
    setIsActionBusy(true);
    try {
      await modifyGmailMessageLabels(
        msg.id,
        msg.isStarred ? { removeLabelIds: ['STARRED'] } : { addLabelIds: ['STARRED'] },
        accessToken
      );
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msg.id
            ? {
                ...m,
                isStarred: !m.isStarred,
                labelIds: m.isStarred
                  ? m.labelIds.filter((l) => l !== 'STARRED')
                  : [...m.labelIds, 'STARRED'],
              }
            : m
        )
      );
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsActionBusy(false);
    }
  };

  const handleToggleRead = async (msg: GmailMessageSummary) => {
    if (!accessToken) return;
    setIsActionBusy(true);
    try {
      await modifyGmailMessageLabels(
        msg.id,
        msg.isUnread ? { removeLabelIds: ['UNREAD'] } : { addLabelIds: ['UNREAD'] },
        accessToken
      );
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msg.id
            ? {
                ...m,
                isUnread: !m.isUnread,
                labelIds: m.isUnread
                  ? m.labelIds.filter((l) => l !== 'UNREAD')
                  : [...m.labelIds, 'UNREAD'],
              }
            : m
        )
      );
      showToast(msg.isUnread ? 'Marked as read.' : 'Marked as unread.');
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsActionBusy(false);
    }
  };

  const handleRestoreFromTrash = async (msg: GmailMessageSummary) => {
    if (!accessToken) return;
    setIsActionBusy(true);
    try {
      await untrashGmailMessage(msg.id, accessToken);
      setMessages((prev) => prev.filter((m) => m.id !== msg.id));
      setSelectedMessageId(null);
      showToast('Restored email from Trash.');
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsActionBusy(false);
    }
  };

  const executeConfirmedAction = async () => {
    if (!pendingConfirm || !accessToken) return;
    setIsActionBusy(true);
    setErrorMsg(null);
    const action = pendingConfirm;
    setPendingConfirm(null);
    try {
      if (action.type === 'send') {
        await sendGmailMessage(
          {
            to: action.to,
            cc: action.cc || undefined,
            subject: action.subject,
            body: action.body,
            threadId: action.threadId,
          },
          accessToken
        );
        setIsComposeOpen(false);
        showToast(`Email sent to ${action.to}.`);
        if (activeLabelId === 'SENT') {
          void loadWorkspace(accessToken, { labelId: activeLabelId, query: activeQuery });
        }
      } else if (action.type === 'trash') {
        await trashGmailMessage(action.message.id, accessToken);
        setMessages((prev) => prev.filter((m) => m.id !== action.message.id));
        setSelectedMessageId(null);
        showToast('Moved email to Trash.');
      } else if (action.type === 'delete_permanent') {
        await deleteGmailMessagePermanently(action.message.id, accessToken);
        setMessages((prev) => prev.filter((m) => m.id !== action.message.id));
        setSelectedMessageId(null);
        showToast('Email permanently deleted.');
      } else if (action.type === 'archive') {
        await modifyGmailMessageLabels(
          action.message.id,
          { removeLabelIds: ['INBOX'] },
          accessToken
        );
        if (activeLabelId === 'INBOX') {
          setMessages((prev) => prev.filter((m) => m.id !== action.message.id));
          setSelectedMessageId(null);
        } else {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === action.message.id
                ? { ...m, labelIds: m.labelIds.filter((l) => l !== 'INBOX') }
                : m
            )
          );
        }
        showToast('Email archived.');
      }
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsActionBusy(false);
    }
  };

  // Signed-out / Disconnected Connect Screen (no fake emails)
  if (!accessToken) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 sm:py-16">
        <div className="bg-white border border-slate-200 rounded-2xl shadow-xs p-6 sm:p-10 text-center space-y-6">
          <div className="w-14 h-14 rounded-2xl bg-teal-50 border border-teal-200 text-teal-700 flex items-center justify-center mx-auto">
            <Mail className="w-7 h-7" />
          </div>

          <div className="space-y-2 max-w-lg mx-auto">
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              Connect Gmail to {currentPharmacy?.name || 'Medical Zen'}
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Access your live Gmail inbox, drafts, and labels to correspond with suppliers and
              customers directly from your workspace. Emails are read and sent only with your
              permission and kept strictly in memory for this session.
            </p>
          </div>

          {authNotice && (
            <div
              role="alert"
              className="max-w-md mx-auto p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium flex items-start gap-2 text-left"
            >
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>{authNotice}</span>
            </div>
          )}

          <div className="flex flex-col items-center gap-3 pt-1">
            <GoogleSignInButton onClick={handleConnect} disabled={isConnecting} />
            <p className="text-[11px] text-slate-500 max-w-md">
              Every outgoing email, archive, trash, or permanent delete action asks for your
              explicit confirmation first.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4 border-t border-slate-100 text-left text-xs">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
              <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                <Inbox className="w-3.5 h-3.5 text-teal-700" />
                <span>Live Inbox &amp; Labels</span>
              </div>
              <p className="text-slate-600 text-[11px]">
                Browse folders, search messages, and read supplier correspondence.
              </p>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
              <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                <Send className="w-3.5 h-3.5 text-teal-700" />
                <span>Draft &amp; Send Safely</span>
              </div>
              <p className="text-slate-600 text-[11px]">
                Use quick pharmacy templates, save drafts, and confirm before sending.
              </p>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
              <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                <Trash2 className="w-3.5 h-3.5 text-teal-700" />
                <span>Protected Actions</span>
              </div>
              <p className="text-slate-600 text-[11px]">
                Access tokens stay in memory only and never touch browser storage.
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-4">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-lg sm:text-xl font-bold text-slate-900 flex items-center gap-2">
            <Mail className="w-5 h-5 text-teal-700 shrink-0" />
            <span>Gmail</span>
          </h1>
          <p className="text-xs text-slate-500 truncate">
            {profile?.emailAddress || connectedAccount || 'Connected Gmail account'}
            {typeof profile?.messagesTotal === 'number'
              ? ` · ${profile.messagesTotal.toLocaleString('en-IN')} total messages`
              : ''}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => openCompose()}
            className="px-3.5 py-2 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-xl flex items-center gap-1.5 min-h-[40px] shadow-xs"
          >
            <PenSquare className="w-4 h-4" />
            <span>Compose</span>
          </button>
          <button
            type="button"
            onClick={() =>
              void loadWorkspace(accessToken, { labelId: activeLabelId, query: activeQuery })
            }
            disabled={isLoadingMessages}
            aria-label="Refresh emails"
            className="px-3 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-xl flex items-center gap-1.5 min-h-[40px]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingMessages ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
          <button
            type="button"
            onClick={handleDisconnect}
            className="px-3 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-xl flex items-center gap-1.5 min-h-[40px]"
          >
            <LogOut className="w-3.5 h-3.5 text-slate-500" />
            <span className="hidden sm:inline">Disconnect</span>
          </button>
        </div>
      </div>

      {/* Feedback Banners */}
      {toastMsg && (
        <div
          role="status"
          className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs font-medium flex flex-wrap items-center justify-between gap-2"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() =>
              void loadWorkspace(accessToken, { labelId: activeLabelId, query: activeQuery })
            }
            className="px-2.5 py-1 bg-white border border-rose-300 text-rose-700 rounded-lg font-semibold text-[11px]"
          >
            Retry
          </button>
        </div>
      )}

      {/* Search Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setActiveQuery(searchInput.trim());
        }}
        className="flex items-center gap-2"
      >
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search Gmail (e.g. from:supplier@example.com, invoice, has:attachment)..."
            className="w-full pl-9 pr-9 py-2.5 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-600 min-h-[42px]"
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => {
                setSearchInput('');
                setActiveQuery('');
              }}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        <button
          type="submit"
          className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl min-h-[42px] shrink-0"
        >
          Search
        </button>
      </form>

      {/* Main Mail Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Folders & Labels */}
        <aside className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-2 space-y-1 overflow-x-auto lg:overflow-visible flex lg:flex-col gap-1 lg:gap-0">
          {SYSTEM_FOLDERS.map((folder) => {
            const isActive = activeLabelId === folder.id;
            return (
              <button
                key={folder.id}
                type="button"
                onClick={() => {
                  setActiveLabelId(folder.id);
                  setSelectedMessageId(null);
                }}
                className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition min-h-[38px] ${
                  isActive
                    ? 'bg-teal-50 text-teal-800 border border-teal-200/80'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 border border-transparent'
                }`}
              >
                {folder.icon}
                <span>{folder.label}</span>
              </button>
            );
          })}

          {userLabels.length > 0 && (
            <div className="hidden lg:block pt-2 mt-2 border-t border-slate-100 space-y-0.5">
              <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Labels
              </div>
              {userLabels.map((lbl) => (
                <button
                  key={lbl.id}
                  type="button"
                  onClick={() => {
                    setActiveLabelId(lbl.id);
                    setSelectedMessageId(null);
                  }}
                  className={`w-full flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs truncate transition ${
                    activeLabelId === lbl.id
                      ? 'bg-teal-50 text-teal-800 font-semibold'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <Tag className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{lbl.name}</span>
                </button>
              ))}
            </div>
          )}
        </aside>

        {/* Message List */}
        <section className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col max-h-[70vh]">
          <div className="px-3.5 py-2.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between text-xs">
            <span className="font-bold text-slate-800">
              {SYSTEM_FOLDERS.find((f) => f.id === activeLabelId)?.label ||
                userLabels.find((l) => l.id === activeLabelId)?.name ||
                'Messages'}
            </span>
            <span className="text-[11px] text-slate-500 tabular-nums">
              {messages.length} loaded
            </span>
          </div>

          <div className="overflow-y-auto flex-1 divide-y divide-slate-100">
            {isLoadingMessages ? (
              <div className="p-3 space-y-2.5">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div key={idx} className="animate-pulse space-y-1.5 p-2 rounded-lg bg-slate-50">
                    <div className="flex justify-between gap-2">
                      <div className="h-3 w-28 bg-slate-200 rounded" />
                      <div className="h-3 w-12 bg-slate-200 rounded" />
                    </div>
                    <div className="h-3 w-3/4 bg-slate-200 rounded" />
                    <div className="h-2.5 w-full bg-slate-100 rounded" />
                  </div>
                ))}
              </div>
            ) : messages.length === 0 ? (
              <div className="p-8 text-center space-y-2 text-slate-500">
                <Mail className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-xs font-semibold text-slate-700">No messages found</p>
                <p className="text-[11px]">
                  {activeQuery
                    ? 'Try clearing or adjusting your search query.'
                    : 'This folder is currently empty.'}
                </p>
              </div>
            ) : (
              messages.map((msg) => {
                const isSelected = msg.id === selectedMessageId;
                return (
                  <button
                    key={msg.id}
                    type="button"
                    onClick={() => setSelectedMessageId(msg.id)}
                    className={`w-full text-left px-3.5 py-3 transition flex flex-col gap-1 ${
                      isSelected
                        ? 'bg-teal-50/80 border-l-2 border-l-teal-700'
                        : 'hover:bg-slate-50 border-l-2 border-l-transparent'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-xs truncate ${
                          msg.isUnread ? 'font-bold text-slate-950' : 'font-medium text-slate-700'
                        }`}
                      >
                        {activeLabelId === 'SENT'
                          ? `To: ${formatSenderName(msg.to || 'Recipient')}`
                          : formatSenderName(msg.from)}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        {msg.isStarred && (
                          <Star className="w-3 h-3 fill-amber-400 text-amber-500" />
                        )}
                        <span className="text-[10px] text-slate-500 tabular-nums">
                          {formatMessageDate(msg.internalDateMs)}
                        </span>
                      </div>
                    </div>
                    <div
                      className={`text-xs truncate ${
                        msg.isUnread ? 'font-semibold text-slate-900' : 'text-slate-800'
                      }`}
                    >
                      {msg.subject}
                    </div>
                    <p className="text-[11px] text-slate-500 line-clamp-1">{msg.snippet}</p>
                  </button>
                );
              })
            )}
          </div>

          {nextPageToken && (
            <div className="p-2.5 border-t border-slate-200 bg-slate-50">
              <button
                type="button"
                disabled={isLoadingMore}
                onClick={() =>
                  void loadWorkspace(accessToken, {
                    labelId: activeLabelId,
                    query: activeQuery,
                    appendPageToken: nextPageToken,
                  })
                }
                className="w-full py-2 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-xl flex items-center justify-center gap-2 min-h-[38px]"
              >
                {isLoadingMore && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Load more messages</span>
              </button>
            </div>
          )}
        </section>

        {/* Message Reader */}
        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col min-h-[420px] max-h-[70vh]">
          {!selectedMessage ? (
            <div className="flex-1 flex flex-col items-center justify-center p-10 text-center text-slate-500 space-y-2">
              <MailOpen className="w-9 h-9 text-slate-300" />
              <p className="text-sm font-semibold text-slate-700">Select a message to read</p>
              <p className="text-xs max-w-xs">
                Choose an email from the list on the left or compose a new message.
              </p>
            </div>
          ) : (
            <>
              <div className="p-4 border-b border-slate-200 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="text-base font-bold text-slate-900 leading-snug break-words">
                    {selectedMessage.subject}
                  </h2>
                  <button
                    type="button"
                    disabled={isActionBusy}
                    onClick={() => void handleToggleStar(selectedMessage)}
                    aria-label={selectedMessage.isStarred ? 'Remove star' : 'Star message'}
                    className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 shrink-0"
                  >
                    <Star
                      className={`w-4 h-4 ${
                        selectedMessage.isStarred ? 'fill-amber-400 text-amber-500' : ''
                      }`}
                    />
                  </button>
                </div>

                <div className="text-xs text-slate-600 space-y-0.5 break-words">
                  <div>
                    <span className="font-semibold text-slate-800">From:</span>{' '}
                    {selectedMessage.from}
                  </div>
                  {selectedMessage.to && (
                    <div>
                      <span className="font-semibold text-slate-800">To:</span>{' '}
                      {selectedMessage.to}
                    </div>
                  )}
                  {selectedMessage.cc && (
                    <div>
                      <span className="font-semibold text-slate-800">Cc:</span>{' '}
                      {selectedMessage.cc}
                    </div>
                  )}
                  <div>
                    <span className="font-semibold text-slate-800">Date:</span>{' '}
                    {selectedMessage.date}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      openCompose({
                        to: selectedMessage.from,
                        subject: selectedMessage.subject.startsWith('Re:')
                          ? selectedMessage.subject
                          : `Re: ${selectedMessage.subject}`,
                        body: `\n\n--- On ${selectedMessage.date}, ${selectedMessage.from} wrote ---\n${selectedMessage.bodyText}`,
                        threadId: selectedMessage.threadId,
                      })
                    }
                    className="px-2.5 py-1.5 bg-teal-700 hover:bg-teal-800 text-white rounded-lg text-[11px] font-semibold flex items-center gap-1 min-h-[34px]"
                  >
                    <Reply className="w-3.5 h-3.5" />
                    <span>Reply</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      openCompose({
                        subject: selectedMessage.subject.startsWith('Fwd:')
                          ? selectedMessage.subject
                          : `Fwd: ${selectedMessage.subject}`,
                        body: `\n\n--- Forwarded message ---\nFrom: ${selectedMessage.from}\nDate: ${selectedMessage.date}\nSubject: ${selectedMessage.subject}\n\n${selectedMessage.bodyText}`,
                      })
                    }
                    className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-[11px] font-semibold flex items-center gap-1 min-h-[34px]"
                  >
                    <Forward className="w-3.5 h-3.5" />
                    <span>Forward</span>
                  </button>
                  <button
                    type="button"
                    disabled={isActionBusy}
                    onClick={() => void handleToggleRead(selectedMessage)}
                    className="px-2.5 py-1.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-lg text-[11px] font-semibold flex items-center gap-1 min-h-[34px]"
                  >
                    {selectedMessage.isUnread ? (
                      <>
                        <MailOpen className="w-3.5 h-3.5" />
                        <span>Mark Read</span>
                      </>
                    ) : (
                      <>
                        <Mail className="w-3.5 h-3.5" />
                        <span>Mark Unread</span>
                      </>
                    )}
                  </button>
                  {selectedMessage.labelIds.includes('INBOX') && activeLabelId !== 'TRASH' && (
                    <button
                      type="button"
                      disabled={isActionBusy}
                      onClick={() =>
                        setPendingConfirm({ type: 'archive', message: selectedMessage })
                      }
                      className="px-2.5 py-1.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-lg text-[11px] font-semibold flex items-center gap-1 min-h-[34px]"
                    >
                      <Archive className="w-3.5 h-3.5" />
                      <span>Archive</span>
                    </button>
                  )}
                  {activeLabelId === 'TRASH' ? (
                    <>
                      <button
                        type="button"
                        disabled={isActionBusy}
                        onClick={() => void handleRestoreFromTrash(selectedMessage)}
                        className="px-2.5 py-1.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-lg text-[11px] font-semibold flex items-center gap-1 min-h-[34px]"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Restore</span>
                      </button>
                      <button
                        type="button"
                        disabled={isActionBusy}
                        onClick={() =>
                          setPendingConfirm({ type: 'delete_permanent', message: selectedMessage })
                        }
                        className="px-2.5 py-1.5 bg-rose-50 border border-rose-200 hover:bg-rose-100 text-rose-700 rounded-lg text-[11px] font-semibold flex items-center gap-1 min-h-[34px]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete Forever</span>
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={isActionBusy}
                      onClick={() => setPendingConfirm({ type: 'trash', message: selectedMessage })}
                      className="px-2.5 py-1.5 bg-white border border-rose-200 hover:bg-rose-50 text-rose-700 rounded-lg text-[11px] font-semibold flex items-center gap-1 min-h-[34px]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Trash</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="p-4 overflow-y-auto flex-1">
                <pre className="whitespace-pre-wrap break-words font-sans text-xs sm:text-[13px] text-slate-800 leading-relaxed">
                  {selectedMessage.bodyText || '(Empty message body)'}
                </pre>
              </div>
            </>
          )}
        </section>
      </div>

      {/* Compose / Reply Modal */}
      <AccessibleDialog
        open={isComposeOpen}
        onClose={() => setIsComposeOpen(false)}
        title="Compose Email"
        subtitle={profile?.emailAddress || connectedAccount || undefined}
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSubmitCompose} noValidate className="space-y-3 text-xs">
          <div className="flex flex-wrap items-center gap-1.5 pb-1">
            <span className="text-[11px] font-semibold text-slate-500">Templates:</span>
            <button
              type="button"
              onClick={() => handleApplyTemplate('po')}
              className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-medium text-[11px] min-h-[34px]"
            >
              Supplier PO
            </button>
            <button
              type="button"
              onClick={() => handleApplyTemplate('invoice')}
              className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-medium text-[11px] min-h-[34px]"
            >
              Customer Invoice
            </button>
            <button
              type="button"
              onClick={() => handleApplyTemplate('followup')}
              className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-medium text-[11px] min-h-[34px]"
            >
              Order Follow-up
            </button>
          </div>

          <div>
            <label htmlFor="gmail-to" className="block font-semibold text-slate-700 mb-1">
              To *
            </label>
            <input
              id="gmail-to"
              type="text"
              required
              value={composeTo}
              onChange={(e) => setComposeTo(e.target.value)}
              placeholder="recipient@example.com"
              className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white min-h-[40px]"
            />
          </div>

          <div>
            <label htmlFor="gmail-cc" className="block font-semibold text-slate-700 mb-1">
              Cc (optional)
            </label>
            <input
              id="gmail-cc"
              type="text"
              value={composeCc}
              onChange={(e) => setComposeCc(e.target.value)}
              placeholder="copy@example.com"
              className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white min-h-[40px]"
            />
          </div>

          <div>
            <label htmlFor="gmail-subject" className="block font-semibold text-slate-700 mb-1">
              Subject *
            </label>
            <input
              id="gmail-subject"
              type="text"
              required
              value={composeSubject}
              onChange={(e) => setComposeSubject(e.target.value)}
              placeholder="Enter subject"
              className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white min-h-[40px]"
            />
          </div>

          <div>
            <label htmlFor="gmail-body" className="block font-semibold text-slate-700 mb-1">
              Message
            </label>
            <textarea
              id="gmail-body"
              rows={8}
              value={composeBody}
              onChange={(e) => setComposeBody(e.target.value)}
              placeholder="Write your message..."
              className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white resize-y"
            />
          </div>

          {composeError && (
            <div role="alert" className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold">
              {composeError}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setIsComposeOpen(false)}
              className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-semibold hover:bg-slate-50 min-h-[40px]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isActionBusy}
              onClick={() => void handleSaveDraft()}
              className="px-4 py-2 rounded-xl border border-teal-700 text-teal-800 bg-teal-50/70 hover:bg-teal-100 font-semibold min-h-[40px]"
            >
              Save Draft
            </button>
            <button
              type="submit"
              disabled={isActionBusy}
              className="px-5 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-semibold flex items-center gap-1.5 min-h-[40px]"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Send Email</span>
            </button>
          </div>
        </form>
      </AccessibleDialog>

      {/* Explicit Confirmation Dialog for Mutating / Destructive Operations */}
      <AccessibleDialog
        open={Boolean(pendingConfirm)}
        onClose={() => setPendingConfirm(null)}
        title={
          pendingConfirm?.type === 'send'
            ? 'Confirm Sending Email'
            : pendingConfirm?.type === 'delete_permanent'
            ? 'Permanently Delete Email?'
            : pendingConfirm?.type === 'trash'
            ? 'Move Email to Trash?'
            : 'Archive Email?'
        }
        maxWidthClass="max-w-md"
      >
        {pendingConfirm && (
          <div className="space-y-4 text-xs">
            {pendingConfirm.type === 'send' && (
              <div className="space-y-2 text-slate-700">
                <p>Are you sure you want to send this email from your Gmail account?</p>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <div>
                    <span className="font-semibold text-slate-900">To:</span> {pendingConfirm.to}
                  </div>
                  {pendingConfirm.cc && (
                    <div>
                      <span className="font-semibold text-slate-900">Cc:</span> {pendingConfirm.cc}
                    </div>
                  )}
                  <div>
                    <span className="font-semibold text-slate-900">Subject:</span>{' '}
                    {pendingConfirm.subject}
                  </div>
                </div>
              </div>
            )}

            {pendingConfirm.type === 'trash' && (
              <p className="text-slate-700 leading-relaxed">
                Move <span className="font-semibold text-slate-900">&ldquo;{pendingConfirm.message.subject}&rdquo;</span>{' '}
                from <span className="font-semibold text-slate-900">{formatSenderName(pendingConfirm.message.from)}</span>{' '}
                to Trash? You can restore it from Trash later.
              </p>
            )}

            {pendingConfirm.type === 'delete_permanent' && (
              <p className="text-rose-900 leading-relaxed">
                Permanently delete{' '}
                <span className="font-semibold">&ldquo;{pendingConfirm.message.subject}&rdquo;</span>?{' '}
                This action cannot be undone and the message will be removed forever from Gmail.
              </p>
            )}

            {pendingConfirm.type === 'archive' && (
              <p className="text-slate-700 leading-relaxed">
                Archive{' '}
                <span className="font-semibold text-slate-900">&ldquo;{pendingConfirm.message.subject}&rdquo;</span>{' '}
                by removing it from your Inbox? You can still find it via search or labels.
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingConfirm(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-semibold hover:bg-slate-50 min-h-[40px]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isActionBusy}
                onClick={() => void executeConfirmedAction()}
                className={`px-4 py-2 rounded-xl text-white font-semibold flex items-center gap-1.5 min-h-[40px] ${
                  pendingConfirm.type === 'delete_permanent' || pendingConfirm.type === 'trash'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-teal-700 hover:bg-teal-800'
                }`}
              >
                {isActionBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>
                  {pendingConfirm.type === 'send'
                    ? 'Confirm & Send'
                    : pendingConfirm.type === 'delete_permanent'
                    ? 'Delete Forever'
                    : pendingConfirm.type === 'trash'
                    ? 'Move to Trash'
                    : 'Confirm Archive'}
                </span>
              </button>
            </div>
          </div>
        )}
      </AccessibleDialog>
    </div>
  );
};
