import React, { useState } from 'react';
import {
  Mic,
  MicOff,
  Wifi,
  WifiOff,
  Smartphone,
  Globe,
  Radio,
  ChevronUp,
  ChevronDown,
  Zap,
  AlertTriangle,
} from 'lucide-react';
import { useApp } from '../store';

function Pip({
  color,
  label,
  icon: Icon,
  title,
}: {
  color: string;
  label: string;
  icon: React.ElementType;
  title?: string;
}) {
  return (
    <div
      className="flex items-center gap-1.5 px-2 py-1 rounded border border-border bg-panelAlt"
      title={title}
    >
      <Icon className={['h-3 w-3 flex-shrink-0', color].join(' ')} />
      <span className="font-mono text-micro text-muted truncate max-w-[80px]">{label}</span>
    </div>
  );
}

const MIC_STATE_LABEL: Record<string, string> = {
  idle: 'Idle',
  listening: 'Listening',
  thinking: 'Processing',
  responding: 'Responding',
};

const PROVIDER_LABEL: Record<string, string> = {
  gemini: 'Gemini Flash',
  minimax: 'MiniMax M3',
  openrouter: 'OpenRouter',
};

export function TopStrip() {
  const { state, killSwitch } = useApp();
  const { status } = state;
  const [collapsed, setCollapsed] = useState(false);

  if (collapsed) {
    return (
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-border bg-panel flex-shrink-0">
        <span className="font-mono text-micro text-muted/50 uppercase tracking-widest">Nexora</span>
        <button
          onClick={() => setCollapsed(false)}
          className="text-muted hover:text-text transition-colors p-0.5 rounded"
          aria-label="Expand status bar"
        >
          <ChevronDown className="h-3 w-3" />
        </button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2 px-3 py-2 border-b border-border bg-panel flex-shrink-0 flex-wrap">
      {/* LLM Provider */}
      <Pip
        icon={Zap}
        color={status.llmProvider === 'gemini' ? 'text-accent' : 'text-muted'}
        label={PROVIDER_LABEL[status.llmProvider] ?? status.llmProvider}
        title={status.llmFallbackReason ? `Fallback: ${status.llmFallbackReason}` : undefined}
      />

      {/* Fallback warning */}
      {status.llmFallbackReason && (
        <Pip icon={AlertTriangle} color="text-danger" label="Fallback active" title={status.llmFallbackReason} />
      )}

      {/* Mic state */}
      <Pip
        icon={status.micState === 'idle' ? MicOff : Mic}
        color={
          status.micState === 'listening'
            ? 'text-accent'
            : status.micState === 'thinking' || status.micState === 'responding'
            ? 'text-success'
            : 'text-muted/40'
        }
        label={MIC_STATE_LABEL[status.micState] ?? status.micState}
      />

      {/* Wake word */}
      <Pip
        icon={Radio}
        color={status.wakeWordArmed ? 'text-success' : 'text-muted/40'}
        label={status.wakeWordArmed ? 'Wake armed' : 'Wake off'}
      />

      {/* Online */}
      <Pip
        icon={status.online ? Wifi : WifiOff}
        color={status.online ? 'text-success' : 'text-danger'}
        label={status.online ? 'Online' : 'Offline'}
      />

      {/* Phone bridge */}
      <Pip
        icon={Smartphone}
        color={
          status.phoneBridge === 'connected'
            ? 'text-success'
            : status.phoneBridge === 'connecting'
            ? 'text-accent'
            : 'text-muted/40'
        }
        label={status.phoneBridge === 'connected' ? 'Phone on' : status.phoneBridge === 'connecting' ? 'Connecting…' : 'No phone'}
      />

      {/* Browser windows */}
      {status.browserWindowsOpen > 0 && (
        <Pip
          icon={Globe}
          color="text-accent"
          label={`${status.browserWindowsOpen} browser${status.browserWindowsOpen > 1 ? 's' : ''}`}
        />
      )}

      <div className="flex-1" />

      {/* Kill switch */}
      <button
        onClick={killSwitch}
        className="flex items-center gap-1.5 px-2 py-1 rounded border border-border text-danger hover:bg-danger/10 hover:border-danger/50 transition-all font-mono text-micro"
        title="Kill switch — halt all automation (Ctrl+Alt+Esc)"
        aria-label="Kill switch"
      >
        <span>⏹</span>
        <span>Kill</span>
      </button>

      {/* Collapse */}
      <button
        onClick={() => setCollapsed(true)}
        className="text-muted/40 hover:text-muted transition-colors p-0.5 rounded"
        aria-label="Collapse status bar"
      >
        <ChevronUp className="h-3 w-3" />
      </button>
    </div>
  );
}
