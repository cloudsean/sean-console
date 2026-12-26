import { motion, useMotionValue, useSpring, useTransform } from "motion/react";
import { useEffect } from "react";
import type { LucideIcon } from "lucide-react";

interface Props {
  label: string;
  value: number;
  format?: (value: number) => string;
  hint?: string;
  icon: LucideIcon;
  accent?: "ok" | "info" | "warn" | "bad";
  delay?: number;
}

export function MetricCard({ label, value, format, hint, icon: Icon, accent = "info", delay = 0 }: Props) {
  const motionValue = useMotionValue(0);
  const spring = useSpring(motionValue, { stiffness: 90, damping: 18 });
  const text = useTransform(spring, (latest) => (format ? format(latest) : Math.round(latest).toLocaleString()));

  useEffect(() => {
    motionValue.set(value);
  }, [motionValue, value]);

  return (
    <motion.article
      className={`card card--metric accent-${accent}`}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, type: "spring", stiffness: 220, damping: 26 }}
      whileHover={{ y: -2 }}
    >
      <header className="card__head">
        <span className="card__label">{label}</span>
        <Icon size={16} aria-hidden className="card__icon" />
      </header>
      <motion.p className="card__value">{text}</motion.p>
      {hint ? <p className="card__hint">{hint}</p> : null}
    </motion.article>
  );
}
