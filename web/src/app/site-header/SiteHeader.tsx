import { siteHeaderHtml } from "@/dc/site-header";
import { siteHeaderData } from "@/lib/site-header-data";
import { currentUser, type SessionUser } from "@/lib/session";
import SiteHeaderClient from "./SiteHeaderClient";

/** Header desktop yang sama dengan papan web, untuk halaman desktop berbasis React. */
export default async function SiteHeader({ path, user }: { path: string; user?: SessionUser | null }) {
  const me = user === undefined ? await currentUser() : user;
  return <SiteHeaderClient html={siteHeaderHtml(await siteHeaderData(path, me))} />;
}
