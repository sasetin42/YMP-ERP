import { RouteLoading } from '@/components/route-loading';

/**
 * Default loading screen for every route that does not define its own.
 * Server-rendered so it paints before any page JavaScript is parsed.
 */
export default function Loading() {
  return <RouteLoading variant="full" title="Loading workspace" />;
}
