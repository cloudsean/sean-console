import { AnimatePresence, motion } from "motion/react";
import type { LogEvent } from "../api/types";
import { clock } from "../lib/format";

function fieldsOf(event: LogEvent): string {
  if (!event.fields) return "";
  const entries = Object.entries(event.fields).filter(([, value]) => value !== null && value !== undefined);
  if (entries.length === 0) return "";
  return entries.map(([key, value]) => `${key}=${String(value)}`).join(" ");
}

export function EventList({ events, empty }: { events: LogEvent[]; empty: string }) {
  if (events.length === 0) {
    return <p className="muted small">{empty}</p>;
  }
  return (
    <ol className="log">
      <AnimatePresence initial={false}>
        {events.map((event) => (
          <motion.li
            key={`${event.job_id}-${event.sequence}`}
            className={`log__row log__row--${event.level}`}
            initial={{ opacity: 0, x: -6 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
          >
            <span className="log__time">{clock(event.occurred_at)}</span>
            <span className="log__kind">{event.level}</span>
            <span className="log__text">
              {event.message}
              {fieldsOf(event) ? <span className="log__fields"> {fieldsOf(event)}</span> : null}
            </span>
          </motion.li>
        ))}
      </AnimatePresence>
    </ol>
  );
}
