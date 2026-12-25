import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type * as React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ScrollArea,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  StrictCspProvider,
} from '../src';

const CLASS = 'base-ui-disable-scrollbar';
const injected = () => [...document.querySelectorAll('style')].map((s) => s.textContent).join('\n');

function Sample({ wrap: Wrap }: { wrap: React.ComponentType<{ children: React.ReactNode }> }) {
  return (
    <Wrap>
      <ScrollArea>text</ScrollArea>
      <Select items={{ a: 'A' }} defaultValue="a">
        <SelectTrigger aria-label="Letter">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="a">A</SelectItem>
        </SelectContent>
      </Select>
    </Wrap>
  );
}

describe('strict content security policy', () => {
  afterEach(cleanup);

  // first: React keeps an injected style element for the life of the document
  it('a scroll area and an open select inject no style element', async () => {
    render(<Sample wrap={StrictCspProvider} />);
    await userEvent.click(screen.getByRole('combobox', { name: 'Letter' }));
    await screen.findByRole('option', { name: 'A' });
    expect(document.querySelector(`.${CLASS}`)).not.toBeNull();
    expect(injected()).not.toContain(CLASS);
  });

  it('without the provider they do, so the test above can fail', () => {
    render(<Sample wrap={({ children }) => <>{children}</>} />);
    expect(injected()).toContain(CLASS);
  });

  it('the stylesheet holds the rule instead', () => {
    const css = readFileSync(join(__dirname, '../src/styles/index.css'), 'utf8');
    expect(css).toMatch(new RegExp(`\\.${CLASS} \\{\\s*scrollbar-width: none;`));
    expect(css).toContain(`.${CLASS}::-webkit-scrollbar`);
  });
});
