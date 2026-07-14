import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { motion, AnimatePresence } from 'framer-motion';
import { ShieldAlert, X, Check } from 'lucide-react';
import type { PendingConfirmation } from '../../shared/types';
import { useApp } from '../store';

function ConfirmDialog({
  req,
  onResolve,
}: {
  req: PendingConfirmation;
  onResolve: (approve: boolean) => void;
}) {
  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) onResolve(false); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/60 z-40" />
        <Dialog.Content
          className="fixed z-50 left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-full max-w-md rounded-lg border border-danger/50 bg-panel shadow-glowDanger p-5 focus:outline-none"
          aria-describedby="confirm-desc"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.15 }}
          >
            {/* Header */}
            <div className="flex items-start gap-3 mb-4">
              <div className="flex items-center justify-center h-8 w-8 rounded-md bg-danger/15 flex-shrink-0">
                <ShieldAlert className="h-4 w-4 text-danger" />
              </div>
              <div>
                <Dialog.Title className="text-sm font-semibold text-text leading-tight">
                  Confirmation required
                </Dialog.Title>
                <p className="text-micro font-mono text-muted mt-0.5">{req.toolName}</p>
              </div>
              <Dialog.Close asChild>
                <button
                  className="ml-auto text-muted hover:text-text transition-colors rounded p-0.5"
                  aria-label="Dismiss"
                >
                  <X className="h-4 w-4" />
                </button>
              </Dialog.Close>
            </div>

            {/* Summary */}
            <p id="confirm-desc" className="text-sm text-text leading-relaxed mb-4">
              {req.humanSummary}
            </p>

            {/* Args preview */}
            {Object.keys(req.args).length > 0 && (
              <pre className="font-mono text-micro bg-panelAlt border border-border rounded p-3 overflow-x-auto mb-4 text-muted">
                {JSON.stringify(req.args, null, 2)}
              </pre>
            )}

            {/* Buttons */}
            <div className="flex gap-2 justify-end">
              <button
                onClick={() => onResolve(false)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded border border-border text-muted hover:text-text hover:bg-panelAlt transition-all text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent"
              >
                <X className="h-3.5 w-3.5" />
                Deny
              </button>
              <button
                onClick={() => onResolve(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded border border-danger bg-danger/10 text-danger hover:bg-danger/20 transition-all text-sm font-medium focus-visible:outline-2 focus-visible:outline-danger"
                autoFocus
              >
                <Check className="h-3.5 w-3.5" />
                Approve
              </button>
            </div>
          </motion.div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function ConfirmationModal() {
  const { state, resolveConfirmation } = useApp();
  const pending = state.confirmations;

  // Only show one at a time — the first in queue
  const current = pending[0] ?? null;

  return (
    <AnimatePresence>
      {current && (
        <ConfirmDialog
          key={current.id}
          req={current}
          onResolve={(approve) => resolveConfirmation(current.id, approve)}
        />
      )}
    </AnimatePresence>
  );
}
