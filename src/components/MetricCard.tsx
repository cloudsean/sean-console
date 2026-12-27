import Box from "@cloudscape-design/components/box";

/**
 * One number and what it counts.
 *
 * Cloudscape's own metrics are a key label over a large value, so this stays a plain
 * `Box` pair and lets `ColumnLayout variant="text-grid"` place it. A hint is optional
 * and always secondary text, never the number itself.
 */
export function MetricCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: string | number;
  hint?: string;
}) {
  return (
    <Box>
      <Box variant="awsui-key-label">{label}</Box>
      <Box variant="awsui-value-large">{value}</Box>
      {hint ? (
        <Box color="text-body-secondary" fontSize="body-s">
          {hint}
        </Box>
      ) : null}
    </Box>
  );
}
