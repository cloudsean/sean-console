import StatusIndicator from "@cloudscape-design/components/status-indicator";
import type { JobState } from "../api/types";

type Tone =
  | "success"
  | "error"
  | "warning"
  | "info"
  | "stopped"
  | "pending"
  | "in-progress"
  | "not-started";

/**
 * A job state as Cloudscape's status indicator.
 *
 * Status is never carried by colour alone: every tone keeps its word, which is what
 * `docs/design.md` asks for and what the tables below rely on.
 */
const TONE: Record<JobState, { label: string; type: Tone }> = {
  submitted: { label: "Submitted", type: "not-started" },
  queued: { label: "Queued", type: "pending" },
  preparing: { label: "Preparing", type: "in-progress" },
  starting: { label: "Starting", type: "in-progress" },
  running: { label: "Running", type: "success" },
  checkpointing: { label: "Checkpointing", type: "in-progress" },
  migrating: { label: "Migrating", type: "in-progress" },
  recovering: { label: "Recovering", type: "warning" },
  paused: { label: "Paused", type: "warning" },
  finalizing: { label: "Finalizing", type: "in-progress" },
  completed: { label: "Completed", type: "success" },
  failed: { label: "Failed", type: "error" },
  cancelled: { label: "Cancelled", type: "stopped" },
};

export function StatusPill({ state }: { state: JobState }) {
  const tone = TONE[state] ?? { label: state, type: "pending" as Tone };
  return <StatusIndicator type={tone.type}>{tone.label}</StatusIndicator>;
}
