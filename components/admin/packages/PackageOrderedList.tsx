"use client";

import React from "react";
import { Reorder, useDragControls } from "motion/react";
import {
  GripVertical,
  ChevronUp,
  ChevronDown,
  Trash2,
  FileText,
  AlertTriangle,
  CheckCircle2,
} from "lucide-react";
import { Material } from "@/types";
import { cn, formatFileSize } from "@/lib/utils";

export interface OrderedPackageMaterialEntry {
  material: Material;
  ineligibleReason?: string | null;
}

interface PackageOrderedRowProps {
  entry: OrderedPackageMaterialEntry;
  index: number;
  total: number;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onRemove: () => void;
  disabled?: boolean;
}

function SortablePackageMaterialRow({
  entry,
  index,
  total,
  onMoveUp,
  onMoveDown,
  onRemove,
  disabled,
}: PackageOrderedRowProps) {
  const dragControls = useDragControls();
  const mat = entry.material;

  return (
    <Reorder.Item
      value={entry}
      id={mat.id}
      dragListener={false}
      dragControls={disabled ? undefined : dragControls}
      className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-3 shadow-2xs"
    >
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <div
          onPointerDown={(e) => {
            if (disabled) return;
            e.preventDefault();
            dragControls.start(e);
          }}
          role="button"
          tabIndex={0}
          aria-label={`Drag handle for ${mat.title}, position ${index + 1} of ${total}`}
          onKeyDown={(e) => {
            if (disabled) return;
            if (e.altKey && e.key === "ArrowUp") {
              e.preventDefault();
              onMoveUp();
            } else if (e.altKey && e.key === "ArrowDown") {
              e.preventDefault();
              onMoveDown();
            }
          }}
          className="p-1.5 rounded-lg text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 cursor-grab active:cursor-grabbing touch-none shrink-0"
          title="Drag to reorder"
        >
          <GripVertical className="w-4 h-4" />
        </div>

        <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 shrink-0">
          #{index + 1}
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <FileText className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
              {mat.title}
            </span>
            {mat.published && !entry.ineligibleReason ? (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="w-3 h-3" />
                Live
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-500/15 text-amber-700 dark:text-amber-400">
                <AlertTriangle className="w-3 h-3" />
                {entry.ineligibleReason || "Unpublished"}
              </span>
            )}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2">
            <span className="font-mono uppercase">{mat.material_type}</span>
            <span>•</span>
            <span>{mat.file_size ? formatFileSize(mat.file_size) : "Size unknown"}</span>
            {mat.module?.title && (
              <>
                <span>•</span>
                <span className="truncate max-w-[180px]">{mat.module.title}</span>
              </>
            )}
            {mat.lesson?.title && (
              <>
                <span>•</span>
                <span className="truncate max-w-[180px]">{mat.lesson.title}</span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Accessible Move Up / Down + Remove */}
      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          disabled={disabled || index === 0}
          onClick={onMoveUp}
          aria-label={`Move ${mat.title} up`}
          title="Move up"
          className={cn(
            "p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 min-h-[34px] min-w-[34px] flex items-center justify-center"
          )}
        >
          <ChevronUp className="w-4 h-4" />
        </button>

        <button
          type="button"
          disabled={disabled || index === total - 1}
          onClick={onMoveDown}
          aria-label={`Move ${mat.title} down`}
          title="Move down"
          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 min-h-[34px] min-w-[34px] flex items-center justify-center"
        >
          <ChevronDown className="w-4 h-4" />
        </button>

        <button
          type="button"
          disabled={disabled}
          onClick={onRemove}
          aria-label={`Remove ${mat.title} from package`}
          title="Remove from package (original material stays in FOLE)"
          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 min-h-[34px] min-w-[34px] flex items-center justify-center"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    </Reorder.Item>
  );
}

interface PackageOrderedListProps {
  items: OrderedPackageMaterialEntry[];
  onReorder: (nextItems: OrderedPackageMaterialEntry[]) => void;
  onRemove: (materialId: string) => void;
  disabled?: boolean;
}

export function PackageOrderedList({
  items,
  onReorder,
  onRemove,
  disabled = false,
}: PackageOrderedListProps) {
  const moveItem = (fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= items.length) return;
    const copy = [...items];
    const [moved] = copy.splice(fromIdx, 1);
    copy.splice(toIdx, 0, moved);
    onReorder(copy);
  };

  if (items.length === 0) {
    return (
      <div className="p-6 text-center rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-500 space-y-1">
        <p className="font-semibold text-slate-700 dark:text-slate-300">No materials in this package yet</p>
        <p>Select existing subject resources or upload new documents above to build your playlist.</p>
      </div>
    );
  }

  return (
    <Reorder.Group
      axis="y"
      values={items}
      onReorder={onReorder}
      className="space-y-2"
    >
      {items.map((entry, idx) => (
        <SortablePackageMaterialRow
          key={entry.material.id}
          entry={entry}
          index={idx}
          total={items.length}
          disabled={disabled}
          onMoveUp={() => moveItem(idx, idx - 1)}
          onMoveDown={() => moveItem(idx, idx + 1)}
          onRemove={() => onRemove(entry.material.id)}
        />
      ))}
    </Reorder.Group>
  );
}
