import React, { useRef, useEffect, useState, KeyboardEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Send, Mic, MicOff, Square, Settings as SettingsIcon } from 'lucide-react';
import { useApp } from '../store';
import { ChatMessageRow } from './ChatMessage';
import { AssistantOrb } from './AssistantOrb';
import { VoiceWaveform } from './VoiceWaveform';
import { SettingsPanel } from './SettingsPanel';

const nx = (window as any).nexora;

export function ConversationPane() {
  const { state, sendMessage, killSwitch } = useApp();
  const { messages, streamingContent, isRunning, status } = state;

  const [input, setInput] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Auto-scroll to bottom on new messages
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, streamingContent]);

  // Auto-resize textarea
  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = Math.min(ta.scrollHeight, 160) + 'px';
  }, [input]);

  async function handleSend() {
    const text = input.trim();
    if (!text || isRunning) return;
    setInput('');
    await sendMessage(text);
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  async function toggleMic() {
    if (isListening) {
      nx.stopListening();
      setIsListening(false);
    } else {
      setIsListening(true);
      try {
        const result = await nx.startListening();
        if (result?.transcript) {
          await sendMessage(result.transcript);
        }
      } finally {
        setIsListening(false);
      }
    }
  }

  const micState = isListening ? 'listening' : status.micState;
  const showOrb = micState !== 'idle' || isRunning;

  return (
    <main className="flex flex-col flex-1 min-w-0 min-h-0 relative">
      {/* Toolbar */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-border flex-shrink-0">
        <div className="flex items-center gap-2">
          <AssistantOrb micState={micState} size={32} />
          <div>
            <p className="text-xs font-semibold text-text leading-tight">Nexora</p>
            <p className="font-mono text-micro text-muted">
              {isRunning
                ? micState === 'thinking'
                  ? 'Processing…'
                  : micState === 'responding'
                  ? 'Responding…'
                  : 'Running…'
                : isListening
                ? 'Listening…'
                : 'Ready'}
            </p>
          </div>
        </div>
        <button
          onClick={() => setSettingsOpen(true)}
          className="text-muted hover:text-text transition-colors p-1.5 rounded"
          aria-label="Open settings"
        >
          <SettingsIcon className="h-4 w-4" />
        </button>
      </div>

      {/* Message list */}
      <div className="flex-1 overflow-y-auto overscroll-contain py-2">
        {messages.length === 0 && !streamingContent && (
          <div className="flex flex-col items-center justify-center h-full gap-4 text-muted/40 select-none">
            <AssistantOrb micState="idle" size={64} />
            <div className="text-center">
              <p className="text-sm font-medium text-muted">Nexora is ready</p>
              <p className="font-mono text-micro mt-1">Type a command or hold mic to speak</p>
            </div>
          </div>
        )}

        <AnimatePresence initial={false}>
          {messages.map((msg) => (
            <ChatMessageRow key={msg.id} message={msg} />
          ))}
        </AnimatePresence>

        {/* Streaming in-progress */}
        {streamingContent && (
          <ChatMessageRow
            message={{
              id: 'streaming',
              role: 'assistant',
              content: streamingContent,
              createdAt: Date.now(),
            }}
            streaming
          />
        )}

        <div ref={bottomRef} />
      </div>

      {/* Listening waveform overlay */}
      <AnimatePresence>
        {isListening && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            className="flex items-center gap-3 px-4 py-2 bg-panelAlt border-t border-border"
          >
            <span className="font-mono text-micro text-accent">Listening…</span>
            <VoiceWaveform active={isListening} />
            <button
              onClick={toggleMic}
              className="ml-auto text-muted hover:text-danger transition-colors"
              aria-label="Stop listening"
            >
              <MicOff className="h-4 w-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Input bar */}
      <div className="flex items-end gap-2 px-3 py-3 border-t border-border flex-shrink-0">
        {/* Mic button */}
        <button
          onClick={toggleMic}
          disabled={isRunning && !isListening}
          className={[
            'flex items-center justify-center h-9 w-9 rounded-md border transition-all flex-shrink-0',
            isListening
              ? 'bg-accent/20 border-accent text-accent'
              : 'border-border text-muted hover:text-text hover:bg-panelAlt',
          ].join(' ')}
          aria-label={isListening ? 'Stop listening' : 'Start voice input'}
        >
          {isListening ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
        </button>

        {/* Text input */}
        <div className="relative flex-1">
          <textarea
            ref={textareaRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Type a command… (Shift+Enter for newline)"
            rows={1}
            className="w-full resize-none bg-panelAlt border border-border rounded-md px-3 py-2 text-sm text-text placeholder:text-muted/40 focus:outline-none focus:border-accent transition-colors leading-relaxed pr-2"
            style={{ minHeight: 36 }}
            aria-label="Command input"
          />
        </div>

        {/* Send / Kill */}
        {isRunning ? (
          <button
            onClick={killSwitch}
            className="flex items-center justify-center h-9 w-9 rounded-md border border-danger/40 bg-danger/10 text-danger hover:bg-danger/20 transition-all flex-shrink-0"
            aria-label="Kill / stop current run"
          >
            <Square className="h-4 w-4" />
          </button>
        ) : (
          <button
            onClick={handleSend}
            disabled={!input.trim()}
            className="flex items-center justify-center h-9 w-9 rounded-md border border-accent/40 bg-accent/10 text-accent hover:bg-accent/20 disabled:opacity-30 disabled:cursor-not-allowed transition-all flex-shrink-0"
            aria-label="Send message"
          >
            <Send className="h-4 w-4" />
          </button>
        )}
      </div>

      <SettingsPanel open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </main>
  );
}
