import type { ReactNode } from "react";

type IconName = "folder" | "sort" | "info" | "calendar" | "image" | "chevronRight" | "chevronDown" | "arrowRight";

export function Icon({ name, className = "" }: { name: IconName; className?: string }) {
  const paths: Record<IconName, ReactNode> = {
    folder: <path d="M3 7.5V5.75A1.75 1.75 0 0 1 4.75 4h4.1l2 2.25h8.4A1.75 1.75 0 0 1 21 8v10.25A1.75 1.75 0 0 1 19.25 20H4.75A1.75 1.75 0 0 1 3 18.25V7.5Zm0 1h18" />,
    sort: <><path d="M4 6h9M4 11h7M4 16h5M17 4v15m-3.5-3.5L17 19l3.5-3.5" /></>,
    info: <><circle cx="12" cy="12" r="9" /><path d="M12 10.5v5.5M12 7.5h.01" /></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4m10-4v4M3 10h18m-13 4h3m-3 3h3" /></>,
    image: <><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="8.5" cy="8.5" r="1.5" /><path d="m3 17 5.5-5 3.5 3 3.5-4L21 17" /></>,
    chevronRight: <path d="m9 5 7 7-7 7" />,
    chevronDown: <path d="m5 9 7 7 7-7" />,
    arrowRight: <path d="M4 12h16m-6-6 6 6-6 6" />,
  };

  return <svg className={className} viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{paths[name]}</svg>;
}
