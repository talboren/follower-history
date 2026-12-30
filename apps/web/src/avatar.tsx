import { useState } from "react";

/** Falls back to the first letter when there is no picture or it does not load. */
export function Avatar({ name, url, size }: { name: string; url: string | null; size: number }) {
  const [failed, setFailed] = useState<string | null>(null);
  const isSafe = url?.startsWith("https://") && url !== failed;
  return (
    <span className="avatar" style={{ width: size, height: size }} aria-hidden="true">
      {isSafe && url ? (
        <img
          src={url}
          alt=""
          width={size}
          height={size}
          referrerPolicy="no-referrer"
          onError={() => setFailed(url)}
        />
      ) : (
        ([...name.trim()][0] ?? "?").toUpperCase()
      )}
    </span>
  );
}
