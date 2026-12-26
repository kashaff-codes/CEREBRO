import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

const login = vi.fn().mockResolvedValue(undefined);
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ login, signup: vi.fn(), notice: '' }),
}));
vi.mock('../utils/audio', () => ({ playCyberSFX: vi.fn() }));
vi.mock('./DossierMap', () => ({ DossierMap: () => null }));
vi.mock('./RedactedDossier', () => ({ RedactedDossier: () => null }));

import { Auth } from './Auth';

describe('Auth', () => {
  it('signs in to the shared demo account with one press and no typing', async () => {
    render(<Auth />);
    await userEvent.click(screen.getByRole('button', { name: 'Try the demo' }));
    await waitFor(() =>
      expect(login).toHaveBeenCalledWith('demo@cerebro.app', 'cerebro-demo-2026'),
    );
  });
});
