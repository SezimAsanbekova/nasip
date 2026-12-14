import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

function Base({ children, ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      {children}
    </svg>
  );
}

export const ShieldCheckIcon = (p: IconProps) => (
  <Base {...p}><path d="M12 3 5 6v5c0 4.5 3 8.3 7 9.9 4-1.6 7-5.4 7-9.9V6l-7-3Z" /><path d="m9 12 2 2 4-4" /></Base>
);
export const EyeOffIcon = (p: IconProps) => (
  <Base {...p}><path d="M3 3l18 18" /><path d="M10.6 5.1A10 10 0 0 1 12 5c5 0 9 4.5 10 7a13 13 0 0 1-2.6 3.6M6.6 6.6C4.4 8 2.8 10.1 2 12c1 2.5 5 7 10 7 1.7 0 3.3-.5 4.6-1.3" /><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" /></Base>
);
export const FlagIcon = (p: IconProps) => (
  <Base {...p}><path d="M5 21V4" /><path d="M5 4h11l-2 4 2 4H5" /></Base>
);
export const BanIcon = (p: IconProps) => (
  <Base {...p}><circle cx="12" cy="12" r="9" /><path d="m5.6 5.6 12.8 12.8" /></Base>
);
export const LockIcon = (p: IconProps) => (
  <Base {...p}><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></Base>
);
export const HourglassIcon = (p: IconProps) => (
  <Base {...p}><path d="M6 3h12M6 21h12M7 3c0 4 5 5 5 9s-5 5-5 9M17 3c0 4-5 5-5 9s5 5 5 9" /></Base>
);
export const CheckIcon = (p: IconProps) => (
  <Base {...p}><path d="m5 12 4.5 4.5L19 7" /></Base>
);
export const RingsIcon = (p: IconProps) => (
  <Base {...p}><circle cx="9" cy="14" r="5" /><circle cx="15" cy="14" r="5" /><path d="m10 5 2-2 2 2" /></Base>
);
export const HomeIcon = (p: IconProps) => (
  <Base {...p}><path d="M3 11 12 4l9 7" /><path d="M5 10v10h14V10" /><path d="M10 20v-5h4v5" /></Base>
);
export const SparkIcon = (p: IconProps) => (
  <Base {...p}><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6" /></Base>
);
export const ArrowRightIcon = (p: IconProps) => (
  <Base {...p}><path d="M5 12h14M13 6l6 6-6 6" /></Base>
);
export const PlusIcon = (p: IconProps) => (
  <Base {...p}><path d="M12 5v14M5 12h14" /></Base>
);
export const XIcon = (p: IconProps) => (
  <Base {...p}><path d="M18 6 6 18M6 6l12 12" /></Base>
);
export const HeartIcon = (p: IconProps) => (
  <Base {...p}><path d="M12 20.5s-7.5-4.6-9.2-9.4C1.6 7.6 3.9 4.5 7.2 4.5c2 0 3.6 1.1 4.8 2.8 1.2-1.7 2.8-2.8 4.8-2.8 3.3 0 5.6 3.1 4.4 6.6-1.7 4.8-9.2 9.4-9.2 9.4Z" /></Base>
);
export const CrescentIcon = (p: IconProps) => (
  <Base {...p}><path d="M15.5 19.5A8 8 0 1 1 13 4a6.5 6.5 0 0 0 2.5 15.5Z" /><path d="m18.5 5 .6 1.5 1.6.1-1.2 1 .4 1.6-1.4-.9-1.4.9.4-1.6-1.2-1 1.6-.1Z" fill="currentColor" strokeWidth="1" /></Base>
);
export const PlayIcon = (p: IconProps) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...p}><path d="M8 5.5v13a1 1 0 0 0 1.5.9l10.2-6.5a1 1 0 0 0 0-1.7L9.5 4.6A1 1 0 0 0 8 5.5Z" /></svg>
);
export const EyeIcon = (p: IconProps) => (
  <Base {...p}><path d="M2 12c1-2.5 5-7 10-7s9 4.5 10 7c-1 2.5-5 7-10 7S3 14.5 2 12Z" /><circle cx="12" cy="12" r="3" /></Base>
);
export const LogoutIcon = (p: IconProps) => (
  <Base {...p}><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" /><path d="M10 17l-5-5 5-5" /><path d="M5 12h11" /></Base>
);
export const UsersIcon = (p: IconProps) => (
  <Base {...p}><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.6-3.4 3.2-5.5 6.5-5.5s5.9 2.1 6.5 5.5" /><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.8c2 .7 3.2 2.5 3.5 5.2" /></Base>
);
export const UserPlusIcon = (p: IconProps) => (
  <Base {...p}><circle cx="10" cy="8" r="3.5" /><path d="M3.5 20c.6-3.4 3.2-5.5 6.5-5.5 1.6 0 3 .5 4.1 1.3" /><path d="M19 14v6M16 17h6" /></Base>
);
export const AlertIcon = (p: IconProps) => (
  <Base {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7.5v5" /><path d="M12 16.2v.3" /></Base>
);
export const ChartIcon = (p: IconProps) => (
  <Base {...p}><path d="M4 20V4" /><path d="M4 20h16" /><path d="m7 15 4-4 3 3 5-6" /></Base>
);
export const WalletIcon = (p: IconProps) => (
  <Base {...p}><path d="M4 7a2 2 0 0 1 2-2h11v4" /><path d="M4 7v11a2 2 0 0 0 2 2h13V9H6a2 2 0 0 1-2-2Z" /><circle cx="15.5" cy="14.5" r="1" fill="currentColor" stroke="none" /></Base>
);
export const GearIcon = (p: IconProps) => (
  <Base {...p}><circle cx="12" cy="12" r="3" /><path d="M12 2.5v2.2M12 19.3v2.2M4.6 4.6l1.6 1.6M17.8 17.8l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.6 19.4l1.6-1.6M17.8 6.2l1.6-1.6" /></Base>
);
export const DocumentIcon = (p: IconProps) => (
  <Base {...p}><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z" /><path d="M14 3v5h5M9 13h6M9 17h4" /></Base>
);
export const ListIcon = (p: IconProps) => (
  <Base {...p}><path d="M9 6h11M9 12h11M9 18h11" /><circle cx="4.5" cy="6" r="1" fill="currentColor" stroke="none" /><circle cx="4.5" cy="12" r="1" fill="currentColor" stroke="none" /><circle cx="4.5" cy="18" r="1" fill="currentColor" stroke="none" /></Base>
);
export const ArrowUpIcon = (p: IconProps) => (
  <Base {...p}><path d="M12 19V5M6 11l6-6 6 6" /></Base>
);
export const ArrowDownIcon = (p: IconProps) => (
  <Base {...p}><path d="M12 5v14M6 13l6 6 6-6" /></Base>
);
