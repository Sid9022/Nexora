import React from 'react';
import { AppProvider } from './store';
import { TopStrip } from './components/TopStrip';
import { ConversationPane } from './components/ConversationPane';
import { ActivitySpine } from './components/ActivitySpine';
import { ConfirmationModal } from './components/ConfirmationModal';

function Shell() {
  return (
    <div
      className="flex flex-col h-full overflow-hidden"
      style={{ background: 'var(--nx-base)', color: 'var(--nx-text)' }}
    >
      {/* Top status strip */}
      <TopStrip />

      {/* Main content: conversation + activity spine */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        <ConversationPane />
        <ActivitySpine />
      </div>

      {/* Confirmation gate — rendered at top of z-stack */}
      <ConfirmationModal />
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <Shell />
    </AppProvider>
  );
}
