// The photo Open Graph card (src/lib/og.ts, SH1) of every page with a picture (a rare vehicle, a unique weapon, or
// the find of one), written to dist/og/<page path>.jpg at build time. Every other page gets the text card
// ([...path].png.ts).
import type { APIRoute, GetStaticPaths } from 'astro';
import { routes, type Route } from '../../lib/routes';
import { ogPhotoCard } from '../../lib/og';

export const getStaticPaths = (() =>
  routes.filter((r) => r.image).map((r) => ({ params: { path: r.path.slice(1) }, props: { route: r } }))) satisfies GetStaticPaths;

export const GET: APIRoute = async ({ props }) => {
  const { route } = props as { route: Route };
  const jpg = await ogPhotoCard({ kicker: route.kicker, title: route.title, meta: route.meta, image: route.image!.file, credit: route.image!.credit });
  return new Response(new Uint8Array(jpg), { headers: { 'Content-Type': 'image/jpeg' } });
};
