import React, { useState } from 'react';
import { Bot, X, Send, BookOpen } from 'lucide-react';
import { session } from '../workspace/api';

const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/+$/, '');
const ML_BASE = (import.meta.env.VITE_ML_SERVICE_URL || 'http://localhost:8000').replace(/\/+$/, '');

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
      text: `Hello! I am your grounded Policy & Product Assistant for ${role}. Ask me about return policies, storage temperature SOPs, or payment-gate rules.`,
      grounded: true,
      citations: [{ source: 'Distributor Policy Manual 2026', section: 'Overview' }]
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
      // Workspace owners go through the backend, which authenticates them and lets the assistant read
      // their own live data (stock, dues, staff). Everyone else gets the policy-only assistant.
      const wsToken = session.get();
      const url = wsToken ? `${API_BASE}/api/ws/assistant/ask` : `${ML_BASE}/assistant/ask`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(wsToken ? { Authorization: `Bearer ${wsToken}` } : {}) },
        body: JSON.stringify({ question: userMsgText, role })
      }).then(r => {
        if (!r.ok) throw new Error(`Assistant error ${r.status}`);
        return r.json();
      }).catch(() => ({
        answer: 'The assistant service is unreachable right now. Please try again shortly.',
        grounded: false,
        citations: []
      }));

      const botMsg: Message = {
        id: `b_${Date.now()}`,
        sender: 'bot',
        text: res.answer,
        grounded: res.grounded,
        citations: res.citations
      };
      setMessages(prev => [...prev, botMsg]);
    } catch {
      // Ignore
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
          className="fixed bottom-[70px] right-3 md:bottom-6 md:right-6 z-50 flex items-center gap-2 px-3 py-2 sm:px-4 sm:py-2.5 bg-[#1C2624] text-white border border-emerald-500/40 rounded-full shadow-2xl hover:scale-105 transition-all mono text-[11px] sm:text-xs"
        >
          <Bot size={16} className="text-emerald-400 shrink-0" />
          <span className="font-semibold tracking-wide">RAG_ASSISTANT</span>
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
                <div className="display font-semibold text-xs text-white">Grounded Policy & SOP Assistant</div>
                <div className="mono text-[10px] text-slate-400 uppercase">Strict Citation Engine</div>
              </div>
            </div>
            <button onClick={() => setIsOpen(false)} className="text-slate-400 hover:text-white p-1">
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
                <div className="leading-relaxed">{m.text}</div>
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
                Searching vector docs...
              </div>
            )}
          </div>

          {/* Input Footer */}
          <div className="p-2.5 bg-white border-t border-[var(--line)] flex items-center gap-2">
            <input
              type="text"
              placeholder="Ask RAG assistant..."
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleSend()}
              className="flex-1 px-3 py-1.5 text-xs border border-[var(--line)] rounded-sm focus:outline-none"
            />
            <button
              onClick={handleSend}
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
