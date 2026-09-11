import { listAllRecords, deleteRecordFiles } from "./db/store.js";
import { logEvent } from "./logger.js";

const RETENTION_HOURS = Number(process.env.RETENTION_HOURS ?? 24);
const SWEEP_INTERVAL_MS = 60 * 60 * 1000;

export function startRetentionJob(): void {
  const timer = setInterval(async () => {
    const cutoff = Date.now() - RETENTION_HOURS * 3600_000;
    const records = await listAllRecords();
    for (const record of records) {
      if (new Date(record.createdAt).getTime() < cutoff) {
        await deleteRecordFiles(record.id);
        logEvent("retencao_removida", { id: record.id });
      }
    }
  }, SWEEP_INTERVAL_MS);
  timer.unref();
}
