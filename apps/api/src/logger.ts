export function logEvent(event: string, fields: Record<string, string | number> = {}): void {
  console.log(JSON.stringify({ event, ...fields, ts: new Date().toISOString() }));
}
