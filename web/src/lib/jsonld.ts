import type { Article } from "./types";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL, abs } from "./site";

/** Data terstruktur schema.org (JSON-LD) untuk hasil kaya di Google Search & Google News. */

const ORG = {
  "@type": "NewsMediaOrganization",
  "@id": `${SITE_URL}/#organization`,
  name: SITE_NAME,
  url: SITE_URL,
  logo: { "@type": "ImageObject", url: `${SITE_URL}/logo.png` },
};

export function homeJsonLd() {
  return {
    "@context": "https://schema.org",
    "@graph": [
      ORG,
      {
        "@type": "WebSite",
        "@id": `${SITE_URL}/#website`,
        url: SITE_URL,
        name: SITE_NAME,
        description: SITE_DESCRIPTION,
        inLanguage: "id-ID",
        publisher: { "@id": `${SITE_URL}/#organization` },
        potentialAction: { "@type": "SearchAction", target: { "@type": "EntryPoint", urlTemplate: `${SITE_URL}/cari?q={search_term_string}` }, "query-input": "required name=search_term_string" },
      },
    ],
  };
}

export function articleJsonLd(a: Article) {
  const url = `${SITE_URL}/berita/${a.slug}`;
  const image = a.cover_url && !/\/img\/news-\d+\./.test(a.cover_url) ? abs(a.cover_url) : `${SITE_URL}/api/og?${new URLSearchParams({ t: a.title, k: a.category?.name ?? "Berita" })}`;
  const author = a.author?.name || a.author_name;
  const authorSlug = a.author?.slug || a.author_slug;
  return {
    "@context": "https://schema.org",
    "@graph": [
      ORG,
      {
        "@type": "NewsArticle",
        "@id": `${url}#article`,
        mainEntityOfPage: { "@type": "WebPage", "@id": url },
        url,
        headline: a.title.slice(0, 110),
        description: a.excerpt || undefined,
        image: [image],
        datePublished: a.published_at,
        dateModified: a.published_at,
        inLanguage: "id-ID",
        articleSection: a.category?.name,
        keywords: a.tags?.map((t) => t.name).join(", ") || undefined,
        isAccessibleForFree: !a.is_premium,
        author: author ? [{ "@type": "Person", name: author, ...(authorSlug ? { url: `${SITE_URL}/penulis/${authorSlug}` } : {}) }] : [{ "@id": `${SITE_URL}/#organization` }],
        publisher: { "@id": `${SITE_URL}/#organization` },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Beranda", item: SITE_URL },
          ...(a.category ? [{ "@type": "ListItem", position: 2, name: a.category.name, item: `${SITE_URL}/kategori/${a.category.slug}` }] : []),
          { "@type": "ListItem", position: a.category ? 3 : 2, name: a.title, item: url },
        ],
      },
    ],
  };
}

/** Serialisasi aman untuk <script type="application/ld+json"> (cegah penutupan tag lewat "</script>"). */
export const ldJson = (v: unknown) => JSON.stringify(v).replace(/</g, "\\u003c");
