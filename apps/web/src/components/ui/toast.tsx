"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { cn } from "@/lib/utils";
import { IconCheck, IconX } from "./icons";

type Tone = "success" | "error" | "info";

interface ToastItem {
  id: number;
  title: string;
  description?: string;
  tone: Tone;
}

interface ToastContextValue {
  toast: (item: { title: string; description?: string; tone?: Tone }) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const TONE_STYLE: Record<Tone, string> = {
  success: "border-success/30 bg-success-soft text-success",
  error: "border-danger/30 bg-danger-soft text-danger",
  info: "border-info/30 bg-info-soft text-info",
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const toast = useCallback((item: { title: string; description?: string; tone?: Tone }) => {
    const id = Date.now() + Math.random();
    setItems((list) => [...list, { id, tone: item.tone ?? "success", title: item.title, description: item.description }]);
    window.setTimeout(() => {
      setItems((list) => list.filter((entry) => entry.id !== id));
    }, 4200);
  }, []);

  const value = useMemo(() => ({ toast }), [toast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2"
      >
        {items.map((item) => (
          <div
            key={item.id}
            className={cn(
              "pointer-events-auto flex items-start gap-2.5 rounded-xl border bg-card px-3.5 py-3 shadow-[0_8px_24px_rgba(23,24,28,0.12)]",
              TONE_STYLE[item.tone]
            )}
          >
            <span className="mt-0.5 shrink-0">
              {item.tone === "error" ? <IconX className="size-4" /> : <IconCheck className="size-4" />}
            </span>
            <span className="min-w-0">
              <span className="block text-[12.5px] font-extrabold text-ink">{item.title}</span>
              {item.description ? (
                <span className="mt-0.5 block text-[11.5px] font-medium text-ink-3">{item.description}</span>
              ) : null}
            </span>
            <button
              type="button"
              onClick={() => setItems((list) => list.filter((entry) => entry.id !== item.id))}
              aria-label="Dismiss notification"
              className="ml-auto shrink-0 rounded-full p-1 text-ink-4 transition-colors hover:bg-line-soft hover:text-ink"
            >
              <IconX className="size-3.5" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used inside ToastProvider");
  return context;
}
