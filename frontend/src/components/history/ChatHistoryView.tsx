import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  History,
  Loader2,
  MessageSquare,
  MessageSquarePlus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import * as api from '../../api';
import type { ConversationSummary } from '../../types';

interface ChatHistoryViewProps {
  token: string;
  activeConversationId: string | null;
  onOpenConversation: (conversationId: string) => Promise<void>;
  onDeletedConversation: (conversationId: string) => void;
  onNewChat: () => void;
}

function formatTimestamp(iso?: string | null): string {
  if (!iso) return 'Just now';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Recent';

  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `${diffDays}d ago`;

  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
  });
}

export function ChatHistoryView({
  token,
  activeConversationId,
  onOpenConversation,
  onDeletedConversation,
  onNewChat,
}: ChatHistoryViewProps) {
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadConversations = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.listConversations(token);
      setConversations(res.conversations || []);
    } catch (err) {
      setError((err as Error).message || 'Could not load chat history.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter((c) => c.title.toLowerCase().includes(q));
  }, [conversations, query]);

  const handleOpen = async (id: string) => {
    if (openingId || deletingId) return;
    setError(null);
    setOpeningId(id);
    try {
      await onOpenConversation(id);
    } catch (err) {
      setError((err as Error).message || 'Could not open this conversation.');
    } finally {
      setOpeningId(null);
    }
  };

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (deletingId || openingId) return;
    setError(null);
    setDeletingId(id);
    try {
      await api.deleteConversation(token, id);
      setConversations((prev) => prev.filter((c) => c.id !== id));
      onDeletedConversation(id);
    } catch (err) {
      setError((err as Error).message || 'Could not delete conversation.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto px-6 py-6 bg-white">
      <div className="max-w-4xl mx-auto space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-2xl font-semibold text-[#1f1f1f] flex items-center gap-2.5">
              <History className="h-6 w-6 text-[#0d55d4]" />
              Chat History
            </h2>
            <p className="text-sm text-[#5f6368] mt-0.5">
              Reopen past conversations with Genie or clean up old threads.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadConversations()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#f0f4f9] hover:bg-[#e8eef7] border border-[#e0e3e7] text-xs font-medium text-[#1f1f1f] transition cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={onNewChat}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#0d55d4] hover:bg-[#07327c] text-white text-xs font-medium shadow-sm transition cursor-pointer"
            >
              <MessageSquarePlus className="h-3.5 w-3.5" />
              New Chat
            </button>
          </div>
        </div>

        {/* Search bar */}
        <div className="flex items-center gap-2.5 rounded-full border border-[#e0e3e7] bg-[#f8fafd] focus-within:bg-white focus-within:border-[#74a4e4] px-4 py-2.5 transition">
          <Search className="h-4 w-4 text-[#828485] shrink-0" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search past conversations…"
            className="flex-1 bg-transparent text-sm text-[#1f1f1f] placeholder:text-[#828485] outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="text-xs text-[#5f6368] hover:text-[#1f1f1f] cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>

        {error && (
          <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-[#b3261e] flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              {error}
            </span>
            <button
              type="button"
              onClick={() => void loadConversations()}
              className="px-3 py-1 rounded-full bg-white border border-red-200 text-[#b3261e] font-medium hover:bg-red-100 cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {loading ? (
          <div className="rounded-3xl border border-[#e0e3e7] bg-[#f8fafd] py-16 flex items-center justify-center gap-2 text-sm text-[#5f6368]">
            <Loader2 className="h-4 w-4 animate-spin text-[#0d55d4]" />
            Loading conversations…
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-3xl border border-[#e0e3e7] bg-[#f8fafd] py-14 px-6 text-center space-y-3">
            <div className="mx-auto h-11 w-11 rounded-2xl bg-white border border-[#e0e3e7] flex items-center justify-center text-[#0d55d4]">
              <MessageSquare className="h-5 w-5" />
            </div>
            <div className="text-sm font-medium text-[#1f1f1f]">
              {query.trim() ? 'No matching conversations' : 'No chat history yet'}
            </div>
            <p className="text-xs text-[#5f6368] max-w-sm mx-auto">
              {query.trim()
                ? 'Try a different search term or clear the filter.'
                : 'Start a conversation with Genie to browse menus, edit your cart, or place an order.'}
            </p>
            {!query.trim() && (
              <button
                type="button"
                onClick={onNewChat}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#0d55d4] hover:bg-[#07327c] text-white text-xs font-medium transition cursor-pointer mt-1"
              >
                <MessageSquarePlus className="h-3.5 w-3.5" />
                Start New Chat
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            {filtered.map((conv) => {
              const isActive = conv.id === activeConversationId;
              const isOpening = openingId === conv.id;
              const isDeleting = deletingId === conv.id;
              const count = conv.message_count ?? 0;

              return (
                <div
                  key={conv.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => void handleOpen(conv.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      void handleOpen(conv.id);
                    }
                  }}
                  className={`group rounded-3xl border p-4 flex items-center justify-between gap-4 transition cursor-pointer ${
                    isActive
                      ? 'border-[#74a4e4] bg-[#f0f4f9]'
                      : 'border-[#e0e3e7] bg-white hover:border-[#74a4e4] hover:bg-[#f8fafd]'
                  }`}
                >
                  <div className="flex items-center gap-3.5 min-w-0 flex-1">
                    <div
                      className={`h-10 w-10 rounded-2xl border flex items-center justify-center shrink-0 ${
                        isActive
                          ? 'bg-white border-[#74a4e4]/60 text-[#0d55d4]'
                          : 'bg-[#f8fafd] border-[#e0e3e7] text-[#5f6368] group-hover:text-[#0d55d4]'
                      }`}
                    >
                      {isOpening ? (
                        <Loader2 className="h-4 w-4 animate-spin text-[#0d55d4]" />
                      ) : (
                        <MessageSquare className="h-4 w-4" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-sm font-semibold text-[#1f1f1f] truncate">
                          {conv.title || 'Untitled Conversation'}
                        </span>
                        {isActive && (
                          <span className="px-2 py-0.5 rounded-full bg-[#0d55d4]/10 text-[#07327c] text-[10px] font-semibold shrink-0">
                            Active
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-xs text-[#5f6368] mt-0.5">
                        <span>{formatTimestamp(conv.updated_at || conv.created_at)}</span>
                        <span className="text-[#b7b9bc]">·</span>
                        <span>
                          {count} {count === 1 ? 'message' : 'messages'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="hidden sm:inline-flex px-3 py-1.5 rounded-full bg-[#f0f4f9] group-hover:bg-white border border-[#e0e3e7] text-[11px] font-medium text-[#07327c]">
                      {isOpening ? 'Opening…' : 'Open'}
                    </span>
                    <button
                      type="button"
                      disabled={isDeleting || isOpening}
                      onClick={(e) => void handleDelete(e, conv.id)}
                      aria-label={`Delete conversation ${conv.title}`}
                      title="Delete conversation"
                      className="p-2 rounded-full text-[#828485] hover:text-[#b3261e] hover:bg-red-50 transition cursor-pointer disabled:opacity-40"
                    >
                      {isDeleting ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Trash2 className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

