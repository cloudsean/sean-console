import { motion } from "motion/react";
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Activity, Boxes, Cpu, FlaskConical, LayoutDashboard, Server, ServerCog } from "lucide-react";

export type PageId = "overview" | "jobs" | "notebooks" | "serving" | "accounts";

const NAV: Array<{ id: PageId; label: string; icon: LucideIcon }> = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "jobs", label: "Training", icon: Activity },
  { id: "notebooks", label: "Notebooks", icon: FlaskConical },
  { id: "serving", label: "Serving", icon: Server },
  { id: "accounts", label: "Accounts", icon: ServerCog },
];

export function Shell({
  page,
  onNavigate,
  tenant,
  demo,
  children,
}: {
  page: PageId;
  onNavigate: (page: PageId) => void;
  tenant: string;
  demo: string[];
  children: ReactNode;
}) {
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          {/* The one mark every page shares: `public/logo.png`, declared once here and as the
              tab icon in index.html. Empty alt because the name beside it is already "SEAN". */}
          <img src="/logo.png" alt="" width={32} height={23} className="brand__mark" />
          <div>
            <p className="brand__name">SEAN</p>
            <p className="brand__sub">Autonomous cloud</p>
          </div>
        </div>
        <nav className="nav" aria-label="Sections">
          {NAV.map((item) => {
            const active = item.id === page;
            return (
              <button
                key={item.id}
                type="button"
                className={`nav__item ${active ? "nav__item--active" : ""}`}
                onClick={() => onNavigate(item.id)}
                aria-current={active ? "page" : undefined}
              >
                {active ? (
                  <motion.span className="nav__glow" layoutId="nav-active" transition={{ type: "spring", stiffness: 380, damping: 32 }} />
                ) : null}
                <item.icon size={16} aria-hidden />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
        <footer className="sidebar__foot">
          <p className="muted small">tenant</p>
          <p className="mono small">{tenant || "not configured"}</p>
          {demo.length > 0 ? (
            <p className="pill pill--warn pill--tiny" title="These sections use seeded data because the service did not answer">
              demo data: {demo.join(", ")}
            </p>
          ) : null}
          <p className="muted small sidebar__brand-mark">
            <Cpu size={12} aria-hidden /> sean-console
          </p>
        </footer>
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle: string; actions?: ReactNode }) {
  return (
    <header className="page-head">
      <div>
        <motion.h1 initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}>
          {title}
        </motion.h1>
        <p className="muted">{subtitle}</p>
      </div>
      {actions ? <div className="page-head__actions">{actions}</div> : null}
    </header>
  );
}

export function EmptyState({ title, hint, icon: Icon = Boxes }: { title: string; hint: string; icon?: LucideIcon }) {
  return (
    <motion.div className="empty" initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }}>
      <Icon size={22} aria-hidden />
      <p className="empty__title">{title}</p>
      <p className="muted small">{hint}</p>
    </motion.div>
  );
}
