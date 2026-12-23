export function convertUnixToTime(timestamp: number) {
  const date = new Date(timestamp);
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const ampm = hours >= 12 ? "PM" : "AM";
  const formattedHours = (hours % 12 || 12).toString().padStart(2, "0");
  const formattedMinutes = minutes.toString().padStart(2, "0");
  return `${formattedHours}:${formattedMinutes} ${ampm}`;
}

export function getCurrentSeason() {
  const now = new Date();
  const month = now.getMonth() + 1; // getMonth() returns 0-based index

  switch (month) {
    case 12:
    case 1:
    case 2:
      return "WINTER";
    case 3:
    case 4:
    case 5:
      return "SPRING";
    case 6:
    case 7:
    case 8:
      return "SUMMER";
    case 9:
    case 10:
    case 11:
      return "FALL";
    default:
      return "UNKNOWN SEASON";
  }
}

export function convertSecondsToTime(sec: number) {
  let days = Math.floor(sec / (3600 * 24));
  let hours = Math.floor((sec % (3600 * 24)) / 3600);
  let minutes = Math.floor((sec % 3600) / 60);
  let seconds = Math.floor(sec % 60);

  let time = "";

  if (days > 0) {
    time += `${days}d `;
  }

  if (hours > 0) {
    time += `${hours}h `;
  }

  if (minutes > 0) {
    time += `${minutes}m `;
  }

  if (days <= 0) {
    time += `${seconds}s `;
  }

  return time.trim();
}

// Convert a timestamp to a clock label. French uses the 24-hour clock; English
// keeps 12-hour AM/PM.
export const timeStamptoAMPM = (
  timestamp: number | string,
  lang: string = "en",
) => {
  const date = new Date(Number(timestamp) * 1000);
  const minutes = date.getMinutes().toString().padStart(2, "0");
  if (lang === "fr") {
    return `${date.getHours().toString().padStart(2, "0")}:${minutes}`;
  }
  const hours = date.getHours();
  const ampm = hours >= 12 ? "PM" : "AM";
  const formattedHours = hours % 12 || 12; // 12-hour format
  return `${formattedHours}:${minutes} ${ampm}`;
};

export const timeStamptoHour = (timestamp: number, lang: string = "en") => {
  const currentTime = new Date().getTime() / 1000;
  const fr = lang === "fr";
  // French uses the 24-hour clock; English keeps 12-hour AM/PM.
  const formattedTime = new Date(timestamp * 1000).toLocaleTimeString(
    fr ? "fr-FR" : undefined,
    { hour: "numeric", minute: "numeric", hour12: !fr }
  );
  const aired = timestamp <= currentTime;
  if (fr) return `${aired ? "diffusé à" : "diffusion à"} ${formattedTime}`;
  return `${aired ? "aired" : "airing"} at ${formattedTime}`;
};

export function unixTimestampToRelativeTime(unixTimestamp: number) {
  const now = Math.floor(Date.now() / 1000); // Current Unix timestamp in seconds
  let secondsDifference = now - unixTimestamp;

  const intervals = [
    { label: "year", seconds: 31536000 },
    { label: "month", seconds: 2592000 },
    { label: "week", seconds: 604800 },
    { label: "day", seconds: 86400 },
    { label: "hour", seconds: 3600 },
    { label: "minute", seconds: 60 },
    { label: "second", seconds: 1 },
  ];

  const isFuture = secondsDifference < 0;
  secondsDifference = Math.abs(secondsDifference);

  for (const interval of intervals) {
    const count = Math.floor(secondsDifference / interval.seconds);
    if (count >= 1) {
      const label = count === 1 ? interval.label : `${interval.label}s`;
      return isFuture ? `${count} ${label} from now` : `${count} ${label} ago`;
    }
  }

  return "just now";
}

/**
 * Compact countdown: always the two largest meaningful units ("3d 5h",
 * "5h 20m"). Distinct from convertSecondsToTime above, which is verbose and
 * goes down to seconds — the home carousel deliberately wants the short form.
 * These two lived under the SAME name in two files, which is how you end up
 * "fixing" one and silently changing the other.
 */
/** « 5 j 22 h », « 23 h 53 », « 12 min » : la meme duree, dans la langue du site. */
export function formatCountdownCourt(sec: number, lang: string) {
  if (!lang.startsWith("fr")) return formatCountdownCompact(sec);
  const j = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (j) return `${j} j ${h} h`;
  return h ? `${h} h ${String(m).padStart(2, "0")}` : `${m} min`;
}

export function formatCountdownCompact(sec: number) {
  const days = Math.floor(sec / (3600 * 24));
  const hours = Math.floor((sec % (3600 * 24)) / 3600);
  const minutes = Math.floor((sec % 3600) / 60);

  return (days > 0 ? `${days}d ${hours}h` : `${hours}h ${minutes}m`).trim();
}
