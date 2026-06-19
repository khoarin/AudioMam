import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { Button } from '@components/ui/button';
import { Card, CardContent } from '@components/ui/card';
import { List, ListItem } from '@components/ui/list';
import { renderWithTheme } from '../test-utils';

// FR-013: components render Vietnamese (diacritics) and longer-than-typical labels intact.
const VI = 'Thư mục phát thanh — Đài Tiếng nói Việt Nam';
const LONG = 'Quản lý nội dung âm thanh '.repeat(6).trim();

describe('Vietnamese / Unicode rendering', () => {
  it('renders Vietnamese diacritics intact across components', () => {
    renderWithTheme(
      <>
        <Button>{VI}</Button>
        <Card>
          <CardContent>{VI}</CardContent>
        </Card>
        <List>
          <ListItem>{VI}</ListItem>
        </List>
      </>,
    );
    expect(screen.getAllByText(VI).length).toBeGreaterThanOrEqual(3);
  });

  it('renders long labels without dropping text', () => {
    renderWithTheme(<Button>{LONG}</Button>);
    expect(screen.getByText(LONG)).toBeInTheDocument();
  });
});
