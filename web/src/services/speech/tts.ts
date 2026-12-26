import { synthesize, TTS_SAMPLE_RATE, type TtsVoice } from '../api/speech.js'
/**
 * 语音合成编排：TTS 协议封装留在 api 层（api/speech），AudioContext 排程播放副作用留在展示层。
 * 展示层经此适配模块调用，不直连协议层。
 */
export const synthesizeSpeech = (
  apiKey: string,
  text: string,
  voice: TtsVoice,
  signal: AbortSignal
): Promise<ReadableStream<Uint8Array>> => synthesize(apiKey, text, voice, signal)
export { TTS_SAMPLE_RATE }
