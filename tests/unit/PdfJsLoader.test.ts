/** Host PDF loading must stay lazy, preserve host worker configuration, and recover after failure. */
const mockHostLoad = jest.fn();
jest.mock('obsidian', () => ({ loadPdfJs: () => mockHostLoad() }));

describe('Obsidian PDF loader', () => {
  beforeEach(() => {
    jest.resetModules();
    mockHostLoad.mockReset();
  });

  it('loads only on request and coalesces concurrent requests without changing the worker', async () => {
    const pdf = { getDocument: jest.fn(), GlobalWorkerOptions: { workerSrc: '/host/pdf.worker.mjs' } };
    mockHostLoad.mockResolvedValue(pdf);
    const { loadPdfJs } = await import('../../src/agents/ingestManager/tools/services/PdfJsLoader');
    expect(mockHostLoad).not.toHaveBeenCalled();
    const [first, second] = await Promise.all([loadPdfJs(), loadPdfJs()]);
    expect(first).toBe(pdf);
    expect(second).toBe(pdf);
    expect(mockHostLoad).toHaveBeenCalledTimes(1);
    expect(pdf.GlobalWorkerOptions.workerSrc).toBe('/host/pdf.worker.mjs');
  });

  it('retries after a host loading failure', async () => {
    const error = new Error('Temporary loading failure');
    const pdf = { getDocument: jest.fn() };
    mockHostLoad.mockRejectedValueOnce(error).mockResolvedValueOnce(pdf);
    const { loadPdfJs } = await import('../../src/agents/ingestManager/tools/services/PdfJsLoader');
    await expect(loadPdfJs()).rejects.toBe(error);
    await expect(loadPdfJs()).resolves.toBe(pdf);
    expect(mockHostLoad).toHaveBeenCalledTimes(2);
  });

  it('rejects an invalid host module and permits a later retry', async () => {
    const pdf = { getDocument: jest.fn() };
    mockHostLoad.mockResolvedValueOnce({}).mockResolvedValueOnce(pdf);
    const { loadPdfJs } = await import('../../src/agents/ingestManager/tools/services/PdfJsLoader');
    await expect(loadPdfJs()).rejects.toThrow('Obsidian could not load its PDF engine');
    await expect(loadPdfJs()).resolves.toBe(pdf);
  });
});
