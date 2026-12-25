import { Skeleton, SkeletonLine } from "./ui.tsx";

// What each screen looks like before its data arrives: the same blocks in the same places, built from
// the screens' own classes, so the page doesn't jump when the real thing appears. A line of text is a
// SkeletonLine, which keeps the line's height but draws only the letters' part of it.
// index.html has Home's written out, for before the app has started.

/** The countdown and the line of gifts at the top of Home. */
export function HeroSkeleton() {
  return (
    <div className="hero">
      <div>
        <SkeletonLine h={40} w="80%" />
        <SkeletonLine h={40} w="50%" />
      </div>
      <div className="herolink">
        <Skeleton h={38} w={210} />
        <SkeletonLine h={23} w="55%" />
      </div>
    </div>
  );
}

/** The people on Home. */
export function PeopleSkeleton() {
  return (
    <div className="people" role="status" aria-label="Loading everyone's lists">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="person">
          <Skeleton h={104} r={6} />
          <SkeletonLine h={21} w="70%" />
        </div>
      ))}
    </div>
  );
}

/** The whole home screen, for before we even know who you are. Laid out like Home. */
export function HomeSkeleton() {
  return (
    <div className="home">
      <HeroSkeleton />
      <div className="home-main">
        <PeopleSkeleton />
      </div>
    </div>
  );
}

const Rows = ({ n = 5 }: { n?: number }) => (
  <>
    {Array.from({ length: n }, (_, i) => (
      <div key={i} className="wish">
        <Skeleton h={52} w={52} />
        <div className="wish-t">
          <SkeletonLine h={23} w="55%" />
          <SkeletonLine h={20} w="35%" />
        </div>
      </div>
    ))}
  </>
);

/** A list: the paper at the top, and a few wishes, laid out like ListScreen. */
export function ListSkeleton() {
  return (
    <div className="listpage" role="status" aria-label="Loading the list">
      <div className="paperhead">
        <span className="paperhead-in skeleton" />
      </div>
      <div className="listbody">
        <div className="items">
          <Rows />
        </div>
      </div>
    </div>
  );
}

/** Shopping: its title, what you've spent, and someone's gifts. */
export function ShoppingSkeleton() {
  return (
    <div role="status" aria-label="Loading your shopping">
      <div className="titlehead">
        <SkeletonLine h={40} w="55%" />
        <SkeletonLine h={23} w="60%" />
      </div>
      <SkeletonLine h={35} w="70%" />
      <div className="paperbar skeleton" />
      <Skeleton h={64} r={6} />
      <Rows n={3} />
    </div>
  );
}

/** Groups and sharing: a group, and the people in it. */
export function GroupsSkeleton() {
  return (
    <div className="narrowpage" role="status" aria-label="Loading your groups">
      <div className="backhead">
        <SkeletonLine h={44} w="65%" />
      </div>
      <div className="stack">
        <SkeletonLine h={24} w="30%" />
        <Skeleton h={50} />
      </div>
    </div>
  );
}

/** Gift cards and vouchers: its title, and a few rows. */
export function CardsSkeleton() {
  return (
    <div className="narrowpage" role="status" aria-label="Loading your gift cards and vouchers">
      <div className="backhead">
        <SkeletonLine h={44} w="65%" />
      </div>
      <Rows />
    </div>
  );
}

/** Plans: its title, and a plan or two. */
export function PlansSkeleton() {
  return (
    <div className="narrowpage" role="status" aria-label="Loading your plans">
      <div className="titlehead">
        <SkeletonLine h={40} w="35%" />
        <SkeletonLine h={23} w="70%" />
      </div>
      <div className="plantiles">
        <div className="plantile">
          <Skeleton h={128} r={6} />
          <SkeletonLine h={21} w="50%" />
        </div>
      </div>
    </div>
  );
}

/** One plan: the papers at the top, and a few things on its list. */
export function PlanSkeleton() {
  return (
    <div className="planpage" role="status" aria-label="Loading the plan">
      <div className="paperhead planhead">
        <span className="paperhead-in skeleton" />
      </div>
      <div className="planbody">
        <Rows />
      </div>
    </div>
  );
}
