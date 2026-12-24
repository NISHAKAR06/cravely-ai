import { useCallback, useEffect, useState } from 'react';
import type { ChatMessage } from '../types';

export const CHAT_MESSAGES_KEY = 'twiggy_chat_messages';
export const CONVERSATION_ID_KEY = 'twiggy_conversation_id';

export function filterRestorableMessages(list: ChatMessage[]): ChatMessage[] {
  return list.filter(
    (m) =>
      m.role === 'user' ||
      Boolean(m.content?.trim()) ||
      Boolean(m.order_status) ||
      Boolean(m.service_notice)
  );
}

export function loadSavedMessages(): ChatMessage[] {
  try {
    const raw = localStorage.getItem(CHAT_MESSAGES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return filterRestorableMessages(parsed as ChatMessage[]);
  } catch {
    return [];
  }
}

export function useChat(token: string | null) {
  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    token ? loadSavedMessages() : []
  );
  const [conversationId, setConversationId] = useState<string | null>(() =>
    localStorage.getItem(CONVERSATION_ID_KEY)
  );
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!token) return;
    try {
      localStorage.setItem(CHAT_MESSAGES_KEY, JSON.stringify(messages.slice(-60)));
    } catch {
      // ignore storage quota errors
    }
  }, [messages, token]);

  const resetChatState = useCallback(() => {
    localStorage.removeItem(CONVERSATION_ID_KEY);
    localStorage.removeItem(CHAT_MESSAGES_KEY);
    setMessages([]);
    setConversationId(null);
  }, []);

  return {
    messages,
    setMessages,
    conversationId,
    setConversationId,
    input,
    setInput,
    sending,
    setSending,
    resetChatState,
  };
}

