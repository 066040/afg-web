"use client";

import { useEffect, useState } from "react";
import { lightAt } from "@/lib/sun";

/** Live Ankara time. Also sets the page's ambient light from the real sun there. */
export default function AnkaraClock() {
  const [time, setTime] = useState("--:--");
  useEffect(() => {
    const fmt = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" });
    const tick = () => {
      const now = new Date();
      setTime(fmt.format(now));
      document.documentElement.dataset.light = lightAt(now);
    };
    const first = window.setTimeout(tick, 0);
    const id = window.setInterval(tick, 15000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, []);
  return <>ANKARA {time}</>;
}
