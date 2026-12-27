import Box from "@cloudscape-design/components/box";
import Table from "@cloudscape-design/components/table";
import type { LogEvent } from "../api/types";
import { clock } from "../lib/format";

function fieldsOf(event: LogEvent): string {
  if (!event.fields) return "";
  const entries = Object.entries(event.fields).filter(([, value]) => value !== null && value !== undefined);
  if (entries.length === 0) return "";
  return entries.map(([key, value]) => `${key}=${String(value)}`).join(" ");
}

function toneOf(level: string): "text-body-secondary" | "text-status-warning" | "text-status-error" {
  if (level === "error") return "text-status-error";
  if (level === "warn") return "text-status-warning";
  return "text-body-secondary";
}

/**
 * A job's log lines, newest last.
 *
 * The list is a Cloudscape table so the time, the level and the message line up and a
 * long line wraps instead of scrolling sideways; the level keeps its word so a colour
 * is never the only signal.
 */
export function EventList({ events, empty }: { events: LogEvent[]; empty: string }) {
  return (
    <Table
      variant="embedded"
      stripedRows
      wrapLines
      trackBy={(event) => `${event.job_id}-${event.sequence}`}
      items={events}
      ariaLabels={{ tableLabel: "Log lines" }}
      empty={
        <Box color="text-body-secondary" fontSize="body-s">
          {empty}
        </Box>
      }
      columnDefinitions={[
        {
          id: "time",
          header: "Time",
          width: 90,
          cell: (event) => <span className="sean-mono">{clock(event.occurred_at)}</span>,
        },
        {
          id: "level",
          header: "Level",
          width: 70,
          cell: (event) => (
            <Box color={toneOf(event.level)} fontSize="body-s">
              {event.level}
            </Box>
          ),
        },
        {
          id: "message",
          header: "Message",
          cell: (event) => (
            <span className="sean-mono">
              {event.message}
              {fieldsOf(event) ? <Box color="text-body-secondary" fontSize="body-s">{fieldsOf(event)}</Box> : null}
            </span>
          ),
        },
      ]}
    />
  );
}
