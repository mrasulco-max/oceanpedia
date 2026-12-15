import { siteHeaderHtml } from "@/dc/site-header";
import { siteHeaderData } from "@/lib/site-header-data";
import { currentUser, type SessionUser } from "@/lib/session";
import SiteHeaderClient from "./SiteHeaderClient";

/** Header desktop yang sama dengan papan web, untuk halaman desktop berbasis React. */
/** sticky (bawaan): ikut menempel di atas saat digulir; static: ikut tergulir (untuk halaman yang punya bilah lengket sendiri). */
export default async function SiteHeader({ path, user, sticky = true }: { path: string; user?: SessionUser | null; sticky?: boolean }) {
  const me = user === undefined ? await currentUser() : user;
  return <SiteHeaderClient html={siteHeaderHtml(await siteHeaderData(path, me))} sticky={sticky} />;
}
