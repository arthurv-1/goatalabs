// Every reason a video can't be checked has its own code, so the page can say what really went wrong.
export class CantRead extends Error {
  constructor(code, cause) { super(code, { cause }); this.code = code; }
}
export const stopIf = signal => { if (signal?.aborted) throw new CantRead('cancelled'); };
