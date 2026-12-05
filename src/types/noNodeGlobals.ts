// Fails the type check once something gives the pages or the workers Node's globals, as jszip's
// own types would (globals.d.ts, JSZip).

// @ts-expect-error Buffer is Node's, not the pages'.
export type PagesHaveNoBuffer = Buffer;
