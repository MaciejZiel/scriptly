import { useEffect, useState } from "react";

import { type Access, getAccess } from "@/lib/api";

/** null until the backend has answered; write controls stay hidden until then. If it cannot be
 * reached, the usual local app is assumed and the "backend down" screen takes over anyway. */
export function useAccess(): Access | null {
  const [access, setAccess] = useState<Access | null>(null);

  useEffect(() => {
    let cancelled = false;
    getAccess()
      .then((value) => !cancelled && setAccess(value))
      .catch(() => !cancelled && setAccess({ publicMode: false, canWrite: true }));
    return () => {
      cancelled = true;
    };
  }, []);

  return access;
}
