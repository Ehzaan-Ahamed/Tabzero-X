import { describe, expect, it } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { previewNormalizeUrl } from '../src/lib/urlUtils';
import { LandingPage } from '../src/pages/LandingPage';

describe('URL normalization helper (deterministic)', () => {
  it('strips tracking query params and lowercases hostname', () => {
    const res = previewNormalizeUrl('https://WWW.FastAPI.tiangolo.com/tutorial/?utm_source=x&fbclid=y#intro');
    expect(res.domain).toBe('fastapi.tiangolo.com');
    expect(res.normalized).toBe('https://fastapi.tiangolo.com/tutorial');
    expect(res.strippedParams).toEqual(['fbclid', 'utm_source']);
    expect(res.removedFragment).toBe(true);
    expect(res.category).toBe('Documentation');
  });
});

describe('LandingPage interactive simulator', () => {
  it('renders editorial tagline and deduplicates demo tabs interactively', () => {
    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );
    expect(screen.getByText(/Take control of your digital workspace/i)).toBeInTheDocument();
    expect(screen.getByText(/6 tabs/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Strip Tracking & Dedup/i }));
    expect(screen.getByText(/5 tabs/i)).toBeInTheDocument();
  });
});
