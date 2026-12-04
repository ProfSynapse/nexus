import { requestUrl } from 'obsidian';
import { SpeechSynthesisService } from '../../src/services/readAloud/SpeechSynthesisService';
import {
  DEFAULT_LLM_PROVIDER_SETTINGS,
  type LLMProviderConfig,
  type LLMProviderSettings
} from '../../src/types/llm/ProviderTypes';

jest.mock('obsidian', () => ({
  requestUrl: jest.fn(),
}));

const requestUrlMock = requestUrl as jest.MockedFunction<typeof requestUrl>;

function providerConfig(overrides: Partial<LLMProviderConfig> = {}): LLMProviderConfig {
  return {
    apiKey: 'test-key',
    enabled: true,
    ...overrides
  };
}

function makeSettings(overrides: Partial<LLMProviderSettings> = {}): LLMProviderSettings {
  return {
    ...DEFAULT_LLM_PROVIDER_SETTINGS,
    providers: {
      ...DEFAULT_LLM_PROVIDER_SETTINGS.providers,
      ...overrides.providers
    },
    ...overrides
  };
}

describe('SpeechSynthesisService', () => {
  beforeEach(() => {
    requestUrlMock.mockReset();
  });

  it('resolves OpenAI speech defaults from Voice settings', () => {
    const service = new SpeechSynthesisService(makeSettings({
      providers: {
        ...DEFAULT_LLM_PROVIDER_SETTINGS.providers,
        openai: providerConfig()
      },
      defaultSpeechModel: {
        provider: 'openai',
        model: 'gpt-realtime-2.1-mini',
        voice: 'cedar',
        source: 'user'
      }
    }));

    expect(service.resolveRequest({ text: 'Read this.' })).toEqual({
      text: 'Read this.',
      provider: 'openai',
      model: 'gpt-realtime-2.1-mini',
      voice: 'cedar'
    });
  });

  it('uses model default voice when no explicit voice is configured', () => {
    const service = new SpeechSynthesisService(makeSettings({
      providers: {
        ...DEFAULT_LLM_PROVIDER_SETTINGS.providers,
        openai: providerConfig()
      },
      defaultSpeechModel: {
        provider: 'openai',
        model: 'gpt-4o-mini-tts',
        source: 'user'
      }
    }));

    expect(service.resolveRequest({ text: 'Read this.' }).voice).toBe('marin');
  });

  it('passes a cancel signal through to the adapter request', () => {
    const service = new SpeechSynthesisService(makeSettings({
      providers: {
        ...DEFAULT_LLM_PROVIDER_SETTINGS.providers,
        openai: providerConfig()
      }
    }));
    const controller = new AbortController();

    expect(service.resolveRequest({ text: 'Read this.', signal: controller.signal }).signal).toBe(controller.signal);
  });

  it('resolves a provider-only request to the first available model for that provider', () => {
    const service = new SpeechSynthesisService(makeSettings({
      providers: {
        ...DEFAULT_LLM_PROVIDER_SETTINGS.providers,
        openai: providerConfig()
      }
    }));

    expect(service.resolveRequest({
      text: 'Read this.',
      provider: 'openai'
    })).toEqual({
      text: 'Read this.',
      provider: 'openai',
      model: 'gpt-realtime-2.1-mini',
      voice: 'marin'
    });
  });

  it('throws a clear error for explicit models without a provider', () => {
    const service = new SpeechSynthesisService(DEFAULT_LLM_PROVIDER_SETTINGS);

    expect(() => service.resolveRequest({
      text: 'Read this.',
      model: 'gpt-4o-mini-tts'
    })).toThrow('Speech provider is required when a model is specified.');
  });

  it('synthesizes Mistral speech through Voxtral TTS', async () => {
    requestUrlMock.mockResolvedValue({
      status: 200,
      headers: {},
      arrayBuffer: new ArrayBuffer(0),
      text: '',
      json: {
        audio_data: globalThis.btoa('abc')
      },
    });

    const service = new SpeechSynthesisService(makeSettings({
      providers: {
        ...DEFAULT_LLM_PROVIDER_SETTINGS.providers,
        mistral: providerConfig({ apiKey: 'mistral-key' })
      },
      defaultSpeechModel: {
        provider: 'mistral',
        model: 'voxtral-mini-tts-2603',
        voice: 'saved-voice-id',
        source: 'user'
      }
    }));

    const result = await service.synthesize({ text: 'Read this.' });

    expect(requestUrlMock).toHaveBeenCalledWith({
      url: 'https://api.mistral.ai/v1/audio/speech',
      method: 'POST',
      throw: false,
      headers: {
        Authorization: 'Bearer mistral-key',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'voxtral-mini-tts-2603',
        input: 'Read this.',
        response_format: 'mp3',
        voice_id: 'saved-voice-id',
      }),
    });
    expect(result).toMatchObject({
      provider: 'mistral',
      model: 'voxtral-mini-tts-2603',
      voice: 'saved-voice-id',
      mimeType: 'audio/mpeg',
    });
    expect(result.audioData.byteLength).toBe(3);
  });

  it('synthesizes Google speech through Gemini TTS and wraps PCM as WAV', async () => {
    requestUrlMock.mockResolvedValue({
      status: 200,
      headers: {},
      arrayBuffer: new ArrayBuffer(0),
      text: '',
      json: {
        candidates: [{
          content: {
            parts: [{
              inlineData: {
                data: globalThis.btoa('abcd')
              }
            }]
          }
        }]
      },
    });

    const service = new SpeechSynthesisService(makeSettings({
      providers: {
        ...DEFAULT_LLM_PROVIDER_SETTINGS.providers,
        google: providerConfig({ apiKey: 'google-key' })
      },
      defaultSpeechModel: {
        provider: 'google',
        model: 'gemini-3.8-flash-tts',
        voice: 'Puck',
        source: 'user'
      }
    }));

    const result = await service.synthesize({ text: 'Read this.' });

    expect(requestUrlMock).toHaveBeenCalledWith({
      url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash-tts:generateContent',
      method: 'POST',
      throw: false,
      headers: {
        'x-goog-api-key': 'google-key',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        contents: [{
          parts: [{ text: 'Read this.' }]
        }],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: 'Puck',
              },
            },
          },
        },
        model: 'gemini-3.8-flash-tts',
      }),
    });
    expect(result).toMatchObject({
      provider: 'google',
      model: 'gemini-3.8-flash-tts',
      voice: 'Puck',
      mimeType: 'audio/wav',
    });
    const bytes = new Uint8Array(result.audioData);
    expect(String.fromCharCode(...bytes.slice(0, 4))).toBe('RIFF');
    expect(String.fromCharCode(...bytes.slice(8, 12))).toBe('WAVE');
    expect(result.audioData.byteLength).toBe(48);
  });

  it.each(['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'])('preserves the WAV file returned by %s', async model => {
    const wav = Buffer.from('524946462800000057415645666d74201000000001000100c05d000080bb000002001000646174610400000001000200', 'hex');
    requestUrlMock.mockResolvedValue({
      status: 200,
      headers: {},
      arrayBuffer: new ArrayBuffer(0),
      text: '',
      json: {
        candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/wav', data: wav.toString('base64') } }] } }],
      },
    });
    const service = new SpeechSynthesisService(makeSettings({
      providers: { ...DEFAULT_LLM_PROVIDER_SETTINGS.providers, google: providerConfig() },
    }));

    const result = await service.synthesize({ provider: 'google', model, text: 'Read this.' });

    expect(result.mimeType).toBe('audio/wav');
    expect(Buffer.from(result.audioData)).toEqual(wav);
  });

  it('synthesizes OpenRouter speech through the dedicated speech endpoint', async () => {
    requestUrlMock.mockResolvedValue({
      status: 200,
      headers: {},
      arrayBuffer: new Uint8Array([1, 2, 3]).buffer,
      text: '',
      json: {},
    });

    const service = new SpeechSynthesisService(makeSettings({
      providers: {
        ...DEFAULT_LLM_PROVIDER_SETTINGS.providers,
        openrouter: providerConfig({ apiKey: 'openrouter-key' })
      },
      defaultSpeechModel: {
        provider: 'openrouter',
        model: 'mistralai/voxtral-mini-tts-2603',
        source: 'user'
      }
    }));

    const result = await service.synthesize({ text: 'Read this.' });

    expect(requestUrlMock).toHaveBeenCalledWith({
      url: 'https://openrouter.ai/api/v1/audio/speech',
      method: 'POST',
      throw: false,
      headers: {
        Authorization: 'Bearer openrouter-key',
        'Content-Type': 'application/json',
        Accept: 'audio/mpeg',
      },
      body: JSON.stringify({
        model: 'mistralai/voxtral-mini-tts-2603',
        input: 'Read this.',
        voice: 'en_paul_neutral',
        response_format: 'mp3',
      }),
    });
    expect(result).toMatchObject({
      provider: 'openrouter',
      model: 'mistralai/voxtral-mini-tts-2603',
      voice: 'en_paul_neutral',
      mimeType: 'audio/mpeg',
    });
  });

  it('uses a Deepgram Aura-2 voice for OpenRouter speech', async () => {
    requestUrlMock.mockResolvedValue({
      status: 200,
      headers: {},
      arrayBuffer: new Uint8Array([1, 2, 3]).buffer,
      text: '',
      json: {},
    });

    const service = new SpeechSynthesisService(makeSettings({
      providers: {
        ...DEFAULT_LLM_PROVIDER_SETTINGS.providers,
        openrouter: providerConfig({ apiKey: 'openrouter-key' })
      },
      defaultSpeechModel: {
        provider: 'openrouter',
        model: 'deepgram/aura-2',
        source: 'user'
      }
    }));

    const result = await service.synthesize({ text: 'Read this.' });

    expect(requestUrlMock).toHaveBeenCalledWith(expect.objectContaining({
      body: JSON.stringify({
        model: 'deepgram/aura-2',
        input: 'Read this.',
        voice: 'aura-2-thalia-en',
        response_format: 'mp3',
      }),
    }));
    expect(result.voice).toBe('aura-2-thalia-en');
  });

  it('synthesizes ElevenLabs speech with app credentials', async () => {
    requestUrlMock.mockResolvedValue({
      status: 200,
      headers: {},
      arrayBuffer: new Uint8Array([1, 2, 3]).buffer,
      text: '',
      json: {},
    });

    const service = new SpeechSynthesisService(makeSettings({
      defaultSpeechModel: {
        provider: 'elevenlabs',
        model: 'eleven_multilingual_v2',
        source: 'user'
      }
    }), {
      appsSettings: {
        apps: {
          elevenlabs: {
            enabled: true,
            credentials: { apiKey: 'eleven-key' },
            installedAt: '2026-06-07T00:00:00.000Z',
            installedVersion: '1.0.0',
          }
        }
      }
    });

    const result = await service.synthesize({ text: 'Read this.' });

    expect(requestUrlMock).toHaveBeenCalledWith({
      url: 'https://api.elevenlabs.io/v1/text-to-speech/EXAVITQu4vr4xnSDxMaL',
      method: 'POST',
      throw: false,
      headers: {
        'xi-api-key': 'eleven-key',
        'Content-Type': 'application/json',
        Accept: 'audio/mpeg',
      },
      body: JSON.stringify({
        text: 'Read this.',
        model_id: 'eleven_multilingual_v2',
      }),
    });
    expect(result).toMatchObject({
      provider: 'elevenlabs',
      model: 'eleven_multilingual_v2',
      voice: 'EXAVITQu4vr4xnSDxMaL',
      mimeType: 'audio/mpeg',
    });
  });

  it('throws when no speech provider is configured', () => {
    const service = new SpeechSynthesisService(DEFAULT_LLM_PROVIDER_SETTINGS);

    expect(() => service.resolveRequest({ text: 'Read this.' })).toThrow(
      'No speech provider/model available'
    );
  });
});
