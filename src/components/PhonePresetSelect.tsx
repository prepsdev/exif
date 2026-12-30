"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search, Smartphone, X } from "lucide-react";
import { PHONE_PRESETS, type PhonePreset } from "@/lib/phonePresets";

interface PhonePresetSelectProps {
  selectedId: string | null;
  onSelect: (preset: PhonePreset | null) => void;
}

export default function PhonePresetSelect({
  selectedId,
  onSelect,
}: PhonePresetSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const selectedPreset = useMemo(
    () => PHONE_PRESETS.find((p) => p.id === selectedId) ?? null,
    [selectedId]
  );

  const groupedPresets = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? PHONE_PRESETS.filter(
          (p) =>
            p.label.toLowerCase().includes(q) ||
            p.brand.toLowerCase().includes(q) ||
            p.model.toLowerCase().includes(q) ||
            p.make.toLowerCase().includes(q)
        )
      : PHONE_PRESETS;

    const groups = new Map<string, PhonePreset[]>();
    for (const preset of filtered) {
      const existing = groups.get(preset.brand) ?? [];
      existing.push(preset);
      groups.set(preset.brand, existing);
    }
    return Array.from(groups.entries());
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => searchInputRef.current?.focus(), 20);
    const handleClickOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <label className="block text-xs font-medium text-[#1E1B2E] mb-1.5">
        Phone Model Preset (auto-fill):
      </label>

      {/* Select2-style trigger */}
      <div className="relative flex items-center">
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg border-2 border-[#1E1B2E] bg-[#FFFDF9] text-left text-xs transition-all cursor-pointer ${
            open
              ? "shadow-[3px_3px_0px_#7C6BF0] border-[#7C6BF0]"
              : "shadow-[3px_3px_0px_#1E1B2E] hover:bg-[#F3EEFF]/50"
          }`}
        >
          <span className="flex items-center gap-2 min-w-0 truncate">
            <Smartphone className="w-4 h-4 text-[#7C6BF0] shrink-0" />
            {selectedPreset ? (
              <span className="truncate font-medium text-[#1E1B2E]">
                {selectedPreset.label}{" "}
                <span className="text-[#1E1B2E]/50 font-normal">
                  ({selectedPreset.model})
                </span>
              </span>
            ) : (
              <span className="text-[#1E1B2E]/50 truncate">
                Search iPhone, Samsung, Pixel, Xiaomi... (or fill manually below)
              </span>
            )}
          </span>
          <span className="flex items-center gap-1 shrink-0">
            {selectedPreset && (
              <span
                role="button"
                tabIndex={0}
                aria-label="Clear selected phone"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelect(null);
                  setQuery("");
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.stopPropagation();
                    e.preventDefault();
                    onSelect(null);
                    setQuery("");
                  }
                }}
                className="p-0.5 rounded hover:bg-[#1E1B2E]/10 text-[#1E1B2E]/60 hover:text-[#1E1B2E]"
              >
                <X className="w-3.5 h-3.5" />
              </span>
            )}
            <ChevronDown
              className={`w-4 h-4 text-[#1E1B2E]/70 transition-transform ${
                open ? "rotate-180" : ""
              }`}
            />
          </span>
        </button>
      </div>

      {/* Dropdown Panel */}
      {open && (
        <div className="absolute z-30 mt-2 w-full rounded-xl border-2 border-[#1E1B2E] bg-[#FFFDF9] shadow-[6px_6px_0px_#1E1B2E] overflow-hidden">
          {/* Search Bar inside dropdown (Select2 style) */}
          <div className="flex items-center gap-2 px-3 py-2.5 border-b-2 border-[#1E1B2E] bg-[#F3EEFF]/60">
            <Search className="w-3.5 h-3.5 text-[#7C6BF0] shrink-0" />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Type phone name or model (e.g. iPhone 16, S24, Pixel)..."
              className="w-full bg-transparent text-xs text-[#1E1B2E] placeholder:text-[#1E1B2E]/45 outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="text-[#1E1B2E]/50 hover:text-[#1E1B2E] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Options List */}
          <div className="max-h-60 overflow-y-auto py-1">
            {groupedPresets.length === 0 ? (
              <div className="px-3.5 py-4 text-center text-xs text-[#1E1B2E]/60">
                No phone matched &ldquo;{query}&rdquo;. You can enter Camera Make &amp;
                Model manually below.
              </div>
            ) : (
              groupedPresets.map(([brand, items]) => (
                <div key={brand}>
                  <div className="px-3.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#7C6BF0] bg-[#FAF7F2] border-y border-[#1E1B2E]/10 first:border-t-0">
                    {brand}
                  </div>
                  {items.map((preset) => {
                    const isSelected = preset.id === selectedId;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          onSelect(preset);
                          setOpen(false);
                          setQuery("");
                        }}
                        className={`w-full flex items-center justify-between gap-2 px-3.5 py-2 text-left text-xs transition-colors cursor-pointer ${
                          isSelected
                            ? "bg-[#7C6BF0] text-white"
                            : "text-[#1E1B2E] hover:bg-[#F3EEFF]"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-medium truncate">
                            {preset.label}
                          </div>
                          <div
                            className={`text-[10px] truncate ${
                              isSelected ? "text-white/80" : "text-[#1E1B2E]/55"
                            }`}
                          >
                            {preset.make} · {preset.model} · f/{preset.fNumber}
                          </div>
                        </div>
                        {isSelected && <Check className="w-4 h-4 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
