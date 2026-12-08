'use client';

import { RouteError } from '@/components/ui/RouteStates';

export default function Error(props: { error: Error & { digest?: string }; reset: () => void }) {
  return <RouteError {...props} />;
}
