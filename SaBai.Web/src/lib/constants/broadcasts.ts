export const BROADCAST_SEVERITIES = ["info", "warning", "critical"] as const;

export const BROADCAST_TITLE_MAX_LENGTH = 255;
// The API has no cap; this keeps a broadcast readable in a toast and the history.
export const BROADCAST_BODY_MAX_LENGTH = 5000;

// Server-sent events stream of published broadcasts (path under the API base URL).
export const BROADCAST_STREAM_PATH = "/broadcasts/stream";
export const BROADCAST_EVENT = "broadcast";
