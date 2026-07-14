import { spawn, ChildProcess, exec } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import fs from 'node:fs';
import { app } from 'electron';

const pexec = promisify(exec);

interface PipelineOpts {
  onTranscript: (text: string) => void;
  onWake: () => void;
  onStateChange: (state: 'idle' | 'listening' | 'thinking' | 'responding') => void;
}

// Voice pipeline wires together:
//  - Wake word detector (openWakeWord via python sidecar)
//  - STT (faster-whisper via python sidecar, streamed line-JSON)
//  - TTS: edge-tts (CLI) with SAPI fallback via PowerShell
// All three sidecars communicate via stdout JSON lines.

export class VoicePipeline {
  private wakeProc: ChildProcess | null = null;
  private sttProc: ChildProcess | null = null;
  private currentTts: ChildProcess | null = null;

  constructor(private opts: PipelineOpts) {}

  private pythonBin(): string {
    return process.env.NEXORA_PYTHON || 'python';
  }

  private sidecarDir(): string {
    // In dev, load from repo. In production, packaged under extraResources.
    const packaged = path.join(process.resourcesPath || '', 'python-sidecar');
    if (fs.existsSync(packaged)) return packaged;
    return path.join(process.cwd(), 'python-sidecar');
  }

  private tmpDir(): string {
    const d = path.join(app?.getPath('userData') || '.', 'audio-tmp');
    if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
    return d;
  }

  async startWakeWord() {
    if (this.wakeProc) return;
    const script = path.join(this.sidecarDir(), 'wake_word_sidecar.py');
    this.wakeProc = spawn(this.pythonBin(), [script], { cwd: this.sidecarDir() });
    this.wakeProc.stdout?.setEncoding('utf8');
    this.wakeProc.stdout?.on('data', (chunk: string) => {
      for (const line of chunk.split('\n')) {
        if (!line.trim()) continue;
        try {
          const msg = JSON.parse(line);
          if (msg.event === 'wake') this.opts.onWake();
        } catch {}
      }
    });
    this.wakeProc.stderr?.on('data', (d) => console.warn('[wake-word]', String(d)));
    this.wakeProc.on('exit', () => {
      this.wakeProc = null;
    });
  }

  async stopWakeWord() {
    this.wakeProc?.kill();
    this.wakeProc = null;
  }

  async recordAndTranscribe(): Promise<{ text: string; lang: string }> {
    // Ask the STT sidecar to record from the default mic until it detects silence
    // then transcribe. Sidecar prints one JSON line: {text, language}.
    return new Promise((resolve, reject) => {
      const script = path.join(this.sidecarDir(), 'whisper_sidecar.py');
      const proc = spawn(this.pythonBin(), [script, '--record', '--tmp', this.tmpDir()], {
        cwd: this.sidecarDir(),
      });
      this.sttProc = proc;
      let out = '';
      proc.stdout?.on('data', (d) => {
        out += String(d);
      });
      proc.stderr?.on('data', (d) => console.warn('[whisper]', String(d)));
      proc.on('exit', () => {
        this.sttProc = null;
        try {
          const line = out.split('\n').filter(Boolean).pop() || '{}';
          const j = JSON.parse(line);
          if (j.text) {
            this.opts.onTranscript(j.text);
            resolve({ text: j.text, lang: j.language || 'en' });
          } else resolve({ text: '', lang: 'en' });
        } catch (err) {
          reject(err);
        }
      });
    });
  }

  stopRecording() {
    this.sttProc?.kill();
  }

  // Fire-and-forget wrapper used by the orchestrator so a slow TTS never blocks
  // the LLM loop.
  speakBackground(text: string) {
    return this.speak(text).catch(() => undefined);
  }

  async speak(text: string, lang?: string): Promise<{ file?: string; engine: 'edge' | 'sapi' | 'none' }> {
    if (!text?.trim()) return { engine: 'none' };
    const clean = text
      // Strip markdown formatting from what the TTS engine actually reads
      .replace(/```[\s\S]*?```/g, '')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\*\*(.*?)\*\*/g, '$1')
      .replace(/[*_#>]/g, '')
      .replace(/\[(.+?)\]\((.+?)\)/g, '$1');
    const voice = this.pickVoice(clean, lang);
    const file = path.join(this.tmpDir(), `tts-${Date.now()}.mp3`);
    try {
      await this.runEdgeTts(clean, voice, file);
      this.playMp3(file);
      return { file, engine: 'edge' };
    } catch (err) {
      console.warn('[edge-tts failed, falling back to SAPI]', err);
      await this.sapiSpeak(clean);
      return { engine: 'sapi' };
    }
  }

  private async runEdgeTts(text: string, voice: string, file: string) {
    // Requires `edge-tts` python package in PATH.
    return new Promise<void>((resolve, reject) => {
      const proc = spawn('edge-tts', ['--voice', voice, '--text', text, '--write-media', file]);
      this.currentTts = proc;
      let err = '';
      proc.stderr?.on('data', (d) => (err += String(d)));
      proc.on('error', reject);
      proc.on('exit', (code) => {
        this.currentTts = null;
        if (code === 0) resolve();
        else reject(new Error(err || `edge-tts exited ${code}`));
      });
    });
  }

  private playMp3(file: string) {
    // MCI SendString via PowerShell — no extra native deps for playback.
    const psCmd = `Add-Type -AssemblyName presentationCore; $p = New-Object System.Windows.Media.MediaPlayer; $p.Open([uri]'${file.replace(/\\/g, '\\\\')}'); $p.Play(); Start-Sleep -Seconds 1; while ($p.NaturalDuration.HasTimeSpan -eq $false) { Start-Sleep -Milliseconds 100 }; $end = $p.NaturalDuration.TimeSpan.TotalSeconds; Start-Sleep -Seconds ([int]$end + 1); $p.Stop(); $p.Close()`;
    spawn('powershell.exe', ['-NoProfile', '-Command', psCmd], { detached: true, stdio: 'ignore' }).unref();
  }

  private async sapiSpeak(text: string) {
    const safe = text.replace(/'/g, "''");
    await pexec(
      `powershell.exe -NoProfile -Command "Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.Speak('${safe}')"`
    );
  }

  private pickVoice(text: string, langHint?: string): string {
    const isHindi = langHint?.startsWith('hi') || /[ऀ-ॿ]/.test(text);
    if (isHindi) return 'hi-IN-SwaraNeural';
    return 'en-IN-NeerjaNeural';
  }

  dispose() {
    this.wakeProc?.kill();
    this.sttProc?.kill();
    this.currentTts?.kill();
  }
}
