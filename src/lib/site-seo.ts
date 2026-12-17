/**
 * Public homepage wording for search and answer engines.
 *
 * Order matters: the DOT application leads and both sides are named — the
 * driver who fills it and the employer who hires from it. The resume is the
 * second phrase. The resume phrases stay so the terms the marketing review
 * asked the homepage to rank for are still in the first HTML response.
 *
 * "Verified" is reserved for a fact a licensed screener issued (an MVR).
 * A resume or DOT application the driver typed is never described as verified.
 */
export const SITE_SEO = {
  title: 'Provven - Your DOT Driver Application, Done Once',
  /** The visible H1, the WebPage schema name, and the share-image alt text. */
  headline: 'One DOT Application. Drivers Fill It Once. Employers Hire From It.',
  description:
    'Truck drivers fill out one DOT driver application, free, and apply to jobs with it. Trucking employers open the finished file. A truck driver resume builds from the same application.',
  intro:
    'Provven is for truck drivers and the companies hiring them. Drivers fill out the DOT driver application one time, free. Employers open that finished file when a driver applies or shares it, so nobody retypes a work history.',
  resumeNote:
    'A truck driver resume builds from the application in the background, and Easy apply sends the same file to jobs posted on Provven.',
  footerSummary:
    'Provven is for truck drivers and trucking employers. Drivers fill out a DOT driver application once, free, and use that same truck driver employment application to apply to jobs posted on Provven or to share with any employer. A truck driver resume builds from the file, so work history is typed one time. Employers open the finished application and ask for the next piece. Truck driver employment verification from a licensed screener, such as an MVR, is shared only when the driver chooses.',
} as const

/** Organization + WebSite. LocalBusiness is omitted: Provven has no public shop address. */
export function siteJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        name: 'Provven',
        url: 'https://provven.com',
        logo: 'https://provven.com/og-image.png',
        email: 'support@provven.com',
        description: SITE_SEO.description,
      },
      {
        '@type': 'WebSite',
        name: 'Provven',
        url: 'https://provven.com',
        description: SITE_SEO.description,
        publisher: {
          '@type': 'Organization',
          name: 'Provven',
          url: 'https://provven.com',
        },
      },
      {
        '@type': 'WebPage',
        url: 'https://provven.com/',
        name: SITE_SEO.headline,
        description: SITE_SEO.footerSummary,
        isPartOf: {
          '@type': 'WebSite',
          name: 'Provven',
          url: 'https://provven.com',
        },
      },
    ],
  }
}
