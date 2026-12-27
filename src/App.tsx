import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from "react";
import Box from "@cloudscape-design/components/box";
import { createClient } from "./api/client";
import { Shell, type PageId } from "./components/Shell";
import { Accounts } from "./pages/Accounts";
import { Jobs } from "./pages/Jobs";
import { Serving } from "./pages/Serving";
import { Overview } from "./pages/Overview";

// The editor pulls in CodeMirror, which is most of the bundle; loading it only when the
// Notebooks page opens keeps the first paint small.
const Notebooks = lazy(() => import("./pages/Notebooks"));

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
      {page === "overview" ? <Overview client={client} onDemo={onDemo} /> : null}
      {page === "jobs" ? <Jobs client={client} onDemo={onDemo} /> : null}
      {page === "notebooks" ? (
        <Suspense
          fallback={
            <Box color="text-body-secondary" padding={{ vertical: "l" }}>
              loading the editor…
            </Box>
          }
        >
          <Notebooks client={client} />
        </Suspense>
      ) : null}
      {page === "serving" ? <Serving client={client} /> : null}
      {page === "accounts" ? <Accounts client={client} onDemo={onDemo} /> : null}
    </Shell>
  );
}
