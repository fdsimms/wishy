import { BASE } from "./api.ts";

/** Where a picture loads from: one added in Wishy is on its server ("/api/pictures/..."), one from a store's page is its own address. */
export const pictureUrl = (src: string) => (src.startsWith("/") ? BASE + src : src);
