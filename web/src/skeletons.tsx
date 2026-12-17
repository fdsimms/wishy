import { Skeleton, SkeletonLine } from "./ui.tsx";

// What each screen looks like before its data arrives: the same blocks in the same places, built from
// the screens' own classes, so the page doesn't jump when the real thing appears. Each one also carries
// its screen's class (.home, .listpage), which is what sets how wide the page is on a big screen
// (styles.css, "Wider windows"). Heights are the real ones: a title is 33px, a line of hint text 21px.
// A line of text is a SkeletonLine, which keeps that height but draws only the letters' part of it.

/** The lists on the home screen. */
export function HomeListsSkeleton() {
  return (
    <div className="section" role="status" aria-label="Loading your lists">
      <SkeletonLine h={21} w="30%" />
      <Skeleton h={72} />
      <Skeleton h={72} />
    </div>
  );
}

/** The whole home screen, for before we even know who you are. Laid out like Home. */
export function HomeSkeleton() {
  return (
    <div className="home" role="status" aria-label="Loading Wishy">
      <div className="greeting">
        <SkeletonLine h={33} w="45%" />
      </div>
      <div className="home-grid">
        <div className="home-count">
          <Skeleton h={104} />
        </div>
        <div className="home-main">
          <HomeListsSkeleton />
        </div>
      </div>
    </div>
  );
}

/** A list: its title, the note under it, and a few items, laid out like ListScreen. */
export function ListSkeleton() {
  return (
    <div className="listpage" role="status" aria-label="Loading the list">
      <div className="pagehead">
        <div className="spacer">
          <SkeletonLine h={33} w="55%" />
          <div className="hint">
            <SkeletonLine h={21} w="35%" />
          </div>
        </div>
      </div>
      <div className="stack page-body">
        <Skeleton h={100} />
        <div className="items">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} h={56} />
          ))}
        </div>
      </div>
    </div>
  );
}

/** Your shopping: its title, the line under it, and a couple of people. */
export function ShoppingSkeleton() {
  return (
    <div role="status" aria-label="Loading your shopping">
      <SkeletonLine h={33} w="50%" />
      <div className="lede">
        <SkeletonLine h={21} />
        <SkeletonLine h={21} w="60%" />
      </div>
      <div className="stack page-body">
        <Skeleton h={160} />
        <Skeleton h={160} />
      </div>
    </div>
  );
}
