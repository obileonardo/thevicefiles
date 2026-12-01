// Where to buy one fit, for the map (Chime, 1 Dec 2026: the fit page's "Where to buy" opens our map on that fit's
// stores): its name and its stores in the order its page numbers them, so the numbers match. One small file per fit,
// fetched only by /map?fit=<id>.
import { fits, storesOfFit, type Fit } from '../../lib/fits';

export function getStaticPaths() {
  return fits.filter((f) => storesOfFit(f).length > 0).map((f) => ({ params: { id: f.id }, props: { fit: f } }));
}

export function GET({ props }: { props: { fit: Fit } }) {
  const { fit } = props;
  return new Response(JSON.stringify({ id: fit.id, name: fit.name, stores: storesOfFit(fit).map((s) => s.store.id) }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
}
