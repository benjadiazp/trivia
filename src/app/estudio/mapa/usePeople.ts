import { useSyncExternalStore } from "react";
import { peopleNow, subscribePeople } from "./people";

/** Subscribe to the same lazy-loaded people index used by stories and search. */
export const usePeople = () => useSyncExternalStore(subscribePeople, peopleNow, () => null);
