// GET /api/status: what the public status page shows (no secret, no personal data).
export interface StatusDto {
  backend: 'ok';
  database: 'ok' | 'error';
  liveConnections: number;
  // null = no successful backup yet (or the status file cannot be read)
  lastBackup: { finishedAt: string; sizeBytes: number } | null;
}
