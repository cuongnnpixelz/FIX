import { afterEach, expect, it, vi } from 'vitest';
import { addHistoryItem } from '../src/services/db';
import { useTranslationStore } from '../src/stores/translationStore';

vi.mock('../src/services/db', () => ({
  addHistoryItem: vi.fn(),
  getAllHistory: vi.fn(),
}));

afterEach(() => vi.restoreAllMocks());

it('returns the completed translation when IndexedDB cannot save history', async () => {
  const quotaError = new Error('History quota exceeded');
  vi.mocked(addHistoryItem).mockRejectedValueOnce(quotaError);
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

  const result = await useTranslationStore.getState().translateText('Xin chào', true, 'vsl');

  expect(result.clip).toBeTruthy();
  expect(useTranslationStore.getState()).toMatchObject({
    inputText: 'Xin chào', compilationResult: result, isTranslating: false,
  });
  expect(warn).toHaveBeenCalledWith('Failed to save translation history:', quotaError);
});
