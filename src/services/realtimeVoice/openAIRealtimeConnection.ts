/**
 * Pieces every OpenAI Realtime connection in Nexus shares: the endpoints, the
 * WebSocket subprotocols that carry an ephemeral client secret, and decoding
 * of server frames.
 *
 * A browser WebSocket cannot set an Authorization header, so the client secret
 * minted at /v1/realtime/client_secrets travels as the
 * `openai-insecure-api-key.<secret>` subprotocol. The raw API key never reaches
 * the socket. https://developers.openai.com/api/docs/guides/voice-websockets
 */

export const OPENAI_REALTIME_CLIENT_SECRET_ENDPOINT = 'https://api.openai.com/v1/realtime/client_secrets';
export const OPENAI_REALTIME_CALLS_ENDPOINT = 'https://api.openai.com/v1/realtime/calls';
export const OPENAI_REALTIME_WEBSOCKET_ENDPOINT = 'wss://api.openai.com/v1/realtime';

/** Subprotocols that authenticate a browser WebSocket with an ephemeral client secret. */
export function openAIRealtimeSubprotocols(clientSecret: string): string[] {
  return ['realtime', `openai-insecure-api-key.${clientSecret}`];
}

/** A server frame as text, whatever shape the runtime delivered it in. */
export async function coerceRealtimeMessageText(data: unknown): Promise<string | null> {
  if (typeof data === 'string') {
    return data;
  }
  if (typeof Blob !== 'undefined' && data instanceof Blob) {
    return data.text();
  }
  if (data instanceof ArrayBuffer) {
    return new TextDecoder().decode(new Uint8Array(data));
  }
  if (ArrayBuffer.isView(data)) {
    return new TextDecoder().decode(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
  }
  return null;
}
