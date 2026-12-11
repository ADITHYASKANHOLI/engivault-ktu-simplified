"use client";

import { useState } from "react";
import type { Material } from "@/types";
import { materialLink } from "@/lib/utils/material-link";

interface Props {
  subjectId: string;
  moduleId: string;
  lessonId: string;
  published?: boolean;
  disabled?: boolean;
  onSaved?: (materials: Material[]) => void | Promise<void>;
}

export function MaterialLinkForm({ subjectId, moduleId, lessonId, published, disabled, onSaved }: Props) {
  const [title, setTitle] = useState("");
  const [address, setAddress] = useState("");
  const [publish, setPublish] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function save() {
    const url = materialLink(address.trim());
    if (!url || title.trim().length < 2) {
      setMessage("Enter a title and a full HTTP or HTTPS link without login credentials.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/materials", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject_id: subjectId, module_id: moduleId, lesson_id: lessonId,
          title: title.trim(), external_url: url.href, published: published ?? publish,
        }),
      });
      const material = await response.json();
      if (!response.ok) throw new Error(material.error || "Could not save the link.");
      setTitle("");
      setAddress("");
      await onSaved?.([material]);
      setMessage("Material link saved.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save the link.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="rounded-xl border border-slate-200 bg-white p-4 text-sm dark:border-slate-700 dark:bg-slate-900">
      <summary className="cursor-pointer font-semibold text-emerald-700 dark:text-emerald-400">Add a material link</summary>
      <fieldset disabled={disabled || busy} className="mt-3 grid gap-3">
        <label>Material title
          <input value={title} maxLength={200} onChange={e => setTitle(e.target.value)}
            className="mt-1 block w-full rounded-lg border p-2" placeholder="e.g. Module 1 revision notes" />
        </label>
        <label>Web address
          <input type="url" value={address} maxLength={4096} onChange={e => setAddress(e.target.value)}
            className="mt-1 block w-full rounded-lg border p-2" placeholder="https://…" />
        </label>
        {published === undefined && <label className="flex items-center gap-2">
          <input type="checkbox" checked={publish} onChange={e => setPublish(e.target.checked)} /> Publish material
        </label>}
        <button type="button" disabled={!lessonId || !moduleId || !subjectId}
          onClick={save} className="min-h-11 justify-self-start rounded-lg bg-emerald-700 px-4 font-semibold text-white disabled:opacity-50">
          {busy ? "Saving…" : "Save material link"}
        </button>
      </fieldset>
      <p role="status" className="mt-1 text-xs">{message}</p>
    </details>
  );
}
