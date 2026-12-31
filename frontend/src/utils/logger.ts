export const logger = {
  info(event: string, meta?: Record<string, unknown>) {
    if (process.env.NODE_ENV !== 'production') {
      console.info(`[bitspark-web] ${event}`, meta ?? '');
    }
  },
  warn(event: string, meta?: Record<string, unknown>) {
    if (process.env.NODE_ENV !== 'production') {
      console.warn(`[bitspark-web] ${event}`, meta ?? '');
    }
  },
  error(event: string, meta?: Record<string, unknown>) {
    if (process.env.NODE_ENV !== 'production') {
      console.error(`[bitspark-web] ${event}`, meta ?? '');
    }
  },
};
