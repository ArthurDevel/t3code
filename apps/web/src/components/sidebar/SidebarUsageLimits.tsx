// Fork: a compact usage limits card at the top of the sidebar, one line per machine.
import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentPresentationWithProviders as EnvironmentPresentation } from "@t3tools/client-runtime/state/presentation";
import { refreshUsageLimits } from "@t3tools/client-runtime/state/usage";
import type { EnvironmentId, ServerProviderUsageWindow } from "@t3tools/contracts";
import { resetCountdown } from "@t3tools/shared/usageLimits";
import { formatResetsIn } from "@t3tools/shared/usageLimitsCopy";
import { useGT, useMessages } from "gt-react";
import * as Schema from "effect/Schema";
import { useEffect, useRef, useState } from "react";

import { useLocalStorage } from "../../hooks/useLocalStorage";
import { useStableCallback } from "../../hooks/useStableCallback";
import { cn } from "../../lib/utils";
import { environmentPresentations } from "../../state/presentation";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { RefreshIcon } from "../ui/refresh-icon";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

const REFRESH_EVERY_MS = 15 * 60_000;
const PROVIDER_KEY = "t3code:fork:sidebar-limits:provider";
const WINDOW_KEY = "t3code:fork:sidebar-limits:window";
const ProviderSchema = Schema.Literals(["claude", "codex"]);
const WindowSchema = Schema.Literals(["session", "weekly"]);
type LimitsProvider = typeof ProviderSchema.Type;

const DRIVER: Record<LimitsProvider, string> = { claude: "claudeAgent", codex: "codex" };

type LimitsLine =
  | { readonly kind: "window"; readonly window: ServerProviderUsageWindow }
  | { readonly kind: "error"; readonly short: string; readonly detail: string };

function resolveLine(
  presentation: EnvironmentPresentation,
  driver: string,
  windowKind: ServerProviderUsageWindow["kind"],
  copy: {
    readonly offline: string;
    readonly notInstalled: string;
    readonly needsAccess: string;
    readonly unavailable: string;
    readonly noLimit: string;
  },
): LimitsLine {
  if (presentation.connection.phase !== "connected" || presentation.serverConfig === null) {
    return {
      kind: "error",
      short: copy.offline,
      detail: presentation.connection.error ?? copy.offline,
    };
  }
  const providers = presentation.serverConfig.providers.filter(
    (provider) => provider.driver === driver,
  );
  if (providers.length === 0) {
    return { kind: "error", short: copy.notInstalled, detail: copy.notInstalled };
  }
  for (const provider of providers) {
    const window = provider.usageLimits?.windows.find(
      (candidate) => candidate.kind === windowKind && candidate.modelIds === undefined,
    );
    if (window) return { kind: "window", window };
  }
  const limits = providers.find((provider) => provider.usageLimits)?.usageLimits;
  if (limits?.needsUsageAccess) {
    return { kind: "error", short: copy.needsAccess, detail: copy.needsAccess };
  }
  if (limits?.unavailable) {
    return {
      kind: "error",
      short: copy.unavailable,
      detail: limits.unavailable.message ?? copy.unavailable,
    };
  }
  return { kind: "error", short: copy.noLimit, detail: copy.noLimit };
}

function percentClassName(usedPercent: number) {
  if (usedPercent >= 80) return "text-destructive";
  if (usedPercent >= 50) return "text-warning";
  return "text-success";
}

function Segment<T extends string>(props: {
  readonly value: T;
  readonly options: ReadonlyArray<{ readonly value: T; readonly label: string }>;
  readonly onChange: (value: T) => void;
}) {
  return (
    <span className="inline-flex gap-0.5 rounded-md bg-muted p-0.5">
      {props.options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => props.onChange(option.value)}
          className={cn(
            "cursor-pointer rounded-sm px-2 py-px text-2xs text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
            props.value === option.value && "bg-background text-foreground shadow-xs",
          )}
        >
          {option.label}
        </button>
      ))}
    </span>
  );
}

