import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChatMessage } from '../types';

export function chatMessagesKey(userId: string): string {
  return `twiggy_chat_messages:${userId}`;
}

export function conversationIdKey(userId: string): string {
  return `twiggy_conversation_id:${userId}`;
}

export function filterRestorableMessages(list: ChatMessage[]): ChatMessage[] {
  return list.filter(
    (m) =>
      m &&
      typeof m === 'object' &&
      (m.role === 'user' ||
        Boolean(m.content?.trim()) ||
        Boolean(m.order_status) ||
        Boolean(m.service_notice))
  );
}

export function loadSavedMessages(userId: string | null): ChatMessage[] {
  if (!userId) return [];
  try {
    const raw = localStorage.getItem(chatMessagesKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return filterRestorableMessages(parsed as ChatMessage[]);
  } catch {
    return [];
  }
}

export function useChat(token: string | null, userId: string | null) {
  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    token && userId ? loadSavedMessages(userId) : []
  );
  const [conversationId, setConversationId] = useState<string | null>(() =>
    token && userId ? localStorage.getItem(conversationIdKey(userId)) : null
  );
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const lastUserIdRef = useRef<string | null>(userId);

  // Re-initialize chat strictly when switching users without wiping live state on null -> userId
  useEffect(() => {
    if (!token) {
      lastUserIdRef.current = null;
      setMessages([]);
      setConversationId(null);
      return;
    }
    if (userId && lastUserIdRef.current !== userId) {
      const switchedUser = lastUserIdRef.current !== null;
      lastUserIdRef.current = userId;
      const savedMsgs = loadSavedMessages(userId);
      const savedCid = localStorage.getItem(conversationIdKey(userId));
      if (switchedUser) {
        setMessages(savedMsgs);
        setConversationId(savedCid);
      } else {
        if (savedMsgs.length > 0) {
          setMessages((prev) => (prev.length > 0 ? prev : savedMsgs));
        }
        if (savedCid) {
          setConversationId((prev) => prev ?? savedCid);
        }
      }
    }
  }, [token, userId]);

  useEffect(() => {
    if (!token || !userId) return;
    try {
      localStorage.setItem(chatMessagesKey(userId), JSON.stringify(messages.slice(-60)));
    } catch {
      // ignore storage quota errors
    }
  }, [messages, token, userId]);

  const persistConversationId = useCallback(
    (cid: string | null) => {
      setConversationId(cid);
      if (!userId) return;
      if (cid) {
        localStorage.setItem(conversationIdKey(userId), cid);
      } else {
        localStorage.removeItem(conversationIdKey(userId));
      }
    },
    [userId]
  );

  const resetChatState = useCallback(() => {
    if (userId) {
      localStorage.removeItem(conversationIdKey(userId));
      localStorage.removeItem(chatMessagesKey(userId));
    }
    localStorage.removeItem('twiggy_conversation_id');
    localStorage.removeItem('twiggy_chat_messages');
    setMessages([]);
    setConversationId(null);
  }, [userId]);

  return {
    messages,
    setMessages,
    conversationId,
    setConversationId: persistConversationId,
    input,
    setInput,
    sending,
    setSending,
    resetChatState,
  };
}
