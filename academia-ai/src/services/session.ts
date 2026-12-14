import type { BackendTurn, ChatMessage } from '../types';

export async function backend<T>(action: string, data?: Record<string, unknown>): Promise<T> {
  if (!window.academia?.backend) throw new Error('Open the Electron desktop app to connect to Alexa.');
  return await window.academia.backend(action, data) as T;
}

export type SessionEvent =
  | { event_type: 'assistant.turn'; correlation_id: string; payload: BackendTurn }
  | { event_type: 'audio.capture'; payload: { state: string } }
  | { event_type: 'browser.action'; payload: { action: { kind: string }; ok: boolean } }
  | { event_type: 'workflow.audit'; payload: { kind: string } };

export function replyMessage(turn: BackendTurn): ChatMessage {
  const details = [turn.answer, turn.clarify, turn.proposal?.summary];
  for (const step of turn.proposal?.steps ?? []) {
    details.push([step.tool_name, ...Object.values(step.arguments)].join(' '));
  }
  return {
    id: turn.turn_id, role: 'assistant', createdAt: Date.now(),
    content: [{ type: 'text', text: details.filter(Boolean).join('\n\n') || turn.spoken_text || turn.error_code || 'Completed.' }],
    error: turn.kind === 'error', sources: turn.source_ids,
    confirmation: turn.requires_confirmation, approvals: turn.approvals,
  };
}
