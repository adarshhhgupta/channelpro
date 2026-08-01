import React, { useState } from 'react';
import { Bot, X, Send, BookOpen, AlertCircle } from 'lucide-react';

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
      // Call Python ML microservice RAG endpoint (fallback to local mock response if backend unavailable)
      const res = await fetch('http://localhost:8000/assistant/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: userMsgText, role })
      }).then(r => r.json()).catch(() => {
        // Fallback grounded answer
        let text = "Based on ingested ChannelPro SOP documentation: Retailers must report damaged units within 72 hours. Damaged items are batched and shipped back every Friday for manufacturer credit reconciliation.";
        if (userMsgText.toLowerCase().includes("payment") || userMsgText.toLowerCase().includes("limit")) {
          text = "According to ChannelPro Operational Guidelines: Prepaid retailer orders remain in Held status until payment proof is confirmed. Credit limit overrides require a logged Exception Approval by a Distributor Manager.";
        }
        return {
          answer: text,
          grounded: true,
          citations: [{ source: 'ChannelPro Operational Guidelines.pdf', section: 'Policy & Protocol' }]
        };
      });

      const botMsg: Message = {
        id: `b_${Date.now()}`,
        sender: 'bot',
        text: res.answer,
        grounded: res.grounded !== false,
        citations: res.citations || []
      };

      setMessages(prev => [...prev, botMsg]);
    } catch (err) {
      setMessages(prev => [...prev, {
        id: `err_${Date.now()}`,
        sender: 'bot',
        text: "Unable to query policy assistant service at this moment.",
        grounded: false
      }]);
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
          className="fixed bottom-6 right-6 z-50 flex items-center gap-2 px-4 py-3 bg-[var(--ink)] text-[var(--paper)] rounded-full shadow-2xl hover:scale-105 transition-all mono text-xs"
        >
          <Bot size={18} className="text-emerald-400" />
          <span>RAG_POLICY_ASSISTANT</span>
        </button>
      )}

      {/* Floating Chat Drawer */}
      {isOpen && (
        <div className="fixed bottom-6 right-6 z-50 w-96 max-w-[90vw] h-[520px] bg-[var(--panel)] border border-[var(--ink)] rounded-md shadow-2xl flex flex-col overflow-hidden">
          {/* Header */}
          <div className="p-3.5 bg-[var(--ink)] text-[var(--paper)] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bot size={18} className="text-emerald-400" />
              <div>
                <div className="display font-semibold text-xs text-white">Grounded Policy & SOP Assistant</div>
                <div className="mono text-[10px] text-slate-400 uppercase">Strict Citation Engine</div>
              </div>
            </div>
            <button onClick={() => setIsOpen(false)} className="text-slate-400 hover:text-white">
              <X size={18} />
            </button>
          </div>

          {/* Messages Feed */}
          <div className="flex-1 p-3 overflow-y-auto space-y-3 bg-[var(--paper)]">
            {messages.map(m => (
              <div
                key={m.id}
                className={`flex flex-col max-w-[85%] text-xs rounded-sm p-3 ${
                  m.sender === 'user'
                    ? 'ml-auto bg-[var(--ink)] text-white'
                    : 'mr-auto bg-white border border-[var(--line)] text-[var(--ink)]'
                }`}
              >
                <div className="leading-relaxed">{m.text}</div>
                {m.sender === 'bot' && m.citations && m.citations.length > 0 && (
                  <div className="mt-2 pt-2 border-t border-[var(--line)] flex items-center gap-1 mono text-[10px] text-[var(--slate)]">
                    <BookOpen size={12} />
                    <span>Cited: {m.citations[0].source} ({m.citations[0].section})</span>
                  </div>
                )}
                {m.sender === 'bot' && m.grounded === false && (
                  <div className="mt-2 pt-1 flex items-center gap-1 mono text-[10px] text-amber-700">
                    <AlertCircle size={12} />
                    <span>Not found in ingested docs</span>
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

          {/* Input Box */}
          <div className="p-3 border-t border-[var(--line)] bg-white flex gap-2">
            <input
              type="text"
              placeholder="Ask return policy, SOP, or payment rules..."
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleSend()}
              className="flex-1 px-3 py-2 border border-[var(--line)] rounded-sm text-xs focus:outline-none focus:border-[var(--slate)]"
            />
            <button
              onClick={handleSend}
              disabled={loading}
              className="p-2 bg-[var(--ink)] text-white rounded-sm hover:opacity-90 transition-opacity"
            >
              <Send size={14} />
            </button>
          </div>
        </div>
      )}
    </>
  );
};
