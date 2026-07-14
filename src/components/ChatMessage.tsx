import React from 'react';
import { motion } from 'framer-motion';
import { User, Bot } from 'lucide-react';
import type { ChatMessage as ChatMessageType } from '../../shared/types';

interface Props {
  message: ChatMessageType;
  streaming?: boolean;
}

function timestamp(ms: number): string {
  return new Date(ms).toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function ChatMessageRow({ message, streaming }: Props) {
  const isUser = message.role === 'user';
  const isTool = message.role === 'tool';

  if (isTool) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.15 }}
        className="flex items-start gap-2 py-1.5 px-2"
      >
        <pre className="font-mono text-micro text-muted/60 bg-panelAlt border border-border rounded px-2.5 py-1.5 overflow-x-auto max-w-full whitespace-pre-wrap break-all">
          {message.content}
        </pre>
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
      className={['flex items-start gap-3 py-3 px-3', isUser ? 'flex-row-reverse' : ''].join(' ')}
    >
      {/* Avatar */}
      <div
        className={[
          'flex items-center justify-center rounded-md h-7 w-7 flex-shrink-0 border',
          isUser ? 'bg-accent/10 border-accent/30' : 'bg-panel border-border',
        ].join(' ')}
      >
        {isUser ? (
          <User className="h-3.5 w-3.5 text-accent" />
        ) : (
          <Bot className="h-3.5 w-3.5 text-muted" />
        )}
      </div>

      {/* Bubble */}
      <div className={['flex flex-col gap-1 max-w-[78%]', isUser ? 'items-end' : 'items-start'].join(' ')}>
        <div
          className={[
            'rounded-lg px-3 py-2 text-sm leading-relaxed',
            isUser
              ? 'bg-accent/10 border border-accent/25 text-text'
              : 'bg-panel border border-border text-text',
          ].join(' ')}
        >
          {message.content}
          {streaming && (
            <span className="inline-block w-0.5 h-3.5 bg-accent ml-0.5 align-middle animate-pulse" />
          )}
        </div>
        <span className="font-mono text-micro text-muted/40 px-1">
          {timestamp(message.createdAt)}
        </span>
      </div>
    </motion.div>
  );
}
