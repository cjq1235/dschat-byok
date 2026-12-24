import { transcribe } from '../api/speech.js'

/**
 * 语音识别编排：ASR 协议封装留在 api 层（api/speech），录音 / 播放副作用留在展示层。
 * 展示层经此适配模块调用，不直连协议层。
 */
export const transcribeSpeech = (apiKey: string, audio: Blob, signal?: AbortSignal): Promise<string> =>
  transcribe(apiKey, audio, signal)
