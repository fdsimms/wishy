import type { ReactNode } from "react";
import { Skeleton } from "./ui.tsx";

// What each screen looks like before its data arrives: the same blocks in the same places, so the page
// doesn't jump when the real thing appears.

const Loading = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="stack" role="status" aria-label={label} style={{ gap: 16 }}>
    {children}
  </div>
);

/** The lists on the home screen. */
export function HomeListsSkeleton() {
  return (
    <div className="section" role="status" aria-label="Loading your lists">
      <Skeleton h={24} w="50%" />
      <Skeleton h={80} />
      <Skeleton h={80} />
    </div>
  );
}

/** The whole home screen, for before we even know who you are. */
export function HomeSkeleton() {
  return (
    <Loading label="Loading Wishy">
      <Skeleton h={36} w="45%" />
      <Skeleton h={104} />
      <HomeListsSkeleton />
    </Loading>
  );
}

/** A list: its title, the note under it, and a few items. */
export function ListSkeleton() {
  return (
    <Loading label="Loading the list">
      <Skeleton h={36} w="55%" />
      <Skeleton h={72} />
      <Skeleton h={112} />
      <Skeleton h={112} />
      <Skeleton h={112} />
    </Loading>
  );
}

export function ShoppingSkeleton() {
  return (
    <Loading label="Loading your shopping">
      <Skeleton h={36} w="50%" />
      <Skeleton h={200} />
      <Skeleton h={200} />
    </Loading>
  );
}
