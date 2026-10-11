export interface QueueRawEntry {
  id: string;
  position: number;
  track_id: string;
  added_by: string | null;
  created_at: string;
}

export interface QueueRawSnapshot {
  revision: number;
  entries: QueueRawEntry[];
}
