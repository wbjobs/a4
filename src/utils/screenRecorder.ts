export interface ScreenRecorderOptions {
  fps?: number;
  bitrate?: number;
  mimeType?: string;
}

interface WindowWithSavePicker extends Window {
  showSaveFilePicker?: (options: {
    suggestedName?: string;
    types?: Array<{ description: string; accept: Record<string, string[]> }>;
  }) => Promise<FileSystemFileHandle>;
}

export class ScreenRecorder {
  private mediaRecorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];
  private canvas: HTMLCanvasElement | null = null;
  private stream: MediaStream | null = null;
  private options: Required<ScreenRecorderOptions>;
  private onStopCallback: ((blob: Blob) => void) | null = null;
  private isRecording: boolean = false;

  constructor(options: ScreenRecorderOptions = {}) {
    this.options = {
      fps: options.fps || 30,
      bitrate: options.bitrate || 8000000,
      mimeType: options.mimeType || this.getSupportedMimeType(),
    };
  }

  private getSupportedMimeType(): string {
    const types = [
      'video/webm;codecs=vp9',
      'video/webm;codecs=vp8',
      'video/webm',
    ];
    for (const type of types) {
      if (MediaRecorder.isTypeSupported(type)) {
        return type;
      }
    }
    return 'video/webm';
  }

  async start(canvas: HTMLCanvasElement, onStop?: (blob: Blob) => void): Promise<void> {
    if (this.isRecording) {
      throw new Error('Recording is already in progress');
    }

    this.canvas = canvas;
    this.onStopCallback = onStop || null;
    this.recordedChunks = [];

    const stream = canvas.captureStream(this.options.fps);
    this.stream = stream;

    try {
      this.mediaRecorder = new MediaRecorder(stream, {
        mimeType: this.options.mimeType,
        videoBitsPerSecond: this.options.bitrate,
      });
    } catch {
      this.mediaRecorder = new MediaRecorder(stream);
    }

    this.mediaRecorder.ondataavailable = (event) => {
      if (event.data.size > 0) {
        this.recordedChunks.push(event.data);
      }
    };

    this.mediaRecorder.onstop = () => {
      const blob = new Blob(this.recordedChunks, { type: this.options.mimeType });
      this.isRecording = false;
      if (this.onStopCallback) {
        this.onStopCallback(blob);
      }
    };

    this.mediaRecorder.onerror = (event) => {
      console.error('Recording error:', event);
      this.isRecording = false;
    };

    this.mediaRecorder.start(100);
    this.isRecording = true;
  }

  stop(): Promise<Blob> {
    return new Promise((resolve, reject) => {
      if (!this.mediaRecorder || !this.isRecording) {
        reject(new Error('No recording in progress'));
        return;
      }

      this.mediaRecorder.onstop = () => {
        const blob = new Blob(this.recordedChunks, { type: this.options.mimeType });
        this.isRecording = false;
        resolve(blob);
      };

      this.mediaRecorder.stop();

      if (this.stream) {
        this.stream.getTracks().forEach(track => track.stop());
        this.stream = null;
      }
    });
  }

  pause(): void {
    if (this.mediaRecorder && this.isRecording) {
      this.mediaRecorder.pause();
    }
  }

  resume(): void {
    if (this.mediaRecorder && this.mediaRecorder.state === 'paused') {
      this.mediaRecorder.resume();
    }
  }

  cancel(): void {
    if (this.mediaRecorder && this.isRecording) {
      this.mediaRecorder.onstop = null;
      this.mediaRecorder.stop();
      this.isRecording = false;
      this.recordedChunks = [];

      if (this.stream) {
        this.stream.getTracks().forEach(track => track.stop());
        this.stream = null;
      }
    }
  }

  download(blob: Blob, filename?: string): void {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename || `heat-simulation-${Date.now()}.webm`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  getRecordingState(): 'inactive' | 'recording' | 'paused' {
    return this.mediaRecorder?.state || 'inactive';
  }

  getIsRecording(): boolean {
    return this.isRecording;
  }

  getRecordedSize(): number {
    return this.recordedChunks.reduce((sum, chunk) => sum + chunk.size, 0);
  }

  destroy(): void {
    if (this.isRecording) {
      this.cancel();
    }
    this.mediaRecorder = null;
    this.canvas = null;
    this.stream = null;
    this.recordedChunks = [];
    this.onStopCallback = null;
  }
}

export async function downloadBlob(blob: Blob, filename: string): Promise<void> {
  const win = window as WindowWithSavePicker;
  if (win.showSaveFilePicker) {
    try {
      const handle = await win.showSaveFilePicker({
        suggestedName: filename,
        types: [{
          description: 'WebM Video',
          accept: { 'video/webm': ['.webm'] },
        }],
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return;
    } catch {
      console.warn('Save file picker cancelled or failed, falling back to download');
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
