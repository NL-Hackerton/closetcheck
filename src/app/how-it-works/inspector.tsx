"use client";

import { useEffect, useState } from "react";
import { type CallLog, subscribeCalls } from "@/lib/client/api";

export function Inspector() {
  const [logs, setLogs] = useState<CallLog[]>([]);
  useEffect(() => subscribeCalls(setLogs), []);
  return (
    <section className="mt-8 rounded-card border border-line bg-ink p-4 text-white" aria-label="API inspector">
      <h2 className="font-semibold">API inspector (this browser session)</h2>
      <p className="text-xs text-white/70">Run a check in “My closet” in this tab, then come back: every call to our routes is listed with status and timing.</p>
      {logs.length === 0 ? (
        <p className="mt-3 text-sm text-white/70">No calls yet.</p>
      ) : (
        <table className="mt-3 w-full text-left font-mono text-xs">
          <thead className="text-white/60">
            <tr><th className="py-1">time</th><th>call</th><th>status</th><th>ms</th><th>note</th></tr>
          </thead>
          <tbody>
            {logs.map((l, i) => (
              <tr key={i} className="border-t border-white/10">
                <td className="py-1">{new Date(l.at).toLocaleTimeString()}</td>
                <td>{l.method} {l.path}</td>
                <td className={l.status >= 400 ? "text-red-300" : "text-green-300"}>{l.status}</td>
                <td>{l.ms}</td>
                <td className="truncate">{l.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
