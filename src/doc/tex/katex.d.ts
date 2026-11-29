declare module 'katex' {
  const katex: {
    renderToString(latex: string, opts?: Record<string, unknown>): string;
    __setFontMetrics(name: string, metrics: Record<string, number[]>): void;
  };
  export default katex;
}
