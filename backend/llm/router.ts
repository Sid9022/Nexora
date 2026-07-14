import type { LLMProvider, LLMCallOptions, LLMResponse } from './types';
import { LLMProviderError } from './types';
import type { LLMProviderName } from '../../shared/types';

export interface RouterEvents {
  onSwitch?: (from: LLMProviderName, to: LLMProviderName, reason: string) => void;
  onSuccess?: (provider: LLMProviderName) => void;
  onError?: (provider: LLMProviderName, err: LLMProviderError) => void;
}

// Ordered provider chain with automatic fallback on quota / retryable errors.
// Periodically re-probes the top provider so we don't stay stuck on a fallback
// after the primary quota resets.

export class LLMRouter {
  private providers: LLMProvider[];
  private lastFailure: Map<LLMProviderName, number> = new Map();
  private currentPrimaryIdx = 0;
  private probeIntervalMs = 5 * 60 * 1000;

  constructor(providers: LLMProvider[], private readonly events: RouterEvents = {}) {
    this.providers = providers.filter((p) => p.available());
  }

  get currentProvider(): LLMProviderName | undefined {
    return this.providers[this.currentPrimaryIdx]?.name;
  }

  reload(providers: LLMProvider[]) {
    this.providers = providers.filter((p) => p.available());
    this.currentPrimaryIdx = 0;
    this.lastFailure.clear();
  }

  async call(opts: LLMCallOptions): Promise<LLMResponse & { provider: LLMProviderName }> {
    if (this.providers.length === 0) {
      throw new Error('No LLM providers available — configure at least one API key in Settings.');
    }

    // Maybe re-probe the primary first
    this.maybePromotePrimary();

    let lastError: LLMProviderError | Error | undefined;

    for (let i = this.currentPrimaryIdx; i < this.providers.length; i++) {
      const provider = this.providers[i];
      try {
        const res = await provider.call(opts);
        this.events.onSuccess?.(provider.name);
        // If we succeeded on a fallback, keep it as the working provider but
        // don't demote the primary permanently — the probe will lift it back.
        if (i !== this.currentPrimaryIdx) {
          const from = this.providers[this.currentPrimaryIdx].name;
          this.events.onSwitch?.(from, provider.name, 'primary failed, fell back');
          this.currentPrimaryIdx = i;
        }
        return { ...res, provider: provider.name };
      } catch (err) {
        const perr = err instanceof LLMProviderError ? err : new LLMProviderError(String((err as Error).message || err), provider.name, false, false);
        this.events.onError?.(provider.name, perr);
        this.lastFailure.set(provider.name, Date.now());
        lastError = perr;
        if (!perr.retryable) {
          // Non-retryable but still try downstream providers — user might have
          // a bad API key on one but a good one on the next.
          continue;
        }
      }
    }
    throw lastError || new Error('All LLM providers failed');
  }

  private maybePromotePrimary() {
    if (this.currentPrimaryIdx === 0) return;
    const primary = this.providers[0];
    const last = this.lastFailure.get(primary.name) || 0;
    if (Date.now() - last > this.probeIntervalMs) {
      this.currentPrimaryIdx = 0;
      this.events.onSwitch?.(this.providers[this.currentPrimaryIdx].name, primary.name, 'probe interval elapsed, retrying primary');
    }
  }
}
