"use client";

import React, { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";

export interface CopyButtonProps {
  value: string;
  label: string;
  size?: number;
}

export function CopyButton({ value, label, size = 13 }: CopyButtonProps) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  async function handleCopy() {
    if (!value) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      } else {
        const el = document.createElement("textarea");
        el.value = value;
        el.setAttribute("readonly", "");
        el.style.position = "fixed";
        el.style.opacity = "0";
        document.body.appendChild(el);
        el.select();
        document.execCommand("copy");
        document.body.removeChild(el);
      }
      setCopied(true);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => {
        setCopied(false);
        timerRef.current = null;
      }, 1500);
    } catch {
      // Clipboard blocked in restricted context; ignore silently
    }
  }

  return (
    <button
      type="button"
      className="sv-copy-btn"
      aria-label={copied ? `Đã sao chép ${label}` : `Sao chép ${label}`}
      title={copied ? "Đã sao chép" : `Sao chép ${label}`}
      onClick={() => void handleCopy()}
    >
      {copied ? (
        <Check
          size={size}
          strokeWidth={2}
          style={{ color: "var(--color-text-success)" }}
          aria-hidden="true"
        />
      ) : (
        <Copy size={size} strokeWidth={1.75} aria-hidden="true" />
      )}
    </button>
  );
}
