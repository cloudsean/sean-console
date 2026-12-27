import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { createClient } from "./api/client";
import { Shell, type PageId } from "./components/Shell";
import { Accounts } from "./pages/Accounts";
import { Jobs } from "./pages/Jobs";
import { Serving } from "./pages/Serving";

// The editor pulls in CodeMirror, which is most of the bundle; loading it only when the
// Notebooks page opens keeps the first paint small.
const Notebooks = lazy(() => import("./pages/Notebooks"));
import { Overview } from "./pages/Overview";

const PAGES: PageId[] = ["overview", "jobs", "notebooks", "serving", "accounts"];

function pageFromHash(): PageId {
  const raw = window.location.hash.replace(/^#\/?/, "");
  return PAGES.includes(raw as PageId) ? (raw as PageId) : "overview";
}

export function App() {
  const client = useMemo(() => createClient(), []);
  const [page, setPage] = useState<PageId>(pageFromHash);
  const [demo, setDemo] = useState<string[]>([]);

  useEffect(() => {
    const onHash = () => setPage(pageFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const navigate = useCallback((next: PageId) => {
    window.location.hash = `#/${next}`;
    setPage(next);
  }, []);

  const onDemo = useCallback((source: string) => {
    setDemo((current) => (current.includes(source) ? current : [...current, source]));
  }, []);

  return (
    <Shell page={page} onNavigate={navigate} tenant={client.tenant} demo={demo}>
      <AnimatePresence mode="wait">
        <motion.div
          key={page}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.18, ease: "easeOut" }}
        >
          {page === "overview" ? <Overview client={client} onDemo={onDemo} /> : null}
          {page === "jobs" ? <Jobs client={client} onDemo={onDemo} /> : null}
          {page === "notebooks" ? (
            <Suspense fallback={<p className="muted">loading the editor…</p>}>
              <Notebooks client={client} />
            </Suspense>
          ) : null}
          {page === "serving" ? <Serving client={client} /> : null}
          {page === "accounts" ? <Accounts client={client} onDemo={onDemo} /> : null}
        </motion.div>
      </AnimatePresence>
    </Shell>
  );
}
