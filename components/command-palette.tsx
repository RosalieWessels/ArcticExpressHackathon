"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Clapperboard, CreditCard, Film, Handshake, House, Library, Lightbulb, Network, PlugZap, Store, UserRound } from "lucide-react";
import { api } from "@/components/api";
import {
  CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator, CommandShortcut,
} from "@/components/ui/command";
import type { Project } from "@/types";

const pages = [
  { href: "/dashboard", label: "Home", icon: House, keys: "G H" },
  { href: "/projects", label: "Projects", icon: Clapperboard, keys: "G P" },
  { href: "/content", label: "Content library", icon: Film, keys: "G C" },
  { href: "/ideas", label: "Ideas", icon: Lightbulb, keys: "G I" },
  { href: "/gaps", label: "Content gaps", icon: Network, keys: "G G" },
  { href: "/brands", label: "Brand deals", icon: Handshake, keys: "G B" },
  { href: "/library", label: "Style library", icon: Library, keys: "G S" },
];

const account = [
  { href: "/account#billing", label: "Buy credits", icon: CreditCard },
  { href: "/account", label: "Account", icon: UserRound },
  { href: "/account#connect-claude", label: "Connect Claude", icon: PlugZap },
  { href: "/marketplace", label: "Style marketplace", icon: Store },
];

/** ⌘K / Ctrl+K: jump to any page or project. Navigation only; it never changes data. */
export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  const [projects, setProjects] = useState<Project[]>();

  useEffect(() => {
    if (!open || projects) return;
    api<Project[]>("/api/projects").then(setProjects).catch(() => setProjects([]));
  }, [open, projects]);

  function go(href: string) {
    onOpenChange(false);
    router.push(href);
  }

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange} title="Go to" description="Jump to a page or a project" className="command-palette sm:max-w-xl" showCloseButton={false}>
      <CommandInput placeholder="Search pages and projects…" />
      <CommandList>
        <CommandEmpty>Nothing matches. Try a page name or a project title.</CommandEmpty>
        <CommandGroup heading="Pages">
          {pages.map(({ href, label, icon: Icon, keys }) => (
            <CommandItem key={href} value={label} onSelect={() => go(href)}>
              <Icon aria-hidden="true" />
              {label}
              <CommandShortcut>{keys}</CommandShortcut>
            </CommandItem>
          ))}
        </CommandGroup>
        {projects && projects.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading="Projects">
              {projects.slice(0, 12).map((project) => (
                <CommandItem key={project.id} value={`project ${project.title} ${project.id}`} onSelect={() => go(`/projects/${project.id}`)}>
                  <Clapperboard aria-hidden="true" />
                  <span className="truncate">{project.title}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}
        <CommandSeparator />
        <CommandGroup heading="Account">
          {account.map(({ href, label, icon: Icon }) => (
            <CommandItem key={label} value={label} onSelect={() => go(href)}>
              <Icon aria-hidden="true" />
              {label}
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}

/** Two-key "G then X" shortcuts, like Linear, for the pages above. Ignored while typing in a field. */
export function useGoShortcuts(onPalette: () => void) {
  const router = useRouter();
  useEffect(() => {
    let pendingG = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function onKey(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        onPalette();
        return;
      }
      const target = event.target as HTMLElement | null;
      if (event.metaKey || event.ctrlKey || event.altKey || !target) return;
      if (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      const key = event.key.toUpperCase();
      if (pendingG) {
        pendingG = false;
        clearTimeout(timer);
        const page = pages.find((entry) => entry.keys === `G ${key}`);
        if (page) router.push(page.href);
        return;
      }
      if (key === "G") {
        pendingG = true;
        timer = setTimeout(() => { pendingG = false; }, 900);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); clearTimeout(timer); };
  }, [router, onPalette]);
}
