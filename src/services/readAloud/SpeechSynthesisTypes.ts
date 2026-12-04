import type { SpeechProvider } from '../llm/types/SpeechTypes';
import type { AppsSettings } from '../../types/apps/AppTypes';

export interface SpeechSynthesisRequest {
  text: string;
  provider?: string;
  model?: string;
  voice?: string;
  /** Cancels an in-flight synthesis. Adapters that hold a connection open close it. */
  signal?: AbortSignal;
}

export interface SpeechSynthesisServiceOptions {
  appsSettings?: AppsSettings;
}

export interface ResolvedSpeechSynthesisRequest {
  text: string;
  provider: SpeechProvider;
  model: string;
  voice: string;
  signal?: AbortSignal;
}

export interface SpeechSynthesisResult {
  provider: SpeechProvider;
  model: string;
  voice: string;
  audioData: ArrayBuffer;
  mimeType: string;
}

export interface SpeechAdapter {
  readonly provider: SpeechProvider;
  isAvailable(): boolean;
  synthesize(request: ResolvedSpeechSynthesisRequest): Promise<SpeechSynthesisResult>;
}
