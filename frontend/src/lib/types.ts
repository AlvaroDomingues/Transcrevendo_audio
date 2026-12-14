export type JobStatus =
  | "pending"
  | "validating"
  | "preprocessing"
  | "transcribing"
  | "post_processing"
  | "completed"
  | "failed"
  | "expired";

export interface Segment {
  start: number;
  end: number;
  text: string;
  speaker?: string | null;
}
export interface Result {
  raw_text: string;
  reviewed_text: string | null;
  summary: string | null;
  title: string | null;
  topics: string[] | null;
  tasks: string[] | null;
  decisions: string[] | null;
  detected_language: string | null;
  segments: Segment[];
  ai_processed: boolean;
  ai_status: string | null;
}
export interface Job {
  id: string;
  original_filename: string;
  mime_type: string;
  size: number;
  duration: number | null;
  language: string | null;
  status: JobStatus;
  progress: number;
  error_message: string | null;
  processed_seconds: number | null;
  created_at: string;
  completed_at: string | null;
  expires_at: string;
  result: Result | null;
}
export interface CreatedJob {
  id: string;
  access_token: string;
  status: JobStatus;
  expires_at: string;
}
