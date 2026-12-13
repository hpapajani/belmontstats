import Image from "next/image";
import { schoolConfig } from "@/config/school.config";

/** Official Belmont Stats logo mark with a plain, single-weight wordmark. */
export function Logo({ size = 40 }: { size?: number }) {
  return (
    <span className="flex items-center gap-2">
      <Image
        src="/images/belmont-stats-logo.png"
        alt={`${schoolConfig.name} Stats Logo`}
        width={size}
        height={size}
        className="shrink-0 object-contain"
        priority
      />
      <span className="text-[1.0625rem] leading-tight font-extrabold tracking-tight">
        {schoolConfig.name} Stats
      </span>
    </span>
  );
}
