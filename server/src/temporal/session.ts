import { HttpError } from '../errors.js';
import { peekSession, type Session } from '../session.js';

let replayCurrent: Session | null = null;

export function peekReplaySession(): Session | null {
  return replayCurrent ?? peekSession();
}

export function getReplaySession(): Session {
  const session = peekReplaySession();
  if (!session) throw new HttpError(400, 'Not connected. Connect on Graph Replay or establish the Search connection on Setup.');
  return session;
}

export async function setReplaySession(next: Session): Promise<void> {
  const previous = replayCurrent;
  replayCurrent = next;
  if (previous && previous.client !== next.client) await previous.client.close().catch(() => undefined);
}
