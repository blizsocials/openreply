/** Facebook Page webhook events that can drive a Page-specific reply rule. */
export type FacebookAutomationEvent = {
  pageId: string;
  eventId: string;
  kind: "comment" | "message";
  postId: string | null;
  senderId: string;
  text: string;
};

type PagePayload = {
  object?: string;
  entry?: Array<{
    id?: string;
    changes?: Array<{
      field?: string;
      value?: {
        item?: string;
        verb?: string;
        comment_id?: string;
        post_id?: string;
        from?: { id?: string };
        message?: string;
      };
    }>;
    messaging?: Array<{
      sender?: { id?: string };
      message?: { mid?: string; text?: string; is_echo?: boolean; is_deleted?: boolean };
    }>;
  }>;
};

/** Ignore Page-authored activity, edits, empty messages and delivery echoes. */
export function parseFacebookAutomationEvents(payload: PagePayload): FacebookAutomationEvent[] {
  if (payload.object !== "page" || !Array.isArray(payload.entry)) return [];
  const events: FacebookAutomationEvent[] = [];
  for (const entry of payload.entry) {
    const pageId = entry.id;
    if (!pageId) continue;
    for (const change of entry.changes ?? []) {
      const value = change.value;
      if (change.field !== "feed" || value?.item !== "comment" || value.verb !== "add") continue;
      const senderId = value.from?.id;
      const eventId = value.comment_id;
      const text = value.message?.trim();
      if (senderId && senderId !== pageId && eventId && text) {
        events.push({ pageId, eventId, kind: "comment", postId: value.post_id ?? null, senderId, text });
      }
    }
    for (const item of entry.messaging ?? []) {
      const message = item.message;
      const senderId = item.sender?.id;
      const text = message?.text?.trim();
      if (!message?.mid || !senderId || senderId === pageId || !text || message.is_echo || message.is_deleted) continue;
      events.push({ pageId, eventId: message.mid, kind: "message", postId: null, senderId, text });
    }
  }
  return events;
}
