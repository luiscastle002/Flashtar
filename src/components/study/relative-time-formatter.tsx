"use client";

import React, { useState, useEffect } from "react";
import { formatDistanceToNow } from "date-fns";

interface RelativeTimeFormatterProps {
  date: string;
}

function formatAbsoluteDate(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(date);
}

export function RelativeTimeFormatter({ date }: RelativeTimeFormatterProps) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const dateObj = new Date(date);

  // SSR / Hydration-safe fallback: render absolute formatted date
  if (!mounted) {
    return <span>Studied {formatAbsoluteDate(dateObj)}</span>;
  }

  // Client-side render: relative time
  try {
    const relativeTimeStr = formatDistanceToNow(dateObj, { addSuffix: true });
    return <span>Studied {relativeTimeStr}</span>;
  } catch {
    // Fallback if relative formatting fails
    return <span>Studied {formatAbsoluteDate(dateObj)}</span>;
  }
}
