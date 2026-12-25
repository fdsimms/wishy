import type { Me } from "../../shared/types.ts";
import { seenAnswer } from "./api.ts";
import { JoinSkeleton, PlanAfterSkeleton, PlanEditSkeleton, PlanSkeleton, PlansSkeleton } from "./planSkeletons.tsx";
import type { Route } from "./route.ts";
import { StartPlan } from "./screens/StartPlan.tsx";
import { CardsSkeleton, GroupsSkeleton, HomeSkeleton, ListSkeleton, Loading, RailSkeleton, ShoppingSkeleton, seemsMine } from "./skeletons.tsx";
import { TabBar } from "./TabBar.tsx";
import { ShellBar, SlowNote, still } from "./ui.tsx";

/** The page someone opened, while the app finds out who they are: the bars and the page's shape, as they'll be. */
export function Starting({ route, onRetry }: { route: Route; onRetry: () => void }) {
  // Whoever it was last time, so their tabs are there from the start. Nobody, for someone who's never signed in here.
  const seen = seenAnswer<Me>("/api/me");
  const slow = <SlowNote onRetry={onRetry} />;
  if (route.name === "connect") return <div className="page">{slow}</div>;
  const railed = route.name === "list" && !seemsMine(route.id);
  return (
    <>
      <ShellBar phone={route.name === "home"} seen={seen} />
      <div className={railed ? "page railed" : "page"}>
        {railed && (
          <aside className="rail no-print">
            <RailSkeleton listId={route.id} />
          </aside>
        )}
        {route.name === "list" ? (
          <ListSkeleton id={route.id} tab={route.tab}>
            {slow}
          </ListSkeleton>
        ) : (
          <>
            <Shape route={route} signedIn={!!seen} />
            {slow}
          </>
        )}
      </div>
      {seen && route.name !== "planedit" && <TabBar route={route} place="bottom" />}
    </>
  );
}

function Shape({ route, signedIn }: { route: Route; signedIn: boolean }) {
  switch (route.name) {
    case "shopping":
      return <ShoppingSkeleton />;
    case "groups":
      return <GroupsSkeleton />;
    case "cards":
      return <CardsSkeleton />;
    case "plans":
      return <PlansSkeleton />;
    case "startplan":
      // A form that's the same for everyone, so it's the page itself, for looking at.
      return (
        <Loading label="Loading">
          <div {...still}>
            <StartPlan again={route.again} />
          </div>
        </Loading>
      );
    case "plan":
      return <PlanSkeleton id={route.id} guest={!signedIn} />;
    case "planafter":
      return <PlanAfterSkeleton id={route.id} />;
    case "planedit":
      return <PlanEditSkeleton />;
    case "join":
      return <JoinSkeleton named={signedIn} />;
    default:
      return <HomeSkeleton />;
  }
}
