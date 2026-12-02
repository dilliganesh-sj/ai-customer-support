import { useEffect, useRef, useState } from "react";
import {
  LayoutDashboard,
  BookOpenText,
  LogOut,
  Menu,
  X,
  Search,
  Users,
  Clock,
  CheckCircle2,
  Sun,
  Moon,
  Ticket as TicketIcon,
  ArrowUpRight,
  Sparkles,
  Activity,
  Anchor,
  ChevronRight,
  ChevronLeft,
} from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { Tooltip } from "@/components/ui/tooltip";
import { api, logout } from "@/lib/api";
import type { Entry, Message, SupportEvent, Ticket } from "@/lib/types";
import { useTheme } from "@/components/theme-provider";
import { chartThemes } from "@/lib/palette";
import { useThemeMode } from "@/lib/theme-mode";
import { EventsPage } from "@/pages/events";
import { KnowledgeBasePage } from "@/pages/knowledge-base";
import { TicketsPage } from "@/pages/tickets";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as ChartTip,
} from "recharts";


type NavTarget = "home" | "tickets" | "knowledge-base" | "events";

function ChartTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-border bg-card px-3 py-2 text-xs shadow-lg">
      <p className="mb-1 font-medium text-foreground">{label}</p>
      {payload.map((entry: any) => (
        <div key={entry.dataKey} className="flex items-center gap-2 py-0.5">
          <span
            className="h-2 w-2 rounded-full"
            style={{ background: entry.color }}
          />
          <span className="text-muted-foreground capitalize">{entry.name}</span>
          <span className="ml-auto pl-6 font-semibold text-foreground">
            {entry.value}
          </span>
        </div>
      ))}
    </div>
  );
}

