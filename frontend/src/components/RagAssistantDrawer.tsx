import React, { useState } from 'react';
import { Bot, X, Send, BookOpen } from 'lucide-react';
import { session } from '../workspace/api';

import { API_BASE } from '../lib/config';

interface Props {
  role: string;
}

interface Message {
  id: string;
  sender: 'user' | 'bot';
  text: string;
  grounded?: boolean;
  citations?: { source: string; section: string }[];
}

export const RagAssistantDrawer: React.FC<Props> = ({ role }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'm1',
      sender: 'bot',
      text: `Hello! Ask me about returns and damaged goods, storing medicines, credit limits and held orders, or short deliveries.`,
      grounded: false,
      citations: []
    }
  ]);

  const handleSend = async () => {
    if (!input.trim() || loading) return;
    const userMsgText = input;
    setInput('');

    const userMsg: Message = { id: `u_${Date.now()}`, sender: 'user', text: userMsgText };
    setMessages(prev => [...prev, userMsg]);
    setLoading(true);

    try {
      // Signed-in owners also get answers from their own stock, dues and staff. Everyone else, and
      // anyone whose login has ended, gets the policy assistant.
      const ask = (path: string, token?: string | null) =>
        fetch(`${API_BASE}${path}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
          body: JSON.stringify({ question: userMsgText, role }),
        });
      const token = session.get();
      let r = token ? await ask('/api/ws/ask', token) : await ask('/api/assistant/ask');
      if (token && (r.status === 401 || r.status === 403)) r = await ask('/api/assistant/ask');
      const body = await r.json().catch(() => ({}));
      const res = {
        answer: r.ok ? [body.answer, ...(body.rows || []).slice(0, 6).map((x: (string | number)[]) => `• ${x.slice(0, 3).join(' · ')}`)].join('\n') : body.error || 'Something went wrong. Please try again.',
        grounded: Boolean(body.grounded),
        citations: body.citations || [],
      };

      const botMsg: Message = {
        id: `b_${Date.now()}`,
        sender: 'bot',
        text: res.answer,
        grounded: res.grounded,
        citations: res.citations
      };
      setMessages(prev => [...prev, botMsg]);
    } catch {
      setMessages(prev => [...prev, { id: `b_${Date.now()}`, sender: 'bot', text: 'Could not reach ChannelPro. Check your internet connection and try again; the server can take up to a minute to wake up.' }]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {/* Floating Trigger Button */}
      {!isOpen && (
        <button
          onClick={() => setIsOpen(true)}
          className="fixed bottom-[70px] right-3 md:bottom-6 md:right-6 z-50 flex items-center justify-center gap-2 w-10 h-10 sm:w-auto sm:h-auto sm:px-4 sm:py-2.5 bg-[#1C2624] text-white border border-emerald-500/40 rounded-full shadow-2xl hover:scale-105 transition-all mono text-xs"
          aria-label="Open the assistant"
        >
          <Bot size={16} className="text-emerald-400 shrink-0" />
          <span className="font-semibold tracking-wide hidden sm:inline">Assistant</span>
        </button>
      )}

      {/* Floating Responsive Chat Drawer */}
      {isOpen && (
        <div className="fixed bottom-[70px] right-3 left-3 md:left-auto md:right-6 md:bottom-6 z-50 w-auto md:w-96 h-[450px] md:h-[520px] max-h-[calc(100vh-85px)] bg-white border border-[#1C2624] rounded-lg shadow-2xl flex flex-col overflow-hidden">
          {/* Header */}
          <div className="p-3.5 bg-[var(--ink)] text-[var(--paper)] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bot size={18} className="text-emerald-400" />
              <div>
                <div className="display font-semibold text-xs text-white">ChannelPro Assistant</div>
                <div className="mono text-[10px] text-slate-400 uppercase">Answers from your documents</div>
              </div>
            </div>
            <button onClick={() => setIsOpen(false)} aria-label="Close assistant" className="text-slate-400 hover:text-white p-1">
              <X size={18} />
            </button>
          </div>

          {/* Messages Feed */}
          <div className="flex-1 p-3 overflow-y-auto space-y-3 bg-[var(--paper)]">
            {messages.map(m => (
              <div
                key={m.id}
                className={`flex flex-col max-w-[88%] text-xs rounded-sm p-3 ${
                  m.sender === 'user'
                    ? 'ml-auto bg-[var(--ink)] text-white'
                    : 'mr-auto bg-white border border-[var(--line)] text-[var(--ink)]'
                }`}
              >
                <div className="leading-relaxed whitespace-pre-line">{m.text}</div>
                {m.sender === 'bot' && m.citations && m.citations.length > 0 && (
                  <div className="mt-2 pt-2 border-t border-[var(--line)] flex items-center gap-1 mono text-[10px] text-[var(--slate)]">
                    <BookOpen size={12} />
                    <span>Cited: {m.citations[0].source}</span>
                  </div>
                )}
              </div>
            ))}
            {loading && (
              <div className="mr-auto bg-white border border-[var(--line)] p-2 rounded-sm text-xs mono text-slate-500 animate-pulse">
                Looking…
              </div>
            )}
          </div>

          {/* Input Footer */}
          <div className="p-2.5 bg-white border-t border-[var(--line)] flex items-center gap-2">
            <input
              type="text"
              placeholder="Ask a question…"
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleSend()}
              className="flex-1 px-3 py-1.5 text-xs border border-[var(--line)] rounded-sm focus:outline-none"
            />
            <button
              onClick={handleSend}
              aria-label="Send"
              disabled={loading}
              className="p-1.5 bg-[var(--ink)] text-white rounded-sm hover:bg-slate-800 disabled:opacity-50"
            >
              <Send size={14} />
            </button>
          </div>
        </div>
      )}
    </>
  );
};
