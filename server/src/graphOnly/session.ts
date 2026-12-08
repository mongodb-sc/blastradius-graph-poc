import { HttpError } from '../errors.js';
import { peekSession, type Session } from '../session.js';

let graphOnlyCurrent: Session | null = null;

export function peekGraphOnlySession(): Session | null {
  return graphOnlyCurrent ?? peekSession();
}

export function getGraphOnlySession(): Session {
  const session = peekGraphOnlySession();
  if (!session) throw new HttpError(400, 'Not connected. Connect on Graph Lookup or establish the Search connection on Setup.');
  return session;
}

export async function setGraphOnlySession(next: Session): Promise<void> {
  const previous = graphOnlyCurrent;
  graphOnlyCurrent = next;
  if (previous && previous.client !== next.client) await previous.client.close().catch(() => undefined);
}
