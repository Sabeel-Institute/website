/** The calendar feed that calendar apps subscribe to (see Calendar in docs/guides/pages.md). */
import type { APIRoute } from 'astro';
import { getCalendarFeed } from '../lib/content';

export const GET: APIRoute = async ({ site }) =>
  new Response(await getCalendarFeed(site!), { headers: { 'Content-Type': 'text/calendar; charset=utf-8' } });
