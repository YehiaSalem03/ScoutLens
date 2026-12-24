import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import { HomeAsk } from './HomeAsk';

const postChat = vi.fn();
vi.mock('@/lib/api', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  postChat: (...a: unknown[]) => postChat(...a),
}));

describe('HomeAsk', () => {
  it("shows the API's sentence at a limit, and its own line for any other failure", async () => {
    postChat.mockRejectedValueOnce(
      new ApiError(JSON.stringify({ message: 'Try again tomorrow.' }), 429),
    );
    render(<HomeAsk question="Did they over perform?" persona="season" />);
    const ask = screen.getByRole('button', { name: 'Show the answer' });
    await userEvent.click(ask);
    expect(await screen.findByRole('alert')).toHaveTextContent('Try again tomorrow.');

    postChat.mockRejectedValueOnce(new Error('offline'));
    await userEvent.click(ask);
    expect(await screen.findByRole('alert')).toHaveTextContent('Scout Desk could not be reached.');
  });
});
