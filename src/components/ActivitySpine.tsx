import React, { useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Folder,
  AppWindow,
  MousePointer2,
  Globe,
  Search,
  Smartphone,
  MessageSquare,
  Code2,
  Cpu,
  Zap,
  CheckCircle2,
  AlertCircle,
  Clock,
  ShieldAlert,
  ArrowDown,
} from 'lucide-react';
import type { ActivityNode, ToolCategory } from '../../shared/types';
import { useApp } from '../store';

const CATEGORY_ICON: Record<ActivityNode['category'], React.ElementType> = {
  file: Folder,
  app: AppWindow,
  input: MousePointer2,
  browser: Globe,
  web: Search,
  phone: Smartphone,
  comms: MessageSquare,
  code_agent: Code2,
  system: Cpu,
  llm: Zap,
};

function statusColor(status: ActivityNode['status']): string {
  switch (status) {
    case 'running': return 'text-accent';
    case 'done': return 'text-muted';
    case 'error': return 'text-danger';
    case 'awaiting_confirmation': return 'text-danger';
    default: return 'text-muted';
  }
}

function StatusDot({ status }: { status: ActivityNode['status'] }) {
  if (status === 'running') {
    return (
      <motion.span
        className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-accent"
        animate={{ opacity: [0.5, 1, 0.5] }}
        transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
      />
    );
  }
  if (status === 'awaiting_confirmation') {
    return (
      <motion.span
        className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-danger"
        animate={{ opacity: [0.5, 1, 0.5] }}
        transition={{ duration: 0.9, repeat: Infinity, ease: 'easeInOut' }}
      />
    );
  }
  if (status === 'done') {
    return <CheckCircle2 className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 text-success" />;
  }
  if (status === 'error') {
    return <AlertCircle className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 text-danger" />;
  }
  return null;
}

function SpineNode({ node, isLast }: { node: ActivityNode; isLast: boolean }) {
  const Icon = CATEGORY_ICON[node.category] ?? Cpu;
  const isAwaitingConfirmation = node.status === 'awaiting_confirmation';
  const isDanger = node.status === 'error' || isAwaitingConfirmation;

  return (
    <motion.div
      layout
      initial={{ opacity: 0, x: 12 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 12 }}
      transition={{ duration: 0.18 }}
      className="flex gap-2.5 min-w-0"
    >
      {/* Spine line + icon */}
      <div className="flex flex-col items-center flex-shrink-0" style={{ width: 28 }}>
        <div
          className={[
            'relative flex items-center justify-center rounded-md h-7 w-7 border',
            isDanger
              ? 'bg-danger/10 border-danger/40 shadow-glowDanger'
              : node.status === 'running'
              ? 'bg-accent/10 border-accent/40 shadow-glowAccent'
              : 'bg-panel border-border',
          ].join(' ')}
        >
          <Icon
            className={['h-3.5 w-3.5', isDanger ? 'text-danger' : node.status === 'running' ? 'text-accent' : 'text-muted'].join(' ')}
          />
          <StatusDot status={node.status} />
        </div>
        {!isLast && <div className="flex-1 w-px bg-border mt-1" style={{ minHeight: 12 }} />}
      </div>

      {/* Content */}
      <div className="flex flex-col pb-4 min-w-0 flex-1">
        <span
          className={[
            'text-xs font-medium leading-tight truncate',
            isDanger ? 'text-danger' : node.status === 'running' ? 'text-text' : 'text-muted',
          ].join(' ')}
        >
          {node.label}
        </span>
        {node.detail && (
          <span className="font-mono text-micro text-muted truncate mt-0.5 block">
            {node.detail}
          </span>
        )}
        <span className="font-mono text-micro text-muted/50 mt-0.5 block">
          {new Date(node.createdAt).toLocaleTimeString('en-IN', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })}
        </span>
      </div>
    </motion.div>
  );
}

export function ActivitySpine() {
  const { state } = useApp();
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [state.activities.length]);

  return (
    <aside
      className="flex flex-col h-full border-l border-border bg-panel"
      style={{ width: 220, minWidth: 180 }}
      aria-label="Activity Spine"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2.5 border-b border-border flex-shrink-0">
        <span className="font-mono text-micro uppercase tracking-widest text-muted">Activity</span>
        <span className="font-mono text-micro text-muted/50">{state.activities.length}</span>
      </div>

      {/* Nodes */}
      <div className="flex-1 overflow-y-auto px-3 pt-3 pb-2 overscroll-contain">
        {state.activities.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-32 gap-2 text-muted/40">
            <Clock className="h-5 w-5" />
            <span className="font-mono text-micro text-center">No activity yet</span>
          </div>
        ) : (
          <AnimatePresence initial={false}>
            {state.activities.map((node, i) => (
              <SpineNode
                key={node.id}
                node={node}
                isLast={i === state.activities.length - 1}
              />
            ))}
          </AnimatePresence>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Scroll-to-bottom hint when overflowing */}
      <div className="flex-shrink-0 px-3 pb-2">
        <ArrowDown className="h-3 w-3 text-muted/30 mx-auto" />
      </div>
    </aside>
  );
}
