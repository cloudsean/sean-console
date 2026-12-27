import { useState } from "react";
import type { ReactNode } from "react";
import AppLayout from "@cloudscape-design/components/app-layout";
import Box from "@cloudscape-design/components/box";
import Flashbar from "@cloudscape-design/components/flashbar";
import Header from "@cloudscape-design/components/header";
import SideNavigation from "@cloudscape-design/components/side-navigation";
import TopNavigation from "@cloudscape-design/components/top-navigation";

export type PageId = "overview" | "jobs" | "notebooks" | "serving" | "accounts";

const NAV: Array<{ id: PageId; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "jobs", label: "Training" },
  { id: "notebooks", label: "Notebooks" },
  { id: "serving", label: "Serving" },
  { id: "accounts", label: "Accounts" },
];

const TOP_NAV_ID = "sean-top-navigation";

function pageOf(href: string): PageId | null {
  const raw = href.replace(/^#\/?/, "");
  return NAV.some((item) => item.id === raw) ? (raw as PageId) : null;
}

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
  const [navOpen, setNavOpen] = useState(true);
  const sources = demo.join(", ");

  return (
    <>
      <TopNavigation
        id={TOP_NAV_ID}
        identity={{ href: "#/overview", title: "SEAN · autonomous cloud" }}
        i18nStrings={{
          overflowMenuTitleText: "All",
          overflowMenuBackIconAriaLabel: "Back",
          overflowMenuDismissIconAriaLabel: "Close menu",
        }}
        utilities={[
          {
            type: "menu-dropdown",
            text: "tenant",
            description: tenant || "not configured",
            iconName: "user-profile",
            disableUtilityCollapse: true,
            items: [{ id: "tenant", text: tenant || "not configured", disabled: true }],
          },
        ]}
      />
      <AppLayout
        headerSelector={`#${TOP_NAV_ID}`}
        contentType="default"
        navigationOpen={navOpen}
        onNavigationChange={({ detail }) => setNavOpen(detail.open)}
        navigation={
          <SideNavigation
            activeHref={`#/${page}`}
            header={{ href: "#/overview", text: "sean-console" }}
            items={[
              { type: "link", href: "#/overview", text: "Overview" },
              { type: "link", href: "#/jobs", text: "Training" },
              { type: "link", href: "#/notebooks", text: "Notebooks" },
              { type: "link", href: "#/serving", text: "Serving" },
              { type: "link", href: "#/accounts", text: "Accounts" },
            ]}
            onFollow={(event) => {
              event.preventDefault();
              const next = pageOf(event.detail.href);
              if (next) onNavigate(next);
            }}
          />
        }
        notifications={
          demo.length > 0 ? (
            <Flashbar
              items={[
                {
                  type: "warning",
                  content: `Seeded data is shown for ${sources} because the service did not answer, so these numbers are not live.`,
                  dismissible: false,
                  id: "demo-sources",
                },
              ]}
            />
          ) : null
        }
        content={children}
        toolsHide
      />
    </>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle: string;
  actions?: ReactNode;
}) {
  return (
    <Header variant="h1" description={subtitle} actions={actions}>
      {title}
    </Header>
  );
}

export function EmptyState({ title, hint }: { title: string; hint: string }) {
  return (
    <Box margin={{ vertical: "m" }} textAlign="center">
      <Box variant="strong">{title}</Box>
      <Box variant="p" color="text-body-secondary" fontSize="body-s">
        {hint}
      </Box>
    </Box>
  );
}