function StatCard({
  label,
  value,
  sublabel,
  icon: Icon,
  chip,
}: {
  label: string;
  value: string;
  sublabel?: string;
  icon: React.ComponentType<{ className?: string }>;
  chip: string;
}) {
  return (
    <Card className="overflow-hidden">
      <CardContent className="gap-0 p-5">
        <div className="flex items-center justify-between">
          <p className="text-[13px] font-medium text-muted-foreground">
            {label}
          </p>
          <div
            className={cn(
              "flex size-9 items-center justify-center rounded-xl",
              chip
            )}
          >
            <Icon className="size-4.5" />
          </div>
        </div>
        <div className="mt-2 flex items-baseline gap-2">
          <h3 className="text-[28px] leading-9 font-bold tracking-tight text-foreground">
            {value}
          </h3>
        </div>
        {sublabel && (
          <p className="mt-1 text-[11px] leading-4 font-medium text-muted-foreground">
            {sublabel}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function StatusCompositionCard({
  title,
  unit,
  statusData,
}: {
  title: string;
  unit: string;
  statusData: { name: string; value: number; color: string }[];
}) {
  const total = statusData.reduce((sum, d) => sum + d.value, 0);

  if (statusData.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{title}</CardTitle>
          <CardDescription>Nothing here yet.</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>Where your {total} {unit} stand right now.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex h-8 w-full gap-1" role="img" aria-label="Tickets by status">
          {statusData.map((item) => (
            <div
              key={item.name}
              style={{ flexGrow: item.value || 1, backgroundColor: item.color }}
              className={cn(
                "flex min-w-0 items-center justify-center rounded-md first:rounded-l-lg last:rounded-r-lg",
                item.color === "#94a3b8" && "min-w-[18px]"
              )}
            >
              <span
                className={cn(
                  "text-[11px] font-semibold tabular-nums",
                  item.color === "#fbb315" ? "text-[#191919]" : "text-white"
                )}
              >
                {total > 0 ? Math.round((item.value / total) * 100) : 0}%
              </span>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {statusData.map((item) => (
            <div
              key={item.name}
              className="flex items-center justify-between rounded-lg bg-muted/60 px-3 py-2"
            >
              <div className="flex items-center gap-2">
                <span
                  className="size-2.5 rounded-full"
                  style={{ backgroundColor: item.color }}
                />
                <span className="text-xs font-medium text-muted-foreground">
                  {item.name}
                </span>
              </div>
              <span className="text-sm font-semibold text-foreground tabular-nums">
                {item.value}
              </span>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

const TICKET_STATUS_ORDER = [
  { name: "Open", key: "open", color: "#257de0" },
  { name: "Answered", key: "answered", color: "#0aac23" },
  { name: "Escalated", key: "escalated", color: "#dc3c3d" },
];

const EVENT_STATUS_ORDER = [
  { name: "Processing", key: "processing", color: "#257de0" },
  { name: "Processed", key: "processed", color: "#0aac23" },
  { name: "Skipped", key: "skipped", color: "#94a3b8" },
  { name: "Failed", key: "failed", color: "#dc3c3d" },
];

function DashboardHome({ onNavigate }: { onNavigate: (target: NavTarget) => void }) {
  const mode = useThemeMode();
  const theme = chartThemes[mode];

  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [events, setEvents] = useState<SupportEvent[]>([]);
  const [messages, setMessages] = useState<Record<number, Message[]>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      api<Ticket[]>("/tickets"),
      api<SupportEvent[]>("/events"),
    ])
      .then(async ([ticketList, eventList]) => {
        setTickets(ticketList);
        setEvents(eventList);
        const messageLists = await Promise.all(
          ticketList.map((t) =>
            api<Message[]>(`/tickets/${t.id}/messages`).catch(() => [] as Message[])
          )
        );
        setMessages(
          Object.fromEntries(
            ticketList.map((t, i) => [t.id, messageLists[i]])
          )
        );
      })
      .finally(() => setLoading(false));
  }, []);

  // ---- Real counts from the tickets table ----
  const totalTickets = tickets.length;

  // Unique customer emails among non-empty tickets.
  const customers = new Set(
    tickets.map((t) => t.customer_email?.trim()).filter(Boolean)
  ).size;

  // Active threads: tickets with at least one inbound message in the last 24h.
  const oneDayMs = 24 * 60 * 60 * 1000;
  const now = Date.now();
  const activeThreads = tickets.filter((t) =>
    (messages[t.id] ?? []).some(
      (m) => m.direction === "in" && now - new Date(m.created_at).getTime() <= oneDayMs
    )
  ).length;

  // New tickets created in the last 24h.
  const newToday = tickets.filter(
    (t) => now - new Date(t.created_at).getTime() <= oneDayMs
  ).length;

  // ---- Status breakdowns using the real statuses ----
  const statusBreakdown = TICKET_STATUS_ORDER.map(({ name, key, color }) => ({
    name,
    color,
    value: tickets.filter((t) => t.status === key).length,
  })).filter((s) => s.value > 0);

  const eventBreakdown = EVENT_STATUS_ORDER.map(({ name, key, color }) => ({
    name,
    color,
    value: events.filter((e) => e.status === key).length,
  })).filter((s) => s.value > 0);

  // ---- Recent tickets (latest 4 by updated_at) ----
  const recentTickets = [...tickets]
    .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())
    .slice(0, 4);

  // ---- Ticket volume: count of tickets whose thread first appeared this
  //      calendar day. "Resolved" in this view is the set of answered tickets. ----
  const chartData = (() => {
    const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const nowDate = new Date();
    const result: { name: string; received: number; answered: number }[] = [];

    for (let i = 6; i >= 0; i--) {
      const date = new Date(nowDate);
      date.setDate(date.getDate() - i);
      const dayName = days[date.getDay()];
      const dayStart = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
      const dayEnd = dayStart + 24 * 60 * 60 * 1000;

      const dayTickets = tickets.filter((t) => {
        const created = new Date(t.created_at).getTime();
        return created >= dayStart && created < dayEnd;
      });

      result.push({
        name: dayName,
        received: dayTickets.length,
        answered: dayTickets.filter((t) => t.status === "answered").length,
      });
    }

    return result;
  })();

  if (loading) {
    return (
      <div className="flex h-[400px] items-center justify-center">
        <div className="text-sm text-muted-foreground">Loading dashboard data...</div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2 text-xs font-medium text-primary">
            <Sparkles className="size-3.5" />
            Welcome back
          </div>
          <h2 className="text-2xl font-bold tracking-tight text-foreground">
            Support overview
          </h2>
          <p className="text-sm text-muted-foreground">
            A live snapshot of your support desk from the tickets, messages and
            events.
          </p>
        </div>
        <Button
          onClick={() => onNavigate("tickets")}
          className="gap-1.5 self-start sm:self-auto"
        >
          Open tickets
          <ArrowUpRight className="size-4" />
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total tickets"
          value={totalTickets.toLocaleString()}
          icon={TicketIcon}
          chip="bg-blue-500/10 text-blue-600 dark:text-blue-400"
        />
        <StatCard
          label="Customers"
          value={customers.toLocaleString()}
          icon={Users}
          chip="bg-violet-500/10 text-violet-600 dark:text-violet-400"
        />
        <StatCard
          label="Active threads (24h)"
          value={activeThreads.toLocaleString()}
          icon={Clock}
          chip="bg-amber-500/10 text-amber-600 dark:text-amber-400"
        />
        <StatCard
          label="New tickets (24h)"
          value={newToday.toLocaleString()}
          icon={CheckCircle2}
          chip="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-start justify-between gap-4">
            <div>
              <CardTitle>Ticket volume</CardTitle>
              <CardDescription>New tickets created vs answered, per day.</CardDescription>
            </div>
            <div className="flex items-center gap-3 pt-1">
              <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <span className="size-2.5 rounded-full" style={{ backgroundColor: theme.blue }} />
                New
              </span>
              <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <span className="size-2.5 rounded-full" style={{ backgroundColor: "#0aac23" }} />
                Answered
              </span>
            </div>
          </CardHeader>
          <CardContent className="h-[320px] pl-1 pr-4">
            {chartData.every((d) => d.received === 0 && d.answered === 0) ? (
              <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                No ticket activity in the last 7 days.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="washTotal" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={theme.blue} stopOpacity={0.14} />
                      <stop offset="95%" stopColor={theme.blue} stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="washResolved" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#0aac23" stopOpacity={0.1} />
                      <stop offset="95%" stopColor="#0aac23" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="0" vertical={false} stroke={theme.grid} />
                  <XAxis axisLine={false} tickLine={false} dy={10} dataKey="name" tick={{ fill: theme.tick, fontSize: 12 }} />
                  <YAxis axisLine={false} tickLine={false} width={34} tick={{ fill: theme.tick, fontSize: 12 }} />
                  <ChartTip content={<ChartTooltip />} cursor={{ stroke: theme.axis }} />
                  <Area type="monotone" dataKey="received" name="new" stroke={theme.blue} strokeWidth={2} fill="url(#washTotal)" />
                  <Area type="monotone" dataKey="answered" name="answered" stroke="#0aac23" strokeWidth={2} fill="url(#washResolved)" />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <div className="flex flex-col gap-6">
          <StatusCompositionCard
            title="Tickets by status"
            unit="tickets"
            statusData={statusBreakdown}
          />
          <StatusCompositionCard
            title="Events by status"
            unit="events"
            statusData={eventBreakdown}
          />
        </div>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-start justify-between">
          <div>
            <CardTitle>Recent tickets</CardTitle>
            <CardDescription>The latest requests that need attention.</CardDescription>
          </div>
          <Button variant="outline" size="sm" onClick={() => onNavigate("tickets")}>
            View all
          </Button>
        </CardHeader>
        <CardContent>
          {recentTickets.length === 0 ? (
            <p className="text-sm text-muted-foreground">No tickets yet.</p>
          ) : (
            <div className="space-y-2">
              {recentTickets.map((ticket) => (
                <button
                  key={ticket.id}
                  onClick={() => onNavigate("tickets")}
                  className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl p-3 text-left ring-1 ring-border transition-colors hover:bg-muted/50"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-slate-100 to-slate-200 font-bold text-slate-600 dark:from-slate-700 dark:to-slate-800 dark:text-slate-200">
                      {ticket.customer_email[0]?.toUpperCase() ?? "?"}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-foreground">
                        {ticket.subject}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {ticket.customer_email} • {ticket.category ?? "General"}
                      </p>
                    </div>
                  </div>
                  <StatusBadge status={ticket.status} />
                </button>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

const NAV_ITEMS: { id: NavTarget; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "home", label: "Dashboard", icon: LayoutDashboard },
  { id: "tickets", label: "Tickets", icon: TicketIcon },
  { id: "knowledge-base", label: "Knowledge base", icon: BookOpenText },
  { id: "events", label: "Events", icon: Activity },
];

type SearchResult = {
  id: string;
  type: "ticket" | "entry";
  target: NavTarget;
  title: string;
  subtitle: string;
  status?: string;
};

function GlobalSearch({
  onOpenTicket,
  onNavigate,
}: {
  onOpenTicket?: (id: number) => void;
  onNavigate: (target: NavTarget) => void;
}) {
  const [query, setQuery] = useState("");
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    Promise.all([
      api<Ticket[]>("/tickets"),
      api<Entry[]>("/knowledge-base"),
    ]).then(([t, e]) => {
      setTickets(t);
      setEntries(e);
    });
  }, []);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (boxRef.current && !boxRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const q = query.trim().toLowerCase();
  const results: SearchResult[] = q
    ? [
        ...tickets
          .filter(
            (t) =>
              t.subject.toLowerCase().includes(q) ||
              t.customer_email.toLowerCase().includes(q) ||
              (t.category ?? "").toLowerCase().includes(q)
          )
          .map<SearchResult>((t) => ({
            id: `ticket-${t.id}`,
            type: "ticket",
            target: "tickets",
            title: t.subject,
            subtitle: `${t.customer_email} • ${t.category ?? "General"}`,
            status: t.status,
          })),
        ...entries
          .filter(
            (e) =>
              e.title.toLowerCase().includes(q) ||
              e.content.toLowerCase().includes(q) ||
              e.section.toLowerCase().includes(q)
          )
          .map<SearchResult>((e) => ({
            id: `entry-${e.id}`,
            type: "entry",
            target: "knowledge-base",
            title: e.title,
            subtitle: e.section,
          })),
      ].slice(0, 8)
    : [];

  function choose(result: SearchResult) {
    setQuery("");
    setOpen(false);
    if (result.type === "ticket" && onOpenTicket && result.target === "tickets") {
      onOpenTicket(Number(result.id.replace("ticket-", "")));
    } else {
      onNavigate(result.target);
    }
  }

  return (
    <div ref={boxRef} className="relative hidden w-72 md:block">
      <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        placeholder="Search tickets, knowledge base…"
        className="h-9 rounded-lg pl-9"
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen(false);
        }}
      />
      {open && q && (
        <div className="absolute top-full right-0 left-0 z-50 mt-2 overflow-hidden rounded-lg border border-border bg-popover shadow-xl">
          <div className="max-h-80 overflow-auto">
            {results.length === 0 ? (
              <p className="px-3 py-4 text-center text-sm text-muted-foreground">
                No results for “{query}”.
              </p>
            ) : (
              results.map((result) => (
                <button
                  key={result.id}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => choose(result)}
                  className="flex w-full cursor-pointer items-center justify-between gap-3 px-3 py-2.5 text-left transition-colors hover:bg-muted/60"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">
                      {result.title}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {result.subtitle}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {result.status && (
                      <StatusBadge status={result.status} />
                    )}
                    <span className="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
                      {result.type === "ticket" ? "Ticket" : "Doc"}
                    </span>
                    <ChevronRight className="size-3.5 text-muted-foreground" />
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function App({ setLoggedIn }: { setLoggedIn: (val: boolean) => void }) {
  const [activePage, setActivePage] = useState<NavTarget>("home");
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [selectedTicketId, setSelectedTicketId] = useState<number | null>(null);
  const historyRef = useRef<NavTarget[]>(["home"]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const { setTheme, theme } = useTheme();

  const canGoBack = historyIndex > 0;
  const canGoForward = historyIndex < historyRef.current.length - 1;

  function applyPage(target: NavTarget) {
    setActivePage(target);
    if (target !== "tickets") setSelectedTicketId(null);
  }

  function navigate(target: NavTarget) {
    const stack = historyRef.current;
    const top = stack[historyIndex];
    if (top !== target) {
      // Cut off any forward history, then record the new page.
      historyRef.current = stack.slice(0, historyIndex + 1).concat(target);
      setHistoryIndex(historyIndex + 1);
    }
    applyPage(target);
  }

  function goBack() {
    if (historyIndex <= 0) return;
    const next = historyIndex - 1;
    setHistoryIndex(next);
    applyPage(historyRef.current[next]);
  }

  function goForward() {
    const stack = historyRef.current;
    if (historyIndex >= stack.length - 1) return;
    const next = historyIndex + 1;
    setHistoryIndex(next);
    applyPage(stack[next]);
  }

  function openTicketFromSearch(ticketId: number) {
    navigate("tickets");
    setSelectedTicketId(ticketId);
  }

  function logOut() {
    logout();
    setLoggedIn(false);
  }

  return (
    <div className="flex h-svh bg-background">
      {/* Sidebar */}
      <aside
        className={cn(
          "relative z-20 flex flex-col justify-between overflow-hidden border-r border-slate-800 bg-slate-900 text-white transition-all duration-300 ease-in-out",
          isSidebarOpen ? "w-64" : "w-0"
        )}
      >
        <div className="flex min-w-64 flex-col p-4">
          <div className="flex items-center justify-between py-1 pr-1">
            <div className="flex items-center gap-2.5">
              <div className="flex size-8 items-center justify-center rounded-lg bg-gradient-to-br from-sky-400 to-blue-600 text-white">
                <Anchor className="size-4.5" />
              </div>
              <div className="flex flex-col">
                <span className="text-[15px] leading-tight font-bold">
                  Harbor &amp; Pine
                </span>
                <span className="text-[11px] font-medium text-slate-400">
                  Support desk
                </span>
              </div>
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setIsSidebarOpen(false)}
              className="text-slate-400 hover:bg-slate-800 hover:text-white"
              aria-label="Close menu"
            >
              <X className="size-4" />
            </Button>
          </div>

          <nav className="mt-8 space-y-1" aria-label="Main navigation">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
              const active = activePage === id;
              return (
                <Button
                  key={id}
                  variant={active ? "secondary" : "ghost"}
                  onClick={() => navigate(id)}
                  className={cn(
                    "w-full justify-start gap-3",
                    active
                      ? "bg-blue-600 text-white hover:bg-blue-700"
                      : "text-slate-300 hover:bg-slate-800 hover:text-white"
                  )}
                  aria-current={active ? "page" : undefined}
                >
                  <Icon className="size-4.5" />
                  {label}
                </Button>
              );
            })}
          </nav>
        </div>

        <div className="flex min-w-64 flex-col gap-3 border-t border-slate-800 p-4">
          <div className="flex items-center gap-3">
            <div className="flex size-9 items-center justify-center rounded-full bg-gradient-to-br from-emerald-400 to-teal-600 text-xs font-bold text-white">
              SA
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">Support admin</p>
              <p className="truncate text-[11px] text-slate-400">Harbor &amp; Pine</p>
            </div>
            <Tooltip label="Log out" side="right">
              <Button
                variant="ghost"
                size="icon"
                onClick={logOut}
                aria-label="Log out"
                className="text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <LogOut className="size-4" />
              </Button>
            </Tooltip>
          </div>
        </div>
      </aside>

      {/* Main column */}
      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 shrink-0 items-center justify-between gap-4 border-b bg-background px-5">
          <div className="flex items-center gap-3">
            {!isSidebarOpen && (
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setIsSidebarOpen(true)}
                aria-label="Open menu"
              >
                <Menu className="size-5" />
              </Button>
            )}
            <div className="flex items-center gap-0.5">
              <Tooltip label="Back" side="bottom">
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={goBack}
                  disabled={!canGoBack}
                  aria-label="Go back"
                  className="text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  <ChevronLeft className="size-4.5" />
                </Button>
              </Tooltip>
              <Tooltip label="Forward" side="bottom">
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={goForward}
                  disabled={!canGoForward}
                  aria-label="Go forward"
                  className="text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  <ChevronRight className="size-4.5" />
                </Button>
              </Tooltip>
            </div>
            <div className="hidden h-6 w-px bg-border sm:block" />
            <GlobalSearch onNavigate={navigate} onOpenTicket={openTicketFromSearch} />
          </div>

          <div className="flex items-center gap-1.5">
            <Tooltip label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"} side="bottom">
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
                aria-label="Toggle theme"
              >
                {theme === "dark" ? (
                  <Sun className="size-4.5" />
                ) : (
                  <Moon className="size-4.5" />
                )}
              </Button>
            </Tooltip>
            <Tooltip label="Activity (support events)" side="bottom">
              <Button
                variant="ghost"
                size="icon"
                onClick={() => navigate("events")}
                aria-label="View support events"
              >
                <Activity className="size-4.5 text-muted-foreground" />
              </Button>
            </Tooltip>
          </div>
        </header>

        <div className="app-scroll flex-1 overflow-auto">
          <div
            className={cn(
              "h-full p-5 md:p-8",
              activePage === "home"
                ? "bg-muted/40"
                : "bg-background"
            )}
          >
            {activePage === "home" && <DashboardHome onNavigate={navigate} />}
            {activePage === "tickets" && (
              <div className="h-full">
                <TicketsPage selectedTicketId={selectedTicketId} />
              </div>
            )}
            {activePage === "knowledge-base" && (
              <div className="h-full">
                <KnowledgeBasePage />
              </div>
            )}
            {activePage === "events" && (
              <div className="h-full">
                <EventsPage />
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