export function SidebarUsageLimits() {
  const gt = useGT();
  const messages = useMessages();
  const presentations = useAtomValue(environmentPresentations.presentationsWithProvidersAtom);
  const refreshProviders = useAtomCommand(serverEnvironment.refreshProviders, {
    reportFailure: false,
  });
  const [provider, setProvider] = useLocalStorage<LimitsProvider, LimitsProvider>(
    PROVIDER_KEY,
    "claude",
    ProviderSchema,
  );
  const [claudeWindow, setClaudeWindow] = useLocalStorage<
    typeof WindowSchema.Type,
    typeof WindowSchema.Type
  >(WINDOW_KEY, "session", WindowSchema);
  const [now, setNow] = useState(() => Date.now());
  const [refreshing, setRefreshing] = useState(false);
  const [checkedAt, setCheckedAt] = useState<number | null>(null);

  // `only` limits the refresh to some machines, such as ones whose shown window just reset.
  const refresh = useStableCallback(async (automatic: boolean, only?: ReadonlySet<string>) => {
    setRefreshing(true);
    await Promise.allSettled(
      Array.from(presentations, ([environmentId, presentation]) =>
        presentation.connection.phase === "connected" &&
        presentation.serverConfig !== null &&
        (only === undefined || only.has(environmentId))
          ? refreshUsageLimits(
              environmentId,
              () =>
                refreshProviders({ environmentId, input: { limitsOnly: true, fresh: !automatic } }),
              automatic,
            )
          : undefined,
      ),
    );
    setRefreshing(false);
    setCheckedAt(Date.now());
    setNow(Date.now());
  });

  // Refresh on open and every 15 minutes; tick each minute so reset countdowns stay current.
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- subscribes to timers: refreshes limits from the machines on mount and every 15 minutes
  useEffect(() => {
    void refresh(true);
    const refreshTimer = setInterval(() => void refresh(true), REFRESH_EVERY_MS);
    const clockTimer = setInterval(() => setNow(Date.now()), 60_000);
    return () => {
      clearInterval(refreshTimer);
      clearInterval(clockTimer);
    };
  }, [refresh]);

  const windowKind = provider === "codex" ? "weekly" : claudeWindow;
  const copy = {
    offline: gt`Offline`,
    notInstalled: provider === "codex" ? gt`No Codex here` : gt`No Claude here`,
    needsAccess: gt`Needs usage access`,
    unavailable: gt`Unavailable`,
    noLimit: gt`No limits returned`,
  };
  const minutesAgo =
    checkedAt === null ? null : Math.max(0, Math.round((now - checkedAt) / 60_000));
  const lines = Array.from(presentations)
    .filter(([, presentation]) => presentation.entry.enabled)
    .map(([id, presentation]) => ({
      id: id as EnvironmentId,
      label: presentation.entry.target.label,
      line: resolveLine(presentation, DRIVER[provider], windowKind, copy),
    }))
    .map((entry) => ({
      ...entry,
      // The reading is from before the window reset, so its percentage is out of date.
      justReset:
        entry.line.kind === "window" && resetCountdown(entry.line.window, now)?.kind === "now",
    }));
  // Each reset is fetched again once, so a machine that keeps the old reading cannot loop.
  const resetKeys = lines.flatMap((entry) =>
    entry.justReset && entry.line.kind === "window"
      ? [`${entry.id}\u0000${entry.line.window.id}\u0000${entry.line.window.resetsAt ?? ""}`]
      : [],
  );
  const resetKey = resetKeys.join("\n");
  const fetchedResetsRef = useRef(new Set<string>());
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- fetches a machine's limits again as soon as its shown window passes its reset time
  useEffect(() => {
    if (resetKey === "") return;
    const keys = resetKey.split("\n").filter((key) => !fetchedResetsRef.current.has(key));
    if (keys.length === 0) return;
    for (const key of keys) fetchedResetsRef.current.add(key);
    void refresh(false, new Set(keys.map((key) => key.split("\u0000")[0]!)));
  }, [resetKey, refresh]);

  return (
    <div
      data-sidebar-usage-limits
      className="mx-2 mb-1 rounded-lg border border-border/70 px-2 py-1.5 text-xs"
    >
      <div className="mb-1 flex items-center gap-1.5">
        <Segment
          value={provider}
          options={[
            { value: "claude", label: "Claude" },
            { value: "codex", label: "Codex" },
          ]}
          onChange={setProvider}
        />
        {provider === "claude" ? (
          <Segment
            value={claudeWindow}
            options={[
              { value: "session", label: "5h" },
              { value: "weekly", label: gt`Week` },
            ]}
            onChange={setClaudeWindow}
          />
        ) : null}
        <button
          type="button"
          aria-label={gt`Refresh usage limits`}
          disabled={refreshing}
          onClick={() => void refresh(false)}
          className="ms-auto inline-flex cursor-pointer items-center gap-1 rounded-sm px-1 py-0.5 text-3xs text-muted-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:cursor-default"
        >
          <RefreshIcon refreshing={refreshing} className="size-3" />
          {refreshing
            ? "…"
            : minutesAgo === null
              ? ""
              : minutesAgo === 0
                ? gt`now`
                : `${minutesAgo}m`}
        </button>
      </div>
      {lines.map(({ id, label, line, justReset }) => (
        <div key={id} className="flex items-baseline gap-2 py-0.5">
          <span className="min-w-0 flex-1 truncate">{label}</span>
          {line.kind === "window" ? (
            <>
              <span className="shrink-0 text-3xs text-muted-foreground">
                {justReset ? gt`just reset` : (formatResetsIn(line.window, now, messages) ?? "")}
              </span>
              <span
                className={cn(
                  "w-9 shrink-0 text-right font-mono font-semibold",
                  justReset
                    ? "text-muted-foreground/60"
                    : percentClassName(line.window.usedPercent),
                )}
              >
                {Math.round(line.window.usedPercent)}%
              </span>
            </>
          ) : (
            <>
              <Tooltip>
                <TooltipTrigger
                  render={<span className="shrink-0 truncate text-3xs text-destructive" />}
                >
                  {line.short}
                </TooltipTrigger>
                <TooltipPopup side="right">{line.detail}</TooltipPopup>
              </Tooltip>
              <span className="w-9 shrink-0 text-right text-muted-foreground">-</span>
            </>
          )}
        </div>
      ))}
    </div>
  );
}
