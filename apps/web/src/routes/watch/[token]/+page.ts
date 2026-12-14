import { redirect } from '@sveltejs/kit';

export const prerender = false;
export const ssr = false;

export function load({ params }) {
  redirect(307, '/watch/#' + encodeURIComponent(params.token));
}
