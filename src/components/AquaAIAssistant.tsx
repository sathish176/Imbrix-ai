import { Bot, Mic, MicOff, Send, Sparkles, User } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';

interface ChatMessage {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  created_at?: string;
}

const SUGGESTED_QUESTIONS = [
  'How many days of water reserve do we have at current daily consumption?',
  'Should I pre-drain Primary Cistern Alpha before the +6h rainfall band?',
  'Explain our latest pH, turbidity, and TDS water quality readings.',
  'How much rainwater can our rooftop harvest during a 25 mm storm?',
];

export const AquaAIAssistant: React.FC = () => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    api
      .get<{ messages: ChatMessage[] }>('/api/aquaai/history')
      .then((res) => setMessages(res.messages))
      .catch(() => {});
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const sendMessage = async (textToSend?: string) => {
    const content = (textToSend ?? input).trim();
    if (!content || loading) return;

    setError(null);
    if (!textToSend) setInput('');

    const optimisticUser: ChatMessage = {
      id: Date.now(),
      role: 'user',
      content,
    };
    setMessages((prev) => [...prev, optimisticUser]);
    setLoading(true);

    try {
      const res = await api.post<{ reply: string }>('/api/aquaai/chat', { message: content });
      setMessages((prev) => [
        ...prev,
        {
          id: Date.now() + 1,
          role: 'assistant',
          content: res.reply,
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AquaAI could not respond.');
    } finally {
      setLoading(false);
    }
  };

  const handleVoiceInput = () => {
    const SpeechRecognition =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setError('Voice input is not supported in this browser.');
      return;
    }

    const recognition = new SpeechRecognition() as {
      lang: string;
      interimResults: boolean;
      onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onerror: () => void;
      onend: () => void;
      start: () => void;
    };
    recognition.lang = 'en-US';
    recognition.interimResults = false;
    setListening(true);
    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript;
      if (transcript) {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    recognition.onerror = () => setListening(false);
    recognition.onend = () => setListening(false);
    recognition.start();
  };

  return (
    <div className="mx-auto flex h-[calc(100vh-8.5rem)] min-h-[540px] max-w-5xl flex-col rounded-2xl border border-cyan-400/20 bg-[#0D223B]/80">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-6 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-400/30 bg-[#123A58] text-[#00D9FF]">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-display text-lg font-bold text-white">AquaAI Engineering Assistant</h2>
            <p className="text-xs text-slate-400">
              Context-grounded with your live building telemetry, rooftop catchment, and rainfall forecasts
            </p>
          </div>
        </div>
      </div>

      {/* Suggested Prompts */}
      <div className="flex flex-wrap gap-2 border-b border-white/10 bg-[#071426]/60 px-6 py-3">
        {SUGGESTED_QUESTIONS.map((q) => (
          <button
            key={q}
            onClick={() => sendMessage(q)}
            disabled={loading}
            className="rounded-lg border border-cyan-400/20 bg-[#0D223B] px-3 py-1.5 text-left text-xs text-cyan-200 transition-colors hover:border-[#00D9FF]/50 hover:text-white"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Message Stream */}
      <div className="flex-1 space-y-4 overflow-y-auto p-6">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex items-start gap-3 ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            {m.role === 'assistant' && (
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-cyan-400/30 bg-[#123A58] text-[#00D9FF]">
                <Bot className="h-4 w-4" />
              </div>
            )}

            <div
              className={`max-w-2xl rounded-xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                m.role === 'user'
                  ? 'bg-[#123A58] text-white border border-cyan-400/30'
                  : 'bg-[#071426]/90 text-slate-200 border border-white/10'
              }`}
            >
              {m.content}
            </div>

            {m.role === 'user' && (
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-[#071426] text-slate-300">
                <User className="h-4 w-4" />
              </div>
            )}
          </div>
        ))}

        {loading && (
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-cyan-400/30 bg-[#123A58] text-[#00D9FF]">
              <Bot className="h-4 w-4" />
            </div>
            <div className="rounded-xl border border-white/10 bg-[#071426]/90 px-4 py-3 text-xs text-cyan-300">
              Analyzing building telemetry and rainfall models...
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-[#FF4D5A]/40 bg-[#FF4D5A]/10 px-4 py-3 text-xs text-[#FF8C94]">
            {error}
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Input Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage();
        }}
        className="flex items-center gap-2.5 border-t border-white/10 bg-[#071426]/90 px-6 py-4"
      >
        <button
          type="button"
          onClick={handleVoiceInput}
          title="Voice input"
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border transition-colors ${
            listening
              ? 'border-[#00D69A] bg-[#00D69A]/20 text-[#00D69A]'
              : 'border-cyan-400/20 bg-[#0D223B] text-slate-300 hover:text-white'
          }`}
        >
          {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        </button>

        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask AquaAI about cistern reserves, pump optimization, leaks, or rainwater calculations..."
          className="h-10 flex-1 rounded-lg border border-cyan-400/20 bg-[#0D223B] px-4 text-sm text-white placeholder-slate-500 focus:border-[#00D9FF] focus:outline-none"
        />

        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-gradient-to-r from-[#00D9FF] to-[#00D69A] px-5 text-xs font-semibold text-[#071426] hover:opacity-90 disabled:opacity-50"
        >
          <Send className="h-3.5 w-3.5" />
          Send
        </button>
      </form>
    </div>
  );
};
