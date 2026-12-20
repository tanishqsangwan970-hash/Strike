type WsHandler = (event: Record<string, unknown>) => void;

export class StrikeSocket {
  private ws: WebSocket | null = null;
  private token: string | null = null;
  private handlers = new Set<WsHandler>();
  private reconnectTimer: number | null = null;
  private attempt = 0;
  private closedManually = false;

  connect(token?: string | null): void {
    this.token = token || null;
    this.closedManually = false;
    this.open();
  }

  private open(): void {
    if (this.closedManually) return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
    this.ws = ws;

    ws.onopen = () => {
      this.attempt = 0;
      if (this.token) {
        ws.send(JSON.stringify({ type: 'auth', token: this.token }));
      }
    };

    ws.onmessage = (ev) => {
      try {
        const data = JSON.parse(String(ev.data)) as Record<string, unknown>;
        for (const handler of this.handlers) {
          handler(data);
        }
      } catch {
        // ignore malformed frames
      }
    };

    ws.onclose = (ev) => {
      this.ws = null;
      if (this.closedManually || ev.code === 4001 || ev.code === 4003) return;
      const delay = Math.min(1000 * 2 ** this.attempt, 10000);
      this.attempt += 1;
      this.reconnectTimer = window.setTimeout(() => this.open(), delay);
    };
  }

  send(payload: Record<string, unknown>): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  subscribe(handler: WsHandler): () => void {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  disconnect(): void {
    this.closedManually = true;
    this.token = null;
    if (this.reconnectTimer) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}

export const strikeSocket = new StrikeSocket();
