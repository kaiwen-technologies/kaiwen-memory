// Custom (no shadcn item exists): the CSP switch of Base UI, listed in docs/ui/COMPONENT-COVERAGE.md.
import { CSPProvider } from '@base-ui/react/csp-provider';
import type * as React from 'react';

/**
 * Base UI adds a `<style>` element for the hidden scrollbar of a select and a scroll area. A strict content security
 * policy (`style-src 'self'`, the desktop shell) blocks it, so the rule is in `styles/index.css` instead.
 */
export function StrictCspProvider({ children }: { children: React.ReactNode }) {
  return <CSPProvider disableStyleElements>{children}</CSPProvider>;
}
