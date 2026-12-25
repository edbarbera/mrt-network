/** Where the site is served from, for canonical links, share images and the sitemap. Set NEXT_PUBLIC_SITE_URL in production. */
const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
export const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || (vercel ? `https://${vercel}` : "http://localhost:3000");
