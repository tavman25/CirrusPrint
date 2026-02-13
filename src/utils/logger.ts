import pino from 'pino';
import { config } from '@/config/index.js';

const isProduction = config.app.env === 'production';

export const logger = pino(
  {
    level: config.logging.level,
    ...(isProduction
      ? {}
      : {
          transport: {
            target: 'pino-pretty',
            options: {
              colorize: true,
              singleLine: false,
              translateTime: 'SYS:standard',
              ignore: 'pid,hostname',
            },
          },
        }),
  }
);

export default logger;
