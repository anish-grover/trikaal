"use client";

import { type ReactNode, useEffect } from "react";
import { startLive, useLive } from "@/lib/store";
import BootGate from "./BootGate";
import CommandPalette from "./CommandPalette";
import SignalDrawer from "./SignalDrawer";
import StatusBar from "./StatusBar";
import TopBar from "./TopBar";
import Watchlist from "./Watchlist";

export default function AppShell({ children }: { children: ReactNode }) {
  const phase = useLive((s) => s.status?.boot.phase);
  const connected = useLive((s) => s.connected);
  useEffect(() => {
    startLive();
    document.documentElement.dataset.theme = localStorage.getItem("trikaal-theme") || "light";
  }, []);

  if (phase !== "live") return <BootGate connected={connected} />;

  return (
    <div className="flex h-screen flex-col overflow-hidden">
      <div className="flex min-h-0 flex-1">
        <Watchlist />
        <div className="flex min-w-0 flex-1 flex-col">
          <TopBar />
          <main className="min-h-0 flex-1 overflow-y-auto">
            <div className="mx-auto max-w-[1360px] px-6 py-5">{children}</div>
          </main>
        </div>
      </div>
      <StatusBar />
      <SignalDrawer />
      <CommandPalette />
    </div>
  );
}
