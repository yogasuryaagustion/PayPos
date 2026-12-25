"use client";

import { useState } from "react";
import { Check, Copy, Send } from "lucide-react";

export function ShareSummary({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  async function copySummary() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <a
        href={`https://wa.me/?text=${encodeURIComponent(text)}`}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex h-10 items-center gap-2 rounded-full bg-[#25d366] px-4 text-[13px] font-semibold text-white shadow-[0_8px_18px_-10px_rgba(37,211,102,0.8)] transition hover:brightness-95"
      >
        <Send className="h-4 w-4" />
        Kirim via WhatsApp
      </a>
      <button
        type="button"
        onClick={copySummary}
        className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full border border-white/85 bg-white/55 px-4 text-[13px] font-semibold text-ios-label shadow-[0_8px_18px_-12px_rgba(60,80,150,0.45)] transition hover:bg-white/80"
      >
        {copied ? (
          <Check className="h-4 w-4 text-[#1f8f3f]" />
        ) : (
          <Copy className="h-4 w-4" />
        )}
        {copied ? "Tersalin" : "Salin ringkasan"}
      </button>
    </div>
  );
}
