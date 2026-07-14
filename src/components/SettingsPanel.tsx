import React, { useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import * as Tabs from '@radix-ui/react-tabs';
import * as Switch from '@radix-ui/react-switch';
import { X, Settings, Eye, EyeOff } from 'lucide-react';
import { useApp } from '../store';
import type { Settings as SettingsType } from '../../shared/types';

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-xs font-medium text-muted uppercase tracking-wide">{label}</label>
      {children}
      {hint && <p className="text-micro font-mono text-muted/50">{hint}</p>}
    </div>
  );
}

function ApiKeyInput({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <input
        type={visible ? 'text' : 'password'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder ?? 'sk-...'}
        className="w-full font-mono text-xs bg-panelAlt border border-border rounded px-2.5 py-1.5 text-text pr-8 focus:outline-none focus:border-accent placeholder:text-muted/40 transition-colors"
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        className="absolute right-2 top-1/2 -translate-y-1/2 text-muted hover:text-text transition-colors"
        aria-label={visible ? 'Hide key' : 'Show key'}
      >
        {visible ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
      </button>
    </div>
  );
}

function TextInput({
  value,
  onChange,
  placeholder,
  mono = false,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  mono?: boolean;
}) {
  return (
    <input
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className={[
        'w-full text-xs bg-panelAlt border border-border rounded px-2.5 py-1.5 text-text focus:outline-none focus:border-accent placeholder:text-muted/40 transition-colors',
        mono ? 'font-mono' : 'font-sans',
      ].join(' ')}
    />
  );
}

const TOOL_GROUPS: Array<{ label: string; tools: string[] }> = [
  { label: 'File Operations', tools: ['file_ops'] },
  { label: 'App Control', tools: ['app_control'] },
  { label: 'Input Control (nut.js)', tools: ['input_control'] },
  { label: 'Browser Control', tools: ['browser_control'] },
  { label: 'Web Research', tools: ['web_research'] },
  { label: 'Phone Bridge (ADB)', tools: ['phone_bridge'] },
  { label: 'Comms (Cliq / FreJun / Zoho)', tools: ['comms_integrations'] },
  { label: 'Code Agent (Antigravity)', tools: ['code_agent_control'] },
  { label: 'System Ops', tools: ['system_ops'] },
];

export function SettingsPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { state, updateSettings } = useApp();
  const s = state.settings;

  if (!s) return null;

  function patch(partial: Partial<SettingsType>) {
    updateSettings(partial);
  }

  const tabTrigger = (value: string, label: string) => (
    <Tabs.Trigger
      value={value}
      className="px-3 py-1.5 text-xs font-medium text-muted rounded data-[state=active]:bg-panelAlt data-[state=active]:text-text transition-colors hover:text-text focus-visible:outline-2 focus-visible:outline-accent"
    >
      {label}
    </Tabs.Trigger>
  );

  return (
    <Dialog.Root open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/50 z-40" />
        <Dialog.Content className="fixed z-50 left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-full max-w-2xl rounded-lg border border-border bg-panel shadow-xl focus:outline-none flex flex-col max-h-[85vh]">
          {/* Header */}
          <div className="flex items-center gap-2.5 px-5 py-4 border-b border-border flex-shrink-0">
            <Settings className="h-4 w-4 text-accent" />
            <Dialog.Title className="text-sm font-semibold text-text">Settings</Dialog.Title>
            <Dialog.Close asChild>
              <button className="ml-auto text-muted hover:text-text transition-colors rounded p-0.5" aria-label="Close settings">
                <X className="h-4 w-4" />
              </button>
            </Dialog.Close>
          </div>

          {/* Tabs */}
          <Tabs.Root defaultValue="keys" className="flex flex-col flex-1 min-h-0">
            <Tabs.List className="flex gap-1 px-5 pt-3 pb-2 border-b border-border flex-shrink-0" aria-label="Settings sections">
              {tabTrigger('keys', 'API Keys')}
              {tabTrigger('tools', 'Tools')}
              {tabTrigger('voice', 'Voice')}
              {tabTrigger('browser', 'Browser')}
              {tabTrigger('system', 'System')}
            </Tabs.List>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* API Keys */}
              <Tabs.Content value="keys" className="space-y-4 focus:outline-none">
                <Field label="Gemini API Key" hint="Used as primary LLM. Free tier: 15 RPM / 1M TPD.">
                  <ApiKeyInput
                    value={s.geminiApiKey}
                    onChange={(v) => patch({ geminiApiKey: v })}
                    placeholder="AIza..."
                  />
                </Field>
                <Field label="MiniMax API Key" hint="Fallback 1 — tool calling supported.">
                  <ApiKeyInput
                    value={s.minimaxApiKey}
                    onChange={(v) => patch({ minimaxApiKey: v })}
                    placeholder="eyJ..."
                  />
                </Field>
                <Field label="MiniMax Group ID" hint="Required alongside MiniMax API key.">
                  <TextInput
                    value={s.minimaxGroupId}
                    onChange={(v) => patch({ minimaxGroupId: v })}
                    placeholder="1234567890"
                    mono
                  />
                </Field>
                <Field label="OpenRouter API Key" hint="Fallback 2 — free-tier models with tool calling.">
                  <ApiKeyInput
                    value={s.openrouterApiKey}
                    onChange={(v) => patch({ openrouterApiKey: v })}
                    placeholder="sk-or-..."
                  />
                </Field>
              </Tabs.Content>

              {/* Tools */}
              <Tabs.Content value="tools" className="space-y-3 focus:outline-none">
                <p className="text-micro font-mono text-muted">
                  Disabled tools are never exposed to the LLM — it cannot call them even if asked.
                </p>
                {TOOL_GROUPS.map(({ label, tools }) =>
                  tools.map((toolKey) => {
                    const enabled = s.enabledTools[toolKey] ?? false;
                    return (
                      <div key={toolKey} className="flex items-center justify-between py-2 border-b border-border last:border-0">
                        <div>
                          <p className="text-sm text-text">{label}</p>
                          <p className="font-mono text-micro text-muted">{toolKey}</p>
                        </div>
                        <Switch.Root
                          checked={enabled}
                          onCheckedChange={(checked) =>
                            patch({ enabledTools: { ...s.enabledTools, [toolKey]: checked } })
                          }
                          className="w-9 h-5 rounded-full bg-border data-[state=checked]:bg-accent transition-colors relative"
                          aria-label={`Enable ${label}`}
                        >
                          <Switch.Thumb className="block h-4 w-4 rounded-full bg-base shadow translate-x-0.5 data-[state=checked]:translate-x-4 transition-transform" />
                        </Switch.Root>
                      </div>
                    );
                  })
                )}
              </Tabs.Content>

              {/* Voice */}
              <Tabs.Content value="voice" className="space-y-4 focus:outline-none">
                <div className="flex items-center justify-between py-2 border-b border-border">
                  <div>
                    <p className="text-sm text-text">Wake word detection</p>
                    <p className="font-mono text-micro text-muted">Runs openWakeWord locally (offline)</p>
                  </div>
                  <Switch.Root
                    checked={s.wakeWordEnabled}
                    onCheckedChange={(checked) => patch({ wakeWordEnabled: checked })}
                    className="w-9 h-5 rounded-full bg-border data-[state=checked]:bg-accent transition-colors relative"
                    aria-label="Toggle wake word"
                  >
                    <Switch.Thumb className="block h-4 w-4 rounded-full bg-base shadow translate-x-0.5 data-[state=checked]:translate-x-4 transition-transform" />
                  </Switch.Root>
                </div>
                <Field label="Wake word label" hint='Name configured in openWakeWord, e.g. "hey_nexora"'>
                  <TextInput
                    value={s.wakeWordLabel}
                    onChange={(v) => patch({ wakeWordLabel: v })}
                    placeholder="hey_nexora"
                    mono
                  />
                </Field>
              </Tabs.Content>

              {/* Browser */}
              <Tabs.Content value="browser" className="space-y-4 focus:outline-none">
                <Field
                  label="Chrome user data dir"
                  hint="Point to your real Chrome profile so Cliq/Zoho/FreJun tabs open already logged in."
                >
                  <TextInput
                    value={s.chromeUserDataDir}
                    onChange={(v) => patch({ chromeUserDataDir: v })}
                    placeholder="C:\Users\YourName\AppData\Local\Google\Chrome\User Data"
                    mono
                  />
                </Field>
                <Field label="Chrome executable" hint="Leave blank to use Playwright's bundled Chromium.">
                  <TextInput
                    value={s.chromeExecutable}
                    onChange={(v) => patch({ chromeExecutable: v })}
                    placeholder="C:\Program Files\Google\Chrome\Application\chrome.exe"
                    mono
                  />
                </Field>
                <Field label="FreJun dial URL" hint="URL of your FreJun web app.">
                  <TextInput
                    value={s.frejunDialUrl}
                    onChange={(v) => patch({ frejunDialUrl: v })}
                    placeholder="https://app.frejun.com"
                    mono
                  />
                </Field>
                <Field label="Cliq URL">
                  <TextInput
                    value={s.cliqUrl}
                    onChange={(v) => patch({ cliqUrl: v })}
                    placeholder="https://cliq.zoho.in"
                    mono
                  />
                </Field>
                <Field label="Zoho Mail URL">
                  <TextInput
                    value={s.zohoMailUrl}
                    onChange={(v) => patch({ zohoMailUrl: v })}
                    placeholder="https://mail.zoho.in"
                    mono
                  />
                </Field>
              </Tabs.Content>

              {/* System */}
              <Tabs.Content value="system" className="space-y-4 focus:outline-none">
                <Field
                  label="Kill switch hotkey"
                  hint="Electron global shortcut format (e.g. Control+Alt+Escape). Restart required."
                >
                  <TextInput
                    value={s.killSwitchAccelerator}
                    onChange={(v) => patch({ killSwitchAccelerator: v })}
                    placeholder="Control+Alt+Escape"
                    mono
                  />
                </Field>
                <Field
                  label="Safe folder"
                  hint="File moves/copies within this folder don't require confirmation."
                >
                  <TextInput
                    value={s.safeFolder}
                    onChange={(v) => patch({ safeFolder: v })}
                    placeholder="C:\Users\Siddh\NexoraSafe"
                    mono
                  />
                </Field>
                <Field label="Antigravity CLI path" hint='Path to "agy" binary or "agy" if it is on PATH.'>
                  <TextInput
                    value={s.antigravityCli}
                    onChange={(v) => patch({ antigravityCli: v })}
                    placeholder="agy"
                    mono
                  />
                </Field>
              </Tabs.Content>
            </div>
          </Tabs.Root>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
