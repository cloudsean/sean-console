import { motion } from "motion/react";
import type { JobState } from "../api/types";

const TONE: Record<JobState, { label: string; className: string }> = {
  submitted: { label: "Submitted", className: "pill pill--muted" },
  queued: { label: "Queued", className: "pill pill--muted" },
  preparing: { label: "Preparing", className: "pill pill--info" },
  starting: { label: "Starting", className: "pill pill--info" },
  running: { label: "Running", className: "pill pill--ok" },
  checkpointing: { label: "Checkpointing", className: "pill pill--info" },
  migrating: { label: "Migrating", className: "pill pill--info" },
  recovering: { label: "Recovering", className: "pill pill--warn" },
  paused: { label: "Paused", className: "pill pill--warn" },
  finalizing: { label: "Finalizing", className: "pill pill--info" },
  completed: { label: "Completed", className: "pill pill--ok" },
  failed: { label: "Failed", className: "pill pill--bad" },
  cancelled: { label: "Cancelled", className: "pill pill--muted" },
};

export function StatusPill({ state }: { state: JobState }) {
  const tone = TONE[state] ?? { label: state, className: "pill pill--muted" };
  return (
    <motion.span className={tone.className} layout initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: "spring", stiffness: 400, damping: 30 }}>
      <span className="pill__dot" aria-hidden />
      {tone.label}
    </motion.span>
  );
}
