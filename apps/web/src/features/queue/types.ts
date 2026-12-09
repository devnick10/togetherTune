export interface QueueRawEntry {
  id: string;
  position: number;
  track_id: string;
  added_by: string | null;
  added_by_name: string | null;
  created_at: string;
}

export interface QueueRawSnapshot {
  revision: number;
  entries: QueueRawEntry[];
  updated_by_name: string | null;
  updated_at: string | null;
}
