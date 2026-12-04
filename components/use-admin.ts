"use client";

import { useEffect, useState } from "react";
import { api } from "@/components/api";

let access: Promise<boolean> | undefined;

/** Whether the signed-in user is an admin (ADMIN_EMAILS). Asked once per page load; the API checks again anyway. */
export function useAdmin() {
  const [admin, setAdmin] = useState(false);
  useEffect(() => {
    access ??= api<{ admin: boolean }>("/api/admin/access").then((result) => result.admin, () => {
      access = undefined;
      return false;
    });
    let live = true;
    access.then((value) => { if (live) setAdmin(value); });
    return () => { live = false; };
  }, []);
  return admin;
}
